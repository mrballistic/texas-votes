import json
from pathlib import Path

import pandas as pd
import pytest
from builders import A08, DEFAULT_OFFICIAL, DEFAULT_ROWS, G2008, G2012, NEW, official, write_build

from txvotes.errors import StageError
from txvotes.paths import Paths
from txvotes.validate import validate_all


@pytest.fixture
def paths(tmp_path: Path) -> Paths:
    return Paths.under(tmp_path)


def published(paths: Paths, name: str) -> list[dict[str, object]]:
    return json.loads((paths.publish / name).read_text())["rows"]


def test_matching_totals_pass(paths: Paths) -> None:
    write_build(paths)
    validate_all(paths)
    rows = published(paths, "reconciliation.json")
    assert rows[0] == {
        "election_id": G2008.id,
        "contest_id": "president",
        "candidate": "John McCain",
        "published": 700,
        "comparison": 700,
        "comparison_source": "S7",
        "abs_diff": 0,
        "pct_diff": 0.0,
    }


def test_candidates_missing_from_precinct_files_are_listed(paths: Paths) -> None:
    write_build(paths)
    validate_all(paths)
    data = json.loads((paths.publish / "reconciliation.json").read_text())
    assert data["omitted"] == [
        {"election_id": G2008.id, "contest_id": "president", "candidate": "Bob Barr", "votes": 10}
    ]


def test_precinct_total_off_by_more_than_half_a_percent_exits_6(
    paths: Paths, capsys: pytest.CaptureFixture[str]
) -> None:
    rows = [(*r[:5], 594) if r[2] == A08 and r[4] == "REP" else r for r in DEFAULT_ROWS]
    write_build(paths, rows)
    with pytest.raises(StageError, match=r"John McCain.*694.*700") as error:
        validate_all(paths)
    assert error.value.exit_code == 6
    assert (paths.publish / "reconciliation.json").exists()


def test_small_difference_passes(paths: Paths) -> None:
    rows = [(*r[:5], 598) if r[2] == A08 and r[4] == "REP" else r for r in DEFAULT_ROWS]
    write_build(paths, rows)
    validate_all(paths)
    assert published(paths, "reconciliation.json")[0]["pct_diff"] == -0.2857


def test_large_difference_for_a_tiny_candidate_is_listed_but_passes(paths: Paths) -> None:
    rows = [
        *DEFAULT_ROWS,
        (G2008, "governor", A08, "Al Big", "REP", 1_000_000),
        (G2008, "governor", A08, "Jo Small", "WRI", 90),
    ]
    write_build(paths, rows)
    totals = [
        *DEFAULT_OFFICIAL,
        (G2008, "governor", "Al Big", "REP", 1_000_000, "S7"),
        (G2008, "governor", "Jo Small", "WRI", 100, "S7"),
    ]
    official(totals).to_parquet(paths.build / "official.parquet", index=False)
    validate_all(paths)
    small = [r for r in published(paths, "reconciliation.json") if r["candidate"] == "Jo Small"]
    assert small[0]["pct_diff"] == -10.0


def test_index_contest_without_official_total_is_listed(paths: Paths) -> None:
    write_build(paths)
    totals = [r for r in DEFAULT_OFFICIAL if r[0] == G2008]
    totals += [(G2012, "president", "Mitt Romney", "REP", None, None)]
    official(totals).to_parquet(paths.build / "official.parquet", index=False)
    validate_all(paths)
    data = json.loads((paths.publish / "reconciliation.json").read_text())
    assert data["unverified"] == [{"election_id": G2012.id, "contest_id": "president"}]


def test_unit_missing_from_the_map_exits_6(paths: Paths) -> None:
    lost = f"{NEW}:48001-9999"
    write_build(paths, [*DEFAULT_ROWS, (G2012, "president", lost, "Mitt Romney", "REP", 1)])
    with pytest.raises(StageError, match="48001-9999") as error:
        validate_all(paths)
    assert error.value.exit_code == 6


def test_missing_unit_with_no_votes_is_accepted(paths: Paths) -> None:
    lost = f"{NEW}:48001-9999"
    write_build(paths, [*DEFAULT_ROWS, (G2012, "president", lost, "Mitt Romney", "REP", 0)])
    validate_all(paths)


def test_coverage(paths: Paths) -> None:
    write_build(paths)
    validate_all(paths)
    rows = pd.DataFrame(published(paths, "coverage.json")).set_index(["election_id", "geography"])
    old, county = rows.loc[(G2008.id, "precinct")], rows.loc[(G2008.id, "county")]
    assert (old["units_with_results"], old["units_in_geometry"]) == (2, 2)
    assert (county["units_with_results"], county["units_in_geometry"]) == (1, 2)


def write_ins(paths: Paths, precinct_total: int) -> dict[str, list[dict[str, object]]]:
    write_build(
        paths, [*DEFAULT_ROWS, (G2008, "president", A08, "Write-In", "WRI", precinct_total)]
    )
    totals = [
        *DEFAULT_OFFICIAL,
        (G2008, "president", "Ed One", "WRI", 6, "S7"),
        (G2008, "president", "Jo Two", "WRI", 4, "S7"),
    ]
    official(totals).to_parquet(paths.build / "official.parquet", index=False)
    validate_all(paths)
    return json.loads((paths.publish / "reconciliation.json").read_text())


def test_a_write_in_line_covers_the_named_write_in_candidates(paths: Paths) -> None:
    data = write_ins(paths, 25)
    assert [(r["candidate"], r["votes"]) for r in data["unmatched"]] == [("Write-In", 25)]
    assert [r["candidate"] for r in data["omitted"]] == ["Bob Barr"]


def test_candidates_without_an_official_total_are_listed(paths: Paths) -> None:
    write_build(paths, [*DEFAULT_ROWS, (G2008, "president", A08, "Al Extra", "GRN", 3)])
    validate_all(paths)
    data = json.loads((paths.publish / "reconciliation.json").read_text())
    assert data["unmatched"] == [
        {"election_id": G2008.id, "contest_id": "president", "candidate": "Al Extra", "votes": 3}
    ]
