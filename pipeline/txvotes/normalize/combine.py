"""Join precinct and county returns into one table with one name per candidate."""

import csv
import re
import unicodedata
from collections.abc import Iterable
from concurrent.futures import ProcessPoolExecutor
from dataclasses import astuple, dataclass, fields
from pathlib import Path

import pandas as pd
import yaml

from txvotes.errors import StageError
from txvotes.fetch import FetchConfig, SosElection, load_config
from txvotes.lookups import load_yaml
from txvotes.models import RESULT_COLUMNS
from txvotes.normalize.canvass import read_canvass
from txvotes.normalize.primary_canvass import read_primary_canvass
from txvotes.normalize.sos import SosRace, read_sos_race
from txvotes.normalize.tlc import UnmappedParty, read_tlc
from txvotes.paths import Paths
from txvotes.text import curly

LAST_YEAR_WITH_STATE_COUNTY_ROWS = 2010
RETURNS = {
    "vtd2010g": ("returns_2010g.zip", range(1996, 2011)),
    "vtd2024pg": ("returns_2024g.zip", range(2012, 2025)),
}

_CONTEST = ["election_id", "contest_id"]
_CANDIDATE = [*_CONTEST, "candidate", "party"]
_RAILROAD = "railroad-commissioner"
_SEAT_OFFICES = (_RAILROAD, "supreme-court", "court-criminal-appeals")
_SUFFIXES = {"jr", "sr", "ii", "iii", "iv"}


@dataclass(frozen=True)
class Combined:
    results: pd.DataFrame
    official: pd.DataFrame
    omitted: pd.DataFrame


def combine(
    precinct: pd.DataFrame, races: list[SosRace], recent_totals: pd.DataFrame | None = None
) -> Combined:
    """`recent_totals` holds official totals for elections the state's site does not cover."""
    state = _concat([race.rows for race in races])
    precinct, state = _drop_lone_railroad_seat(precinct), _drop_lone_railroad_seat(state)
    official = _sum_votes(state, [*_CANDIDATE, "source_id"])
    official = official.rename(columns={"source_id": "source"}).astype({"votes": "Int64"})
    if recent_totals is not None:
        official = pd.concat([official, recent_totals], ignore_index=True)
    precinct = _use_full_names(_match_seats(precinct, official), official)

    old = state["election_date"].str[:4].astype(int) <= LAST_YEAR_WITH_STATE_COUNTY_ROWS
    recent = precinct["election_date"].str[:4].astype(int) > LAST_YEAR_WITH_STATE_COUNTY_ROWS
    covered = pd.MultiIndex.from_frame(precinct[_CONTEST])
    left_out = ~pd.MultiIndex.from_frame(state[_CONTEST]).isin(covered)
    results = _concat([state[old | left_out], _county_sums(precinct[recent]), precinct])
    omitted = _omitted(precinct, official)
    return Combined(_curly_names(results), _curly_names(official), omitted)


def _sum_votes(rows: pd.DataFrame, keys: list[str]) -> pd.DataFrame:
    return rows.groupby(keys, sort=False, dropna=False)["votes"].sum().reset_index()


def _curly_names(rows: pd.DataFrame) -> pd.DataFrame:
    names = {name: curly(name) for name in rows["candidate"].unique()}
    return rows.assign(candidate=rows["candidate"].map(names))


def _concat(frames: Iterable[pd.DataFrame]) -> pd.DataFrame:
    kept = [f for f in frames if not f.empty]
    if not kept:
        return pd.DataFrame(columns=RESULT_COLUMNS)
    return pd.concat(kept, ignore_index=True)


def _drop_lone_railroad_seat(rows: pd.DataFrame) -> pd.DataFrame:
    railroad = rows["office"] == _RAILROAD
    seats = rows[railroad].groupby("election_id")["contest_id"].nunique()
    lone = railroad & rows["election_id"].isin(seats[seats == 1].index)
    return rows.assign(contest_id=rows["contest_id"].mask(lone, _RAILROAD))


def _match_seats(precinct: pd.DataFrame, official: pd.DataFrame) -> pd.DataFrame:
    """Give each precinct contest for a numbered seat the state's ID for the same race.

    The two sources number seats differently (the state used ballot order before 2004), so
    races are paired by the candidates they share, never by number.
    """
    keys = precinct.loc[precinct["office"].isin(_SEAT_OFFICES), _CANDIDATE].drop_duplicates()
    state = {
        (str(election), str(contest)): rows
        for (election, contest), rows in official.groupby(_CONTEST)
        if str(contest).startswith(_SEAT_OFFICES)
    }
    renamed: dict[tuple[str, str], str] = {}
    for (election, contest), seat in keys.groupby(_CONTEST):
        office = next(code for code in _SEAT_OFFICES if str(contest).startswith(code))
        shared = {
            other: _shared_candidates(seat, rows)
            for (day, other), rows in state.items()
            if day == election and other.startswith(office)
        }
        best = max(shared, key=lambda other: shared[other], default=None)
        if best is not None and shared[best]:
            renamed[(str(election), str(contest))] = best
        elif contest in shared:
            raise StageError(4, f"{contest} on {election} has different candidates in S1 and S7")
    ids = precinct["contest_id"].copy()
    for (election, contest), other in renamed.items():
        ids[(precinct["election_id"] == election) & (precinct["contest_id"] == contest)] = other
    return precinct.assign(contest_id=ids)


def _shared_candidates(precinct: pd.DataFrame, state: pd.DataFrame) -> int:
    return sum(
        p == q and _is_surname_of(n, m)
        for n, p in zip(precinct["candidate"], precinct["party"], strict=True)
        for m, q in zip(state["candidate"], state["party"], strict=True)
    )


def _is_surname_of(surname: str, full_name: str) -> bool:
    tokens = _surname_tokens(surname)
    return bool(tokens) and _surname_tokens(full_name)[-len(tokens) :] == tokens


def _surname_tokens(name: str) -> list[str]:
    name = unicodedata.normalize("NFKD", name)
    tokens = [re.sub(r"[^a-z0-9]", "", token.lower()) for token in name.replace("-", " ").split()]
    tokens = [t for t in tokens if t]
    while len(tokens) > 1 and tokens[-1] in _SUFFIXES:
        tokens.pop()
    return tokens


def _use_full_names(precinct: pd.DataFrame, official: pd.DataFrame) -> pd.DataFrame:
    full: dict[tuple[str, str, str], list[str]] = {}
    for election, contest, name, party in official[_CANDIDATE].itertuples(index=False):
        full.setdefault((election, contest, party), []).append(name)
    short: dict[tuple[str, str, str], list[str]] = {}
    for election, contest, name, party in (
        precinct[_CANDIDATE].drop_duplicates().itertuples(index=False)
    ):
        short.setdefault((election, contest, party), []).append(name)

    renamed = [
        (election, contest, name, party, full_name)
        for (election, contest, party), names in short.items()
        for name, full_name in _pair_names(
            names, full.get((election, contest, party), []), last_one_matches=party != "WRI"
        ).items()
    ]
    if not renamed:
        return precinct
    merged = precinct.merge(
        pd.DataFrame(renamed, columns=[*_CANDIDATE, "full_name"]), on=_CANDIDATE, how="left"
    )
    return merged.assign(candidate=merged["full_name"].fillna(merged["candidate"]))[RESULT_COLUMNS]


def _pair_names(
    names: list[str], full_names: list[str], *, last_one_matches: bool
) -> dict[str, str]:
    """Pair surnames with full names within one party in one contest."""
    pairs: dict[str, str] = {}
    for name in names:
        matches = [f for f in full_names if _is_surname_of(name, f)]
        if len(matches) == 1:
            pairs[name] = matches[0]
    left = [n for n in names if n not in pairs]
    left_full = [f for f in full_names if f not in pairs.values()]
    if last_one_matches and len(left) == 1 and len(left_full) == 1:
        pairs[left[0]] = left_full[0]
    return pairs


def _county_sums(precinct: pd.DataFrame) -> pd.DataFrame:
    if precinct.empty:
        return precinct
    keys = [c for c in RESULT_COLUMNS if c not in ("geography", "unit_id", "vintage", "votes")]
    sums = _sum_votes(precinct, keys)
    return sums.assign(geography="county", unit_id=sums["county_id"], vintage=None)[RESULT_COLUMNS]


def _omitted(precinct: pd.DataFrame, official: pd.DataFrame) -> pd.DataFrame:
    """Votes in the official total that the precinct file leaves out, per contest."""
    known = official[official["votes"].notna()]
    totals = known.groupby(_CONTEST)["votes"].sum().rename("official")
    found = precinct.groupby(_CONTEST)["votes"].sum().rename("found")
    both = pd.concat([totals, found], axis=1, join="inner")
    omitted = (both["official"] - both["found"]).clip(lower=0).astype("int64")
    return pd.DataFrame({"omitted_votes": omitted}).reset_index()


def read_official_totals(raw: Path) -> pd.DataFrame:
    """Official totals from the dataset's own file, or the ones that ship with the pipeline."""
    own = raw / "official_totals.yaml"
    races = yaml.safe_load(own.read_text("utf-8")) if own.exists() else None
    rows = [
        (race["election_id"], race["contest_id"], c["name"], c["party"], c["votes"], race["source"])
        for race in races or load_yaml("official_totals.yaml")
        for c in race["candidates"]
    ]
    return pd.DataFrame(rows, columns=[*_CANDIDATE, "votes", "source"]).astype({"votes": "Int64"})


def read_state_races(
    raw: Path, config: FetchConfig, unmapped: list[UnmappedParty]
) -> list[SosRace]:
    races: list[SosRace] = []
    problems: list[str] = []
    seen: dict[tuple[str, str], str] = {}
    for election in config.sos:
        for path in _race_pages(raw / "S7", election):
            try:
                race = read_sos_race(path.read_text("latin-1"), election, unmapped)
            except StageError as error:
                problems.append(f"{path.name}: {error.message}")
                continue
            if race.rows.empty:
                continue
            key = (election.election_id, str(race.rows["contest_id"].iloc[0]))
            if key in seen:
                problems.append(f"{path.name}: {key} is also in {seen[key]}")
            seen[key] = path.name
            races.append(race)
    if problems:
        raise StageError(4, "\n".join(problems))
    return races


def _race_pages(folder: Path, election: SosElection) -> list[Path]:
    pages = folder.glob(f"elchist{election.number}_race[0-9]*.htm")
    return sorted(pages, key=lambda p: int(p.stem.rsplit("race", 1)[1]))


def _read_returns(raw: Path, vintage: str) -> tuple[pd.DataFrame, list[UnmappedParty]]:
    file, years = RETURNS[vintage]
    unmapped: list[UnmappedParty] = []
    return read_tlc(raw / "S1" / file, vintage, years, unmapped), unmapped


def normalize_all(paths: Paths, config: FetchConfig | None = None) -> None:
    """Write results, official totals, omitted votes and unmapped parties to the build folder."""
    unmapped: list[UnmappedParty] = []
    config = config or load_config()
    races = read_state_races(paths.raw, config, unmapped)
    for canvass in config.canvasses:
        pdf = paths.raw / canvass.source_id / canvass.file
        if pdf.exists():  # the synthetic dataset has none
            if canvass.primary_party:
                races += read_primary_canvass(pdf, canvass)
            else:
                races += read_canvass(pdf, canvass, unmapped)
    with ProcessPoolExecutor(max_workers=2) as pool:
        returns = list(pool.map(_read_returns, [paths.raw] * len(RETURNS), RETURNS))
    for _, found in returns:
        unmapped += found
    combined = combine(
        _concat([rows for rows, _ in returns]), races, read_official_totals(paths.raw)
    )

    paths.build.mkdir(parents=True, exist_ok=True)
    combined.results.to_parquet(paths.build / "results.parquet", index=False)
    combined.official.to_parquet(paths.build / "official.parquet", index=False)
    combined.omitted.to_parquet(paths.build / "omitted.parquet", index=False)
    with (paths.build / "unmapped_parties.csv").open("w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)
        writer.writerow([f.name for f in fields(UnmappedParty)])
        writer.writerows(astuple(item) for item in unmapped)
