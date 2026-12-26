"""Texas Legislative Council returns: one row per precinct (VTD), office and candidate."""

import re
import zipfile
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from typing import Literal

import pandas as pd

from txvotes.elections import Election, general_election_day, set_day
from txvotes.errors import StageError
from txvotes.lookups import map_party, parse_office, tlc_county_fips
from txvotes.models import RESULT_COLUMNS

_FILE = re.compile(
    r"(?P<year>\d{4})_(?:General(?:_Special)?|(?P<special>Special)_Runoff|(?P<party>Democratic|Republican)_(?P<kind>Primary|Runoff))"
    r"_Election_Returns\.csv"
)


@dataclass(frozen=True)
class UnmappedParty:
    label: str
    source_id: str
    year: int
    contest_id: str
    candidate: str


def read_tlc(
    zip_path: Path, vintage: str, years: range, unmapped: list[UnmappedParty]
) -> pd.DataFrame:
    """Read the general, primary and runoff returns for `years`, reported on one VTD vintage."""
    frames: list[pd.DataFrame] = []
    with zipfile.ZipFile(zip_path) as archive:
        for name in sorted(archive.namelist()):
            election = _election_for(PurePosixPath(name).name, years)
            if election is None:
                continue
            with archive.open(name) as file:
                raw = pd.read_csv(file, dtype=str, keep_default_na=False, encoding="utf-8-sig")
            frame = _normalize(raw, election, vintage, name, unmapped)
            if not frame.empty:
                frames.append(frame)
    if not frames:
        return pd.DataFrame(columns=RESULT_COLUMNS)
    return pd.concat(frames, ignore_index=True)


def _election_for(file_name: str, years: range) -> Election | None:
    match = _FILE.fullmatch(file_name)
    if not match or int(match["year"]) not in years:
        return None
    year = int(match["year"])
    if match["special"]:
        special = set_day("special-runoff", year)
        return Election(special, "special-runoff") if special else None
    if match["kind"] is None:
        return Election(general_election_day(year), "general")
    kind: Literal["primary", "runoff"] = "primary" if match["kind"] == "Primary" else "runoff"
    day = set_day(kind, year)
    return Election(day, kind, "DEM" if match["party"] == "Democratic" else "REP") if day else None


def _normalize(
    raw: pd.DataFrame,
    election: Election,
    vintage: str,
    file_name: str,
    unmapped: list[UnmappedParty],
) -> pd.DataFrame:
    offices = {label: parse_office(label) for label in raw["Office"].unique()}
    raw = raw[raw["Office"].map(lambda label: offices[label] is not None)]
    votes = pd.to_numeric(raw["Votes"].str.strip().replace("", None))
    raw, votes = raw[votes.notna()], votes[votes.notna()].astype("int64")
    if (votes < 0).any():
        raise StageError(4, f"S1: {file_name} has negative vote counts")

    names = raw["Name"].map(lambda name: " ".join(name.split()))
    fips = {code: tlc_county_fips(int(code)) for code in raw["FIPS"].unique()}
    county = raw["FIPS"].map(fips)
    kept = {label: office for label, office in offices.items() if office}
    contest = raw["Office"].map({label: office.contest_id for label, office in kept.items()})

    parties: dict[tuple[str, str, str], str] = {}
    keys = list(zip(raw["Office"], names, raw["Party"], strict=True))
    for key in dict.fromkeys(keys):
        label, name, party = key
        office = kept[label]
        code = map_party(party, election_id=election.id, office=office.code, candidate=name)
        if code is None:
            year = int(election.date[:4])
            unmapped.append(UnmappedParty(party, "S1", year, office.contest_id, name))
        parties[key] = code or "OTH"

    frame = pd.DataFrame(
        {
            "election_id": election.id,
            "election_date": election.date,
            "election_type": election.type,
            "primary_party": election.primary_party,
            "contest_id": contest,
            "office": raw["Office"].map({label: office.code for label, office in kept.items()}),
            "district": raw["Office"]
            .map({label: office.district for label, office in kept.items()})
            .astype("Int64"),
            "geography": "precinct",
            "county_id": county,
            "unit_id": vintage + ":" + county + "-" + raw["VTD"].str.strip(),
            "vintage": vintage,
            "candidate": names,
            "party": [parties[key] for key in keys],
            "votes": votes,
            "source_id": "S1",
        },
        columns=RESULT_COLUMNS,
    )
    totals = frame.groupby(["contest_id", "unit_id"])["votes"].transform("sum")
    return frame[totals > 0].reset_index(drop=True)
