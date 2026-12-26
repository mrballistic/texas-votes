import zipfile
from pathlib import Path

import pandas as pd
import pytest

from txvotes.errors import StageError
from txvotes.models import RESULT_COLUMNS, ResultRow
from txvotes.normalize.tlc import UnmappedParty, read_tlc

HEADER = "County,FIPS,VTD,cntyvtd,Office,Name,Party,Incumbent,Votes\n"
YEARS_2010S = range(2012, 2025)


def write_zip(tmp_path: Path, files: dict[str, str]) -> Path:
    path = tmp_path / "returns.zip"
    with zipfile.ZipFile(path, "w") as z:
        for name, rows in files.items():
            z.writestr(name, HEADER + rows)
    return path


def read(
    tmp_path: Path,
    files: dict[str, str],
    years: range = YEARS_2010S,
    unmapped: list[UnmappedParty] | None = None,
) -> pd.DataFrame:
    path = write_zip(tmp_path, files)
    return read_tlc(path, "vtd2024pg", years, unmapped if unmapped is not None else [])


GENERAL = "2020_General_Election_Returns.csv"


def test_row_fields(tmp_path: Path) -> None:
    df = read(tmp_path, {GENERAL: "Armstrong,11,0010A,110010A,U.S. Rep 13,Jackson,R,N,40\n"})
    assert list(df.columns) == RESULT_COLUMNS
    row = ResultRow(**{k: None if pd.isna(v) else v for k, v in df.iloc[0].to_dict().items()})
    assert row == ResultRow(
        election_id="2020-11-03_general",
        election_date="2020-11-03",
        election_type="general",
        primary_party=None,
        contest_id="us-house-13",
        office="us-house",
        district=13,
        geography="precinct",
        county_id="48011",
        unit_id="vtd2024pg:48011-0010A",
        vintage="vtd2024pg",
        candidate="Jackson",
        party="REP",
        votes=40,
        source_id="S1",
    )


def test_same_vtd_code_in_two_counties(tmp_path: Path) -> None:
    rows = "Anderson,1,0001,10001,President,A,R,N,1\nAndrews,3,0001,30001,President,A,R,N,2\n"
    df = read(tmp_path, {GENERAL: rows})
    assert set(df["unit_id"]) == {"vtd2024pg:48001-0001", "vtd2024pg:48003-0001"}


@pytest.mark.parametrize(
    ("name", "election_id"),
    [
        ("2012_Republican_Runoff_Election_Returns.csv", "2012-07-31_runoff-rep"),
        ("2020_Democratic_Primary_Election_Returns.csv", "2020-03-03_primary-dem"),
        ("2006_General_Special_Election_Returns.csv", "2006-11-07_general"),
        ("2006_Special_Runoff_Election_Returns.csv", "2006-12-12_special-runoff"),
        ("Folder/2016_General_Election_Returns.csv", "2016-11-08_general"),
    ],
)
def test_file_name_gives_election(tmp_path: Path, name: str, election_id: str) -> None:
    df = read(tmp_path, {name: "Anderson,1,0001,10001,President,A,R,N,1\n"}, range(1996, 2025))
    assert list(df["election_id"]) == [election_id]


@pytest.mark.parametrize(
    "name",
    [
        "2008_Democratic_Primary_Election_Returns.csv",
        "2016_General_Election_VRTO.csv",
        "2016_City_General_Election_Returns.csv",
        "2008_Special_Runoff_Election_Returns.csv",
    ],
)
def test_other_files_are_ignored(tmp_path: Path, name: str) -> None:
    df = read(tmp_path, {name: "Anderson,1,0001,10001,President,A,R,N,1\n"}, range(1996, 2025))
    assert df.empty


def test_years_outside_range_are_ignored(tmp_path: Path) -> None:
    name = "2012_General_Election_Returns.csv"
    df = read(tmp_path, {name: "Anderson,1,0001,10001,President,A,R,N,1\n"}, range(1996, 2011))
    assert df.empty


def test_out_of_scope_offices_are_dropped(tmp_path: Path) -> None:
    df = read(tmp_path, {GENERAL: "Anderson,1,0001,10001,SBOE 3,A,R,N,1\n"})
    assert df.empty


def test_negative_votes_exit_4(tmp_path: Path) -> None:
    with pytest.raises(StageError, match="2020_General") as error:
        read(tmp_path, {GENERAL: "Anderson,1,0001,10001,President,A,R,N,-1\n"})
    assert error.value.exit_code == 4


def test_null_votes_and_empty_precincts_are_dropped(tmp_path: Path) -> None:
    rows = (
        "Anderson,1,0001,10001,President,A,R,N,\n"
        "Anderson,1,0001,10001,President,B,D,N,3\n"
        "Anderson,1,0002,10002,President,A,R,N,0\n"
        "Anderson,1,0002,10002,President,B,D,N,0\n"
    )
    df = read(tmp_path, {GENERAL: rows})
    assert list(zip(df["candidate"], df["votes"], strict=True)) == [("B", 3)]


def test_zero_kept_when_precinct_voted(tmp_path: Path) -> None:
    rows = "Anderson,1,0001,10001,President,A,R,N,0\nAnderson,1,0001,10001,President,B,D,N,3\n"
    assert len(read(tmp_path, {GENERAL: rows})) == 2


def test_unmapped_party_is_reported(tmp_path: Path) -> None:
    unmapped: list[UnmappedParty] = []
    df = read(tmp_path, {GENERAL: "Anderson,1,0001,10001,President,A,ZZ,N,1\n"}, unmapped=unmapped)
    assert list(df["party"]) == ["OTH"]
    assert unmapped == [UnmappedParty("ZZ", "S1", 2020, "president", "A")]
