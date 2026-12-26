from pathlib import Path

import pytest

from txvotes.errors import StageError
from txvotes.fetch import SosElection
from txvotes.normalize.sos import SosRace, read_sos_race
from txvotes.normalize.tlc import UnmappedParty

DATA = Path(__file__).parent / "data"
E1992 = SosElection(number=5, date="1992-11-03", type="general")
E2018 = SosElection(number=331, date="2018-11-06", type="general")


def read(name: str, election: SosElection) -> SosRace:
    return read_sos_race((DATA / name).read_text("latin-1"), election, [])


def test_1992_president() -> None:
    race = read("sos_1992_president.htm", E1992)
    anderson = race.rows[race.rows["county_id"] == "48001"]
    votes = dict(zip(anderson["party"], anderson["votes"], strict=True))
    assert votes["DEM"] == 5322
    assert votes["REP"] == 5598
    assert votes["LIB"] == 19
    assert votes["IND"] == 3519
    assert race.statewide["Bill Clinton", "DEM"] == 2281815
    assert race.rows["county_id"].nunique() == 254


def test_presidential_candidates_not_running_mates() -> None:
    race = read("sos_1992_president.htm", E1992)
    assert len(race.statewide) == 11
    assert next(iter(race.statewide)) == ("Bill Clinton", "DEM")
    assert not {"Al Gore", "Total", "Votes", "Voters"} & {name for name, _ in race.statewide}


def test_2018_senate() -> None:
    race = read("sos_2018_senate.htm", E2018)
    assert race.statewide == {
        ("Ted Cruz", "REP"): 4260553,
        ("Beto O'Rourke", "DEM"): 4045632,
        ("Neal M. Dikeman", "LIB"): 65470,
    }
    row = race.rows.iloc[0]
    assert row["contest_id"] == "us-senate"
    assert row["election_id"] == "2018-11-06_general"
    assert (row["geography"], row["source_id"], row["vintage"]) == ("county", "S7", None)
    assert row["unit_id"] == row["county_id"] == "48001"


def page(rows: str, title: str = "Governor", names: str = "", parties: str = "") -> str:
    names = names or "<TR><TH>...</TH><TH>George W.</TH><TH>...</TH><TH>...</TH><TH>...</TH></TR>"
    parties = parties or "<TH>REP</TH>"
    return (
        f"<H2>1998 General Election</H2><H3>11/3/1998</H3>{title}<TABLE>{names}"
        "<TR><TH>...</TH><TH>Bush</TH><TH>Total</TH><TH>Total</TH><TH>...</TH></TR>"
        f"<TR><TH>County</TH>{parties}<TH>Votes</TH><TH>Voters</TH><TH>TurnOut</TH></TR>"
        f"{rows}</TABLE>"
    )


def tr(county: str, votes: int) -> str:
    return f"<TR><TD>{county}</TD><TD>{votes}</TD><TD>{votes}</TD><TD>99</TD><TD>1%</TD></TR>"


E1998 = SosElection(number=72, date="1998-11-03", type="general")


def test_name_split_over_two_rows_is_joined() -> None:
    race = read_sos_race(page(tr("ALL COUNTIES", 5) + tr("BEE", 5)), E1998, [])
    assert race.statewide == {("George W. Bush", "REP"): 5}


def test_single_county_race_has_no_total_row() -> None:
    assert read_sos_race(page(tr("HARRIS", 5)), E1998, []).statewide == {
        ("George W. Bush", "REP"): 5
    }


def test_missing_total_row_with_two_counties_exit_4() -> None:
    with pytest.raises(StageError, match="no state total"):
        read_sos_race(page(tr("HARRIS", 5) + tr("BEE", 5)), E1998, [])


def test_unknown_county_exit_4() -> None:
    with pytest.raises(StageError, match=r"ATLANTIS.*1998") as error:
        read_sos_race(page(tr("ALL COUNTIES", 5) + tr("ATLANTIS", 5)), E1998, [])
    assert error.value.exit_code == 4


def test_county_sum_mismatch_exit_4() -> None:
    with pytest.raises(StageError, match=r"George W\. Bush.*9.*5") as error:
        read_sos_race(page(tr("ALL COUNTIES", 9) + tr("BEE", 5)), E1998, [])
    assert error.value.exit_code == 4


def test_wrong_election_date_exit_4() -> None:
    with pytest.raises(StageError, match="11/3/1998"):
        read_sos_race(page(tr("ALL COUNTIES", 5) + tr("BEE", 5)), E2018, [])


def test_counties_without_votes_are_dropped() -> None:
    html = page(tr("ALL COUNTIES", 5) + tr("BEE", 5) + tr("BELL", 0))
    assert list(read_sos_race(html, E1998, []).rows["county_id"]) == ["48025"]


def test_unmapped_party_is_reported() -> None:
    unmapped: list[UnmappedParty] = []
    html = page(tr("ALL COUNTIES", 5) + tr("BEE", 5), parties="<TH>QQQ</TH>")
    race = read_sos_race(html, E1998, unmapped)
    assert list(race.rows["party"]) == ["OTH"]
    assert unmapped == [UnmappedParty("QQQ", "S7", 1998, "governor", "George W. Bush")]


TWO_FROSTS = (
    "<TR><TH>...</TH><TH>Martin</TH><TH>Martin</TH><TH>...</TH><TH>...</TH><TH>...</TH></TR>"
    "<TR><TH>...</TH><TH>Frost</TH><TH>Frost</TH><TH>Total</TH><TH>Total</TH><TH>...</TH></TR>"
)


def two_frosts(parties: str) -> str:
    row = "<TR><TD>DALLAS</TD><TD>30</TD><TD>8</TD><TD>38</TD><TD>N/A</TD><TD>N/A</TD></TR>"
    return (
        "<H2>1998 General Election</H2><H3>11/3/1998</H3>Governor<TABLE>"
        f"{TWO_FROSTS}<TR><TH>County</TH>{parties}<TH>Votes</TH><TH>Voters</TH><TH>TurnOut</TH></TR>"
        f"{row}</TABLE>"
    )


def test_write_in_line_repeating_a_name_is_kept_separate() -> None:
    race = read_sos_race(two_frosts("<TH>DEM</TH><TH>W-I</TH>"), E1998, [])
    assert race.statewide == {("Martin Frost", "DEM"): 30, ("Martin Frost", "WRI"): 8}


def test_same_name_and_party_twice_exit_4() -> None:
    with pytest.raises(StageError, match="Martin Frost"):
        read_sos_race(two_frosts("<TH>DEM</TH><TH>DEM</TH>"), E1998, [])


def test_known_wrong_page_date_is_accepted() -> None:
    election = SosElection(number=72, date="1998-11-04", type="general", page_date="1998-11-03")
    race = read_sos_race(page(tr("ALL COUNTIES", 5) + tr("BEE", 5)), election, [])
    assert set(race.rows["election_date"]) == {"1998-11-04"}
