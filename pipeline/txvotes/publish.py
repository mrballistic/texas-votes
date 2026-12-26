"""Write the files the web application reads."""

import json
import shutil
from datetime import UTC, datetime
from typing import Any

import geopandas as gpd
import pandas as pd

from txvotes.allocate import index_votes
from txvotes.geo.layers import BASE_VINTAGE
from txvotes.jsonfile import write_json
from txvotes.lookups import OfficeInfo, load_yaml, offices
from txvotes.paths import Paths
from txvotes.plans import Chamber, load_plans

# Kept in results.parquet; no view reads them.
UNPUBLISHED_OFFICES = {"tx-senate", "tx-house"}
DISTRICTS: dict[Chamber, dict[int, int]] = {  # seats by first year of each apportionment
    "congress": {1992: 30, 2002: 32, 2012: 36, 2022: 38},
    "tx-senate": {1992: 31},
    "tx-house": {1992: 150},
}
_SEAT_NAMES = {
    "chief": "Chief Justice",
    "presiding": "Presiding Judge",
    "unexpired": "unexpired term",
}


def begin_stage(paths: Paths) -> None:
    """Remove the manifest, so a failed run never looks like a finished one."""
    (paths.publish / "manifest.json").unlink(missing_ok=True)


def publish_all(paths: Paths) -> None:
    begin_stage(paths)
    for name in ("results", "series"):
        shutil.rmtree(paths.publish / name, ignore_errors=True)
    results = pd.read_parquet(paths.build / "results.parquet")
    results = results[~results["office"].isin(UNPUBLISHED_OFFICES)]
    _write_results(paths, results)
    _write_series(paths, index_votes(results))
    write_json(paths.publish / "manifest.json", _manifest(paths, results))


def _write_results(paths: Paths, results: pd.DataFrame) -> None:
    omitted = pd.read_parquet(paths.build / "omitted.parquet")
    missing = {
        (election, contest): int(votes)
        for election, contest, votes in omitted.itertuples(index=False)
    }
    columns = ["unit_id", "candidate", "party", "votes", "source_id"]
    groups = results.groupby(["election_id", "contest_id", "geography"])[columns]
    for (election, contest, geography), rows in groups:
        table = rows.pivot_table(
            index="unit_id", columns=["candidate", "party"], values="votes", aggfunc="sum"
        )
        totals = table.sum().sort_values(ascending=False, kind="stable")
        table = table[totals.index].fillna(0).astype(int)
        data = {
            "election_id": election,
            "contest_id": contest,
            "geography": geography,
            "candidates": [{"name": name, "party": party} for name, party in totals.index],
            "statewide": [int(v) for v in totals],
            "units": list(table.index),
            "votes": table.to_numpy().tolist(),
            "sources": sorted(rows["source_id"].unique()),
            "omitted_votes": missing.get((election, contest), 0) if geography == "precinct" else 0,
        }
        folder = paths.publish / "results" / str(election) / str(contest)
        write_json(folder / f"{geography}.json", data)


def _write_series(paths: Paths, votes: pd.DataFrame) -> None:
    lineage = pd.read_parquet(paths.build / "lineage.parquet")
    base = gpd.read_parquet(paths.build / "geo" / f"{BASE_VINTAGE}.parquet")["unit_id"]
    current = pd.DataFrame({"base_unit_id": base, "vintage": BASE_VINTAGE, "unit_id": base})
    lineage = pd.concat([lineage.dropna(subset="unit_id"), current], ignore_index=True)

    county = votes[votes["geography"] == "county"].assign(base_unit_id=lambda d: d["unit_id"])
    precinct = votes[votes["geography"] == "precinct"].merge(lineage, on=["vintage", "unit_id"])
    for geography, rows, units in (
        ("county", county, sorted(county["unit_id"].unique())),
        ("precinct", precinct, sorted(base)),
    ):
        by_county: dict[str, list[str]] = {}
        for unit in units:
            by_county.setdefault(unit.rpartition(":")[2][:5], []).append(unit)
        for office, found in rows.groupby("contest_id"):
            folder = paths.publish / "series" / geography / str(office)
            _write_office_series(folder, found, by_county)


def _write_office_series(folder: Any, rows: pd.DataFrame, by_county: dict[str, list[str]]) -> None:
    elections = sorted(rows["election_id"].unique())
    counties = rows["base_unit_id"].str.rpartition(":")[2].str[:5]
    groups = dict(iter(rows.groupby(counties)))
    for county, units in by_county.items():
        if county not in groups:
            continue
        found = groups[county]
        parties = _party_order(found)
        table = found.pivot_table(
            index=["base_unit_id", "election_id"], columns="party", values="votes", aggfunc="sum"
        )
        values = dict(
            zip(table.index, table[parties].fillna(0).astype(int).to_numpy().tolist(), strict=True)
        )
        data = {
            "elections": [{"id": e, "date": e[:10]} for e in elections],
            "parties": parties,
            "units": {unit: [values.get((unit, e)) for e in elections] for unit in units},
        }
        write_json(folder / f"{county}.json", data)


def _party_order(rows: pd.DataFrame) -> list[str]:
    totals = rows.groupby("party")["votes"].sum()
    others = sorted((p for p in totals.index if p not in ("DEM", "REP")), key=lambda p: -totals[p])
    return [p for p in ("DEM", "REP") if p in totals.index] + others


def _manifest(paths: Paths, results: pd.DataFrame) -> dict[str, Any]:
    elections = _elections(results)
    return {
        "build_date": datetime.now(UTC).isoformat(timespec="seconds"),
        "schema_version": 1,
        "base_vintage": BASE_VINTAGE,
        "sources": _sources(paths),
        "elections": elections,
        "vintages": _vintages(elections),
        "plans": _plans({e["id"] for e in elections}),
    }


def _elections(results: pd.DataFrame) -> list[dict[str, Any]]:
    keys = ["election_id", "contest_id", "office", "district", "geography"]
    contests = results[keys].drop_duplicates()
    order = {code: i for i, code in enumerate(offices())}
    facts = results.drop_duplicates("election_id").set_index("election_id")
    vintages = results.dropna(subset="vintage").drop_duplicates("election_id")
    vintage_of = dict(zip(vintages["election_id"], vintages["vintage"], strict=True))
    summaries = []
    for election, rows in contests.groupby("election_id"):
        found: dict[str, dict[str, Any]] = {}
        for _, contest, office, district, geography in rows.itertuples(index=False):
            info = offices()[office]
            entry = found.setdefault(
                contest,
                {
                    "id": contest,
                    "name": contest_name(contest),
                    "group": info.group,
                    "district": None if pd.isna(district) else int(district),
                    "index": info.index,
                    "geographies": [],
                    "_order": (order[office], 0 if pd.isna(district) else int(district), contest),
                },
            )
            entry["geographies"] = sorted({*entry["geographies"], geography})
        ordered = sorted(found.values(), key=lambda c: c.pop("_order"))
        fact = facts.loc[str(election)]
        summaries.append(
            {
                "id": election,
                "date": fact["election_date"],
                "type": fact["election_type"],
                "primary_party": None if pd.isna(fact["primary_party"]) else fact["primary_party"],
                "geographies": sorted(rows["geography"].unique()),
                "vintage": vintage_of.get(election),
                "contests": ordered,
            }
        )
    return summaries


def contest_name(contest_id: str) -> str:
    info = _office_of(contest_id)
    rest = contest_id.removeprefix(info.code).removeprefix("-")
    if not rest:
        return info.name
    if info.code == "us-house":
        return f"{info.name}, District {rest}"
    return f"{info.name}, {_SEAT_NAMES.get(rest) or f'Place {rest}'}"


def _office_of(contest_id: str) -> OfficeInfo:
    return next(
        info
        for code, info in offices().items()
        if contest_id == code or contest_id.startswith(f"{code}-")
    )


def _vintages(elections: list[dict[str, Any]]) -> list[dict[str, str]]:
    by_vintage: dict[str, list[str]] = {}
    for election in elections:
        if election["vintage"]:
            by_vintage.setdefault(election["vintage"], []).append(election["id"])
    return [
        {
            "id": vintage,
            "pmtiles": f"geo/{vintage}.pmtiles",
            "first_election": ids[0],
            "last_election": ids[-1],
        }
        for vintage, ids in by_vintage.items()
    ]


def _plans(elections: set[str]) -> list[dict[str, Any]]:
    return [
        {
            "id": plan.id,
            "chamber": plan.chamber,
            "districts": next(
                seats
                for year, seats in reversed(DISTRICTS[plan.chamber].items())
                if plan.first_year >= year
            ),
            "first_year": plan.first_year,
            "last_year": plan.last_year,
            "elections": [e for e in plan.elections if e in elections],
            "has_geometry": plan.source is not None,
            "pmtiles": f"geo/plan_{plan.id}.pmtiles" if plan.source else None,
        }
        for plan in load_plans()
    ]


def _sources(paths: Paths) -> list[dict[str, str]]:
    path = paths.raw / "_manifest.json"
    downloads = json.loads(path.read_text()) if path.exists() else {}
    retrieved: dict[str, str] = {}
    for key, entry in downloads.items():
        source = key.split("/")[0]
        retrieved[source] = max(retrieved.get(source, ""), entry["retrieved"][:10])
    return [
        {"id": source, **info, "retrieved": retrieved.get(source, "")}
        for source, info in load_yaml("source_info.yaml").items()
    ]
