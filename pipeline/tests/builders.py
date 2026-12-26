"""Small build folders for tests of the later stages."""

import geopandas as gpd
import pandas as pd
from shapely.geometry import box

from txvotes.elections import Election
from txvotes.models import RESULT_COLUMNS
from txvotes.paths import Paths

G2008 = Election("2008-11-04", "general")
G2012 = Election("2012-11-06", "general")

OLD, NEW = "vtd2010g", "vtd2024pg"
A08, B08 = f"{OLD}:48001-0001", f"{OLD}:48001-0002"
A24, B24 = f"{NEW}:48001-0001", f"{NEW}:48001-0002"

Row = tuple[Election, str, str, str, str, int]  # election, contest, unit, name, party, votes


def result_rows(rows: list[Row]) -> pd.DataFrame:
    records = []
    for election, contest, unit, name, party, votes in rows:
        vintage, _, key = unit.rpartition(":")
        old_county = not vintage and election.date < "2011"
        records.append(
            {
                "election_id": election.id,
                "election_date": election.date,
                "election_type": election.type,
                "primary_party": election.primary_party,
                "contest_id": contest,
                "office": contest.rstrip("-0123456789"),
                "district": None,
                "geography": "precinct" if vintage else "county",
                "county_id": key[:5],
                "unit_id": unit,
                "vintage": vintage or None,
                "candidate": name,
                "party": party,
                "votes": votes,
                "source_id": "S7" if old_county else "S1",
            }
        )
    return pd.DataFrame(records, columns=RESULT_COLUMNS).astype({"district": "Int64"})


DEFAULT_ROWS: list[Row] = [
    (G2008, "president", A08, "John McCain", "REP", 600),
    (G2008, "president", A08, "Barack Obama", "DEM", 300),
    (G2008, "president", B08, "John McCain", "REP", 100),
    (G2008, "president", "48001", "John McCain", "REP", 700),
    (G2008, "president", "48001", "Barack Obama", "DEM", 300),
    (G2008, "president", "48001", "Bob Barr", "LIB", 10),
    (G2012, "president", A24, "Mitt Romney", "REP", 50),
    (G2012, "president", A24, "Barack Obama", "DEM", 60),
    (G2012, "president", "48001", "Mitt Romney", "REP", 50),
    (G2012, "president", "48001", "Barack Obama", "DEM", 60),
]


def official(rows: list[tuple[Election, str, str, str, int | None, str | None]]) -> pd.DataFrame:
    columns = ["election_id", "contest_id", "candidate", "party", "votes", "source"]
    records = [(e.id, contest, name, party, votes, s) for e, contest, name, party, votes, s in rows]
    return pd.DataFrame(records, columns=columns).astype({"votes": "Int64"})


DEFAULT_OFFICIAL = [
    (G2008, "president", "John McCain", "REP", 700, "S7"),
    (G2008, "president", "Barack Obama", "DEM", 300, "S7"),
    (G2008, "president", "Bob Barr", "LIB", 10, "S7"),
    (G2012, "president", "Mitt Romney", "REP", 50, "S7"),
    (G2012, "president", "Barack Obama", "DEM", 60, "S7"),
]


def write_build(paths: Paths, rows: list[Row] | None = None) -> None:
    geo = paths.build / "geo"
    geo.mkdir(parents=True)
    result_rows(rows or DEFAULT_ROWS).to_parquet(paths.build / "results.parquet", index=False)
    official(DEFAULT_OFFICIAL).to_parquet(paths.build / "official.parquet", index=False)
    pd.DataFrame(
        {"election_id": [G2008.id], "contest_id": ["president"], "omitted_votes": [10]}
    ).to_parquet(paths.build / "omitted.parquet", index=False)
    for vintage, ids in ((OLD, [A08, B08]), (NEW, [A24, B24])):
        shapes = [box(0, 0, 1, 1), box(1, 0, 2, 1)]
        gpd.GeoDataFrame({"unit_id": ids}, geometry=shapes, crs=3083).to_parquet(
            geo / f"{vintage}.parquet"
        )
    gpd.GeoDataFrame(
        {"county_id": ["48001", "48003"]}, geometry=[box(0, 0, 2, 1), box(2, 0, 3, 1)], crs=3083
    ).to_parquet(geo / "counties.parquet")
    pd.DataFrame({"base_unit_id": [A24, B24], "vintage": OLD, "unit_id": [B08, None]}).to_parquet(
        paths.build / "lineage.parquet", index=False
    )
