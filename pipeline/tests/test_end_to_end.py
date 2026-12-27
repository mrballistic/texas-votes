import json
from pathlib import Path
from typing import Any

import pytest
from make_fixtures import generate

from txvotes.cli import STAGES
from txvotes.paths import Paths


def run(root: Path) -> Paths:
    paths = Paths.under(root)
    generate(paths.raw)
    for stage in STAGES[1:]:
        stage.run(paths)
    return paths


@pytest.fixture(scope="module")
def first(tmp_path_factory: pytest.TempPathFactory) -> Paths:
    return run(tmp_path_factory.mktemp("first"))


def json_files(paths: Paths) -> dict[str, Any]:
    files = {
        str(p.relative_to(paths.publish)): json.loads(p.read_text())
        for p in paths.publish.rglob("*.json")
    }
    del files["manifest.json"]["build_date"]
    return files


def test_every_file_named_in_the_manifest_exists(first: Paths) -> None:
    manifest = json.loads((first.publish / "manifest.json").read_text())
    names = [v["pmtiles"] for v in manifest["vintages"]]
    names += [p["pmtiles"] for p in manifest["plans"] if p["pmtiles"]]
    names += [f"geo/outlines/plan_{p['id']}.json" for p in manifest["plans"] if p["pmtiles"]]
    names += [
        f"results/{e['id']}/{c['id']}/{g}.json"
        for e in manifest["elections"]
        for c in e["contests"]
        for g in c["geographies"]
    ]
    names += [f"metrics/{p['id']}/index.json" for p in manifest["plans"]]
    names += [
        "geo/counties.pmtiles",
        "geo/places.json",
        "geo/outlines/counties.json",
        "coverage.json",
        "reconciliation.json",
    ]
    assert [n for n in names if not (first.publish / n).exists()] == []


def test_fixture_elections(first: Paths) -> None:
    manifest = json.loads((first.publish / "manifest.json").read_text())
    elections = {e["id"]: e["geographies"] for e in manifest["elections"]}
    assert elections == {
        "1992-11-03_general": ["county"],
        "1996-11-05_general": ["county", "precinct"],
        "2008-11-04_general": ["county", "precinct"],
        "2012-11-06_general": ["county", "precinct"],
        "2020-03-03_primary-dem": ["county", "precinct"],
        "2020-11-03_general": ["county", "precinct"],
    }


def test_fixtures_cover_the_interesting_cases(first: Paths) -> None:
    results = first.publish / "results"
    old = json.loads((results / "1996-11-05_general/president/precinct.json").read_text())
    assert old["omitted_votes"] > 0
    metrics = first.publish / "metrics/PLANC235"
    fair = json.loads((metrics / "2020-11-03_general__president.json").read_text())
    assert fair["efficiency_gap"] is not None
    split = json.loads((metrics / "1992-11-03_general__president.json").read_text())
    assert split["reason"] == "split_counties"


def test_two_runs_are_identical(first: Paths, tmp_path: Path) -> None:
    assert json_files(run(tmp_path)) == json_files(first)
