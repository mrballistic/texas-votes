import pytest

from txvotes.lookups import all_counties, county_fips, map_party, parse_office, tlc_county_fips


@pytest.mark.parametrize(
    ("label", "contest_id"),
    [
        ("President", "president"),
        ("President/Vice-President", "president"),
        ("U.S. Sen", "us-senate"),
        ("U. S. Senator", "us-senate"),
        ("U.S. Senator - Unexpired Term", "us-senate"),
        ("U.S. Rep 21", "us-house-21"),
        ("U. S. Representative District 21", "us-house-21"),
        ("Governor", "governor"),
        ("Lt. Governor", "lt-governor"),
        ("Lieutenant Governor", "lt-governor"),
        ("Attorney Gen", "attorney-general"),
        ("Attorney General", "attorney-general"),
        ("Comptroller", "comptroller"),
        ("Comptroller of Public Accounts", "comptroller"),
        ("Land Comm", "land-commissioner"),
        ("Commissioner of the General Land Office", "land-commissioner"),
        ("Ag Comm", "agriculture-commissioner"),
        ("Commissioner of Agriculture", "agriculture-commissioner"),
        ("RR Comm 1", "railroad-commissioner-1"),
        ("Railroad Commissioner", "railroad-commissioner"),
        ("Railroad Commissioner - Unexpired Term", "railroad-commissioner-unexpired"),
        ("U. S. Representative District 22 - Unexpired Term", "us-house-22-unexpired"),
        ("Sup Ct Chief", "supreme-court-chief"),
        ("Chief Justice, Supreme Court", "supreme-court-chief"),
        ("Sup Ct 2", "supreme-court-2"),
        ("Justice, Supreme Court, Place 2", "supreme-court-2"),
        ("Justice, Supreme Court, Place 3 - Unexpired Term", "supreme-court-3"),
        ("CCA Pres Judge", "court-criminal-appeals-presiding"),
        ("Presiding Judge, Court of Criminal Appeals", "court-criminal-appeals-presiding"),
        ("CCA 7", "court-criminal-appeals-7"),
        ("Judge, Court of Criminal Appeals Place 1", "court-criminal-appeals-1"),
        ("State Sen 10", "tx-senate-10"),
        ("State Senator, District 28 - Unexpired Term", "tx-senate-28"),
        ("State Rep 125", "tx-house-125"),
        ("State Representative District 54", "tx-house-54"),
    ],
)
def test_office_labels_from_both_sources(label: str, contest_id: str) -> None:
    office = parse_office(label)
    assert office is not None
    assert office.contest_id == contest_id


@pytest.mark.parametrize(
    "label",
    [
        "SBOE 5",
        "Harris DA",
        "COA 1, Place 2",
        "Bexar Co Comm 1",
        "Member, State Board of Education",
    ],
)
def test_out_of_scope_offices_are_ignored(label: str) -> None:
    assert parse_office(label) is None


def test_seat_and_district_are_separate() -> None:
    house, court = parse_office("U.S. Rep 21"), parse_office("Sup Ct 2")
    assert house is not None and court is not None
    assert (house.district, house.seat) == (21, None)
    assert (court.district, court.seat) == (None, "2")


def test_blank_party_uses_override() -> None:
    party = map_party("", election_id="1996-11-05_general", office="president", candidate="Perot")
    assert party == "IND"


@pytest.mark.parametrize(
    ("label", "party"), [("R", "REP"), ("DEM", "DEM"), ("W-I", "WRI"), ("C", "OTH"), ("NLP", "OTH")]
)
def test_party_labels(label: str, party: str) -> None:
    assert map_party(label, election_id="x", office="president", candidate="y") == party


@pytest.mark.parametrize("label", ["ZZZ", ""])
def test_unknown_party_is_unmapped(label: str) -> None:
    assert map_party(label, election_id="x", office="president", candidate="y") is None


def test_counties() -> None:
    assert len(all_counties()) == 254
    assert county_fips("ANDERSON") == tlc_county_fips(1) == "48001"
    assert county_fips("DE WITT") == county_fips("DeWitt") == "48123"
    assert county_fips("Atlantis") is None
