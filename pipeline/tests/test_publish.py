import json
from pathlib import Path
from typing import Any

import pandas as pd
import pytest
from builders import A08, A24, B08, B24, DEFAULT_ROWS, G2008, G2012, NEW, OLD, write_build

from txvotes.elections import Election
from txvotes.errors import StageError
from txvotes.jsonfile import write_json
from txvotes.paths import Paths
from txvotes.publish import contest_name, publish_all


@pytest.fixture
def paths(tmp_path: Path) -> Paths:
    paths = Paths.under(tmp_path)
    write_build(paths)
    publish_all(paths)
    return paths


def load(paths: Paths, name: str) -> Any:
    return json.loads((paths.publish / name).read_text())


def test_precinct_result_file(paths: Paths) -> None:
    assert load(paths, f"results/{G2008.id}/president/precinct.json") == {
        "election_id": G2008.id,
        "contest_id": "president",
        "geography": "precinct",
        "candidates": [
            {"name": "John McCain", "party": "REP"},
            {"name": "Barack Obama", "party": "DEM"},
        ],
        "statewide": [700, 300],
        "units": [A08, B08],
        "votes": [[600, 300], [100, 0]],
        "sources": ["S1"],
        "omitted_votes": 10,
    }


def test_county_result_file(paths: Paths) -> None:
    data = load(paths, f"results/{G2008.id}/president/county.json")
    assert data["statewide"] == [700, 300, 10]
    assert (data["sources"], data["omitted_votes"]) == (["S7"], 0)


def test_nothing_is_omitted_from_the_canvass(tmp_path: Path) -> None:
    paths = Paths.under(tmp_path)
    write_build(paths)
    results = pd.read_parquet(paths.build / "results.parquet")
    from_state = results["source_id"] == "S7"
    results["source_id"] = results["source_id"].mask(from_state, "S11")
    results.to_parquet(paths.build / "results.parquet", index=False)
    publish_all(paths)
    data = load(paths, f"results/{G2008.id}/president/county.json")
    assert (data["sources"], data["omitted_votes"]) == (["S11"], 0)


def test_county_series(paths: Paths) -> None:
    data = load(paths, "series/county/president/48001.json")
    assert data["elections"] == [
        {"id": G2008.id, "date": "2008-11-04"},
        {"id": G2012.id, "date": "2012-11-06"},
    ]
    assert data["parties"] == ["DEM", "REP", "LIB"]
    assert data["units"] == {"48001": [[300, 700, 10], [60, 50, 0]]}


def test_precinct_series_follows_the_lineage(paths: Paths) -> None:
    data = load(paths, "series/precinct/president/48001.json")
    assert data["parties"] == ["DEM", "REP"]
    # The first 2024 precinct sits in the second 2010 precinct; the other has no match.
    assert data["units"] == {A24: [[0, 100], [60, 50]], B24: [None, None]}


def test_manifest(paths: Paths) -> None:
    data = load(paths, "manifest.json")
    assert (data["schema_version"], data["base_vintage"]) == (1, NEW)
    assert [e["id"] for e in data["elections"]] == [G2008.id, G2012.id]
    first = data["elections"][0]
    assert (first["type"], first["vintage"], first["geographies"]) == (
        "general",
        OLD,
        ["county", "precinct"],
    )
    assert first["contests"] == [
        {
            "id": "president",
            "name": "President",
            "group": "President",
            "district": None,
            "index": True,
            "geographies": ["county", "precinct"],
        }
    ]
    assert data["vintages"][0] == {
        "id": OLD,
        "pmtiles": "geo/vtd2010g.pmtiles",
        "first_election": G2008.id,
        "last_election": G2008.id,
    }
    plans = {p["id"]: p for p in data["plans"]}
    assert len(plans) == 23
    assert plans["PLANC235"]["districts"] == 36
    assert plans["PLANC235"]["elections"] == [G2012.id]
    assert plans["PLANC235"]["pmtiles"] == "geo/plan_PLANC235.pmtiles"
    assert (plans["PLANS567"]["has_geometry"], plans["PLANS567"]["pmtiles"]) == (False, None)
    assert {s["id"] for s in data["sources"]} == {
        "S1",
        "S2",
        "S7",
        "S11",
        "S12",
        "S13",
        "S14",
        "CLERK",
        "S9",
        "S10",
        "GAZ",
        "COAST",
        "FEC",
    }


def test_legislative_contests_are_not_published(tmp_path: Path) -> None:
    paths = Paths.under(tmp_path / "x")
    write_build(paths, [*DEFAULT_ROWS, (G2012, "tx-house-1", A24, "A", "REP", 1)])
    publish_all(paths)
    assert not (paths.publish / f"results/{G2012.id}/tx-house-1").exists()


def test_primary_and_general_together(tmp_path: Path) -> None:
    paths = Paths.under(tmp_path / "x")
    primary = Election("2012-05-29", "primary", "REP")
    write_build(paths, [*DEFAULT_ROWS, (primary, "president", A24, "Mitt Romney", "REP", 1)])
    publish_all(paths)
    parties = {e["id"]: e["primary_party"] for e in load(paths, "manifest.json")["elections"]}
    assert parties == {G2008.id: None, primary.id: "REP", G2012.id: None}
    assert len(load(paths, "series/county/president/48001.json")["elections"]) == 2


def test_files_from_an_earlier_run_are_removed(paths: Paths) -> None:
    stale = paths.publish / "results/1900-01-01_general/president/county.json"
    write_json(stale, {})
    publish_all(paths)
    assert not stale.exists()


def test_json_is_compact_utf8(tmp_path: Path) -> None:
    write_json(tmp_path / "a.json", {"a": [1, 2], "b": "Yañez"})
    assert (tmp_path / "a.json").read_bytes() == '{"a":[1,2],"b":"Yañez"}'.encode()


def test_oversize_file_exits_7(tmp_path: Path) -> None:
    with pytest.raises(StageError, match=r"big\.json") as error:
        write_json(tmp_path / "big.json", "x" * 1_500_001)
    assert error.value.exit_code == 7
    assert not (tmp_path / "big.json").exists()


@pytest.mark.parametrize(
    ("contest_id", "name"),
    [
        ("president", "President"),
        ("us-house-22-unexpired", "US Representative, District 22, unexpired term"),
        ("us-house-21", "US Representative, District 21"),
        ("supreme-court-chief", "Supreme Court, Chief Justice"),
        ("supreme-court-2", "Supreme Court, Place 2"),
        ("court-criminal-appeals-presiding", "Court of Criminal Appeals, Presiding Judge"),
        ("railroad-commissioner", "Railroad Commissioner"),
        ("railroad-commissioner-unexpired", "Railroad Commissioner, unexpired term"),
    ],
)
def test_contest_names(contest_id: str, name: str) -> None:
    assert contest_name(contest_id) == name


def test_county_file_from_precinct_sums_reports_the_same_omitted_votes(tmp_path: Path) -> None:
    paths = Paths.under(tmp_path)
    write_build(paths)
    pd.DataFrame(
        {"election_id": [G2012.id], "contest_id": ["president"], "omitted_votes": [5]}
    ).to_parquet(paths.build / "omitted.parquet", index=False)
    publish_all(paths)
    folder = f"results/{G2012.id}/president"
    assert load(paths, f"{folder}/county.json")["omitted_votes"] == 5
    assert load(paths, f"{folder}/precinct.json")["omitted_votes"] == 5


def test_omitted_votes_are_unknown_without_an_official_total(paths: Paths) -> None:
    assert load(paths, f"results/{G2012.id}/president/precinct.json")["omitted_votes"] is None


def test_house_districts_without_results_are_named(tmp_path: Path) -> None:
    paths = Paths.under(tmp_path)
    rows = [
        (G2012, f"us-house-{n}", A24, "Al Big", "REP", 5) for n in range(1, 37) if n not in (3, 9)
    ]
    write_build(paths, [*DEFAULT_ROWS, *rows])
    publish_all(paths)
    missing = {e["id"]: e["missing_districts"] for e in load(paths, "manifest.json")["elections"]}
    assert missing[G2012.id] == [3, 9]
    assert missing[G2008.id] == list(range(1, 33))
