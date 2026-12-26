"""Check published totals against official ones, and results against the map."""

import logging
from typing import Any

import geopandas as gpd
import pandas as pd

from txvotes.errors import StageError
from txvotes.geo.layers import VINTAGES
from txvotes.jsonfile import write_json
from txvotes.lookups import offices
from txvotes.paths import Paths

MAX_PERCENT = 0.5
# A write-in with a few hundred votes can be far off in percent and still not matter.
MAX_SHARE_OF_CONTEST = 0.0005

# The council's total for all write-ins. The state lists only certified ones, by name.
WRITE_IN_LINE = "Write-In"

_CONTEST = ["election_id", "contest_id"]
_CANDIDATE = [*_CONTEST, "candidate", "party"]

log = logging.getLogger(__name__)


def validate_all(paths: Paths) -> None:
    """Write reconciliation.json and coverage.json; fail on any serious mismatch."""
    results = pd.read_parquet(paths.build / "results.parquet")
    precinct = results[results["geography"] == "precinct"]
    shapes = {
        name: set(gpd.read_parquet(paths.build / "geo" / f"{name}.parquet")[column])
        for name, column in [*((v, "unit_id") for v in VINTAGES), ("counties", "county_id")]
    }
    write_json(paths.publish / "coverage.json", {"rows": _coverage(results, shapes)})

    official = pd.read_parquet(paths.build / "official.parquet")
    problems = _reconcile(paths, precinct, official) + _units_off_the_map(precinct, shapes)
    if problems:
        raise StageError(6, "\n".join(problems))


def _reconcile(paths: Paths, precinct: pd.DataFrame, official: pd.DataFrame) -> list[str]:
    index = [code for code, info in offices().items() if info.index]
    general = precinct[
        precinct["contest_id"].isin(index) & (precinct["election_type"] == "general")
    ]
    found = general.groupby(_CANDIDATE)["votes"].sum().rename("published").reset_index()
    known = official[official["votes"].notna()].rename(columns={"votes": "comparison"})
    contests = found[_CONTEST].drop_duplicates()
    known = known.merge(contests, on=_CONTEST)
    unmatched = found.merge(known[_CANDIDATE], on=_CANDIDATE, how="left", indicator=True)
    unmatched = unmatched[unmatched["_merge"] == "left_only"].merge(
        known[_CONTEST].drop_duplicates(), on=_CONTEST
    )
    write_in_lines = set(
        unmatched.loc[unmatched["candidate"] == WRITE_IN_LINE, _CONTEST].itertuples(
            index=False, name=None
        )
    )
    joined = known.merge(found, on=_CANDIDATE, how="left")
    joined = joined.astype({"comparison": "int64"}).sort_values(
        ["election_id", "contest_id", "comparison"], ascending=[True, True, False], kind="stable"
    )
    totals = joined.groupby(_CONTEST)["comparison"].transform("sum")

    rows: list[dict[str, Any]] = []
    omitted: list[dict[str, Any]] = []
    problems: list[str] = []
    for row, contest_total in zip(joined.to_dict("records"), totals, strict=True):
        ids = {k: row[k] for k in (*_CONTEST, "candidate")}
        official_votes = int(row["comparison"])
        if pd.isna(row["published"]):
            in_line = row["party"] == "WRI" and tuple(row[k] for k in _CONTEST) in write_in_lines
            if not in_line:
                omitted.append({**ids, "votes": official_votes})
            continue
        published = int(row["published"])
        diff = published - official_votes
        percent = round(diff / official_votes * 100, 4) if official_votes else 0.0
        rows.append(
            {
                **ids,
                "published": published,
                "comparison": official_votes,
                "comparison_source": row["source"],
                "abs_diff": abs(diff),
                "pct_diff": percent,
            }
        )
        if abs(percent) > MAX_PERCENT and abs(diff) > contest_total * MAX_SHARE_OF_CONTEST:
            problems.append(
                f"{row['election_id']} {row['contest_id']} {row['candidate']}: "
                f"precincts {published:,}, official {official_votes:,} ({percent:+.2f}%)"
            )
    checked = set(zip(known["election_id"], known["contest_id"], strict=True))
    unverified = [
        {"election_id": e, "contest_id": c}
        for e, c in contests.itertuples(index=False)
        if (e, c) not in checked
    ]
    for contest in unverified:
        log.warning("no official total for %(election_id)s %(contest_id)s", contest)
    write_json(
        paths.publish / "reconciliation.json",
        {
            "rows": rows,
            "omitted": omitted,
            "unmatched": [
                {**{k: r[k] for k in (*_CONTEST, "candidate")}, "votes": int(r["published"])}
                for r in unmatched.to_dict("records")
            ],
            "unverified": unverified,
        },
    )
    return problems


def _units_off_the_map(precinct: pd.DataFrame, shapes: dict[str, set[str]]) -> list[str]:
    totals = precinct.groupby(["vintage", "unit_id"])["votes"].sum()
    return [
        f"{unit} has {votes:,} votes but is not in the {vintage} map"
        for vintage, unit, votes in totals.reset_index().itertuples(index=False)
        if votes and unit not in shapes[vintage]
    ]


def _coverage(results: pd.DataFrame, shapes: dict[str, set[str]]) -> list[dict[str, Any]]:
    counts = (
        results.assign(vintage=results["vintage"].fillna("counties"))
        .groupby([*_CONTEST, "geography", "vintage"])["unit_id"]
        .nunique()
    )
    rows = counts.reset_index().itertuples(index=False)
    return [
        {
            "election_id": election,
            "contest_id": contest,
            "geography": geography,
            "units_with_results": int(count),
            "units_in_geometry": len(shapes[vintage]),
        }
        for election, contest, geography, vintage, count in rows
    ]
