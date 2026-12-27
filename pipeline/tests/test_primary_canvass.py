import pytest

from txvotes.errors import StageError
from txvotes.fetch import CanvassFile
from txvotes.normalize.primary_canvass import parse_primary_canvass
from txvotes.normalize.sos import SosRace


def canvass(**changes: object) -> CanvassFile:
    return CanvassFile.model_validate(
        {
            "source_id": "S12",
            "url": "https://example.org/rep.pdf",
            "file": "rep.pdf",
            "date": "2026-03-03",
            "type": "primary",
            "primary_party": "REP",
            **changes,
        }
    )


def page(body: str, election: str = "2026 REPUBLICAN PRIMARY ELECTION") -> str:
    return (
        f"Texas Secretary of State\nCounty by County Canvass Report\n{election}\n"
        f"March 03, 2026\n{body} 1011Page 1 of2026-08-20"
    )


HEADER = 'County\nGREG\nABBOTT\n[R] (I)\nPETE "DOC"\nCHAMBERS\n[R]\nSTEPHEN\nSAMUELSO\nN\n[R]\n'
TOTAL = "Total\nVotes\n"
FIRST = f"GOVERNOR\n{HEADER}{TOTAL}ANDERSON 10 2 0 12\n"
LAST = f"{HEADER}{TOTAL}VAN ZANDT 1,000 5 1 1,006\nTOTAL VOTES 1,010 7 1 1,018\n"
NAMES = {"STEPHEN SAMUELSO N": "Stephen Samuelson"}


def parse(*pages: str, **changes: object) -> list[SosRace]:
    return parse_primary_canvass(pages, canvass(**{"names": NAMES, **changes}))


def test_a_race_is_read_across_pages() -> None:
    [race] = parse(page(FIRST), page(LAST))
    assert race.statewide == {
        ("Greg Abbott", "REP"): 1010,
        ('Pete "Doc" Chambers', "REP"): 7,
        ("Stephen Samuelson", "REP"): 1,
    }
    rows = race.rows
    assert list(rows[rows["county_id"] == "48467"]["votes"]) == [1000, 5, 1]
    row = rows.iloc[0]
    assert (row["election_id"], row["primary_party"]) == ("2026-03-03_primary-rep", "REP")
    assert (row["contest_id"], row["source_id"]) == ("governor", "S12")


def test_columns_that_do_not_fit_are_printed_below_the_counties() -> None:
    first = (
        "GOVERNOR\nCounty\nGREG\nABBOTT\n[R]\nANDERSON 10\nANDREWS 3\n"
        "CHARLES\nCROUCH\n[R]\nTotal\nVotes\n5 15\n0 3\n"
    )
    last = "County\nGREG\nABBOTT\n[R]\nTOTAL VOTES 13\nCHARLES\nCROUCH\n[R]\nTotal\nVotes\n5 18\n"
    [race] = parse(page(first), page(last), names={})
    assert race.statewide == {("Greg Abbott", "REP"): 13, ("Charles Crouch", "REP"): 5}


def test_they_can_also_be_on_a_page_of_their_own() -> None:
    first = "GOVERNOR\nCounty\nGREG\nABBOTT\n[R]\nANDERSON 10\nANDREWS 3\nTOTAL VOTES 13\n"
    more = "CHARLES\nCROUCH\n[R]\nTotal\nVotes\n5 15\n0 3\n5 18\n"
    [race] = parse(page(first), page(more), names={})
    assert race.statewide == {("Greg Abbott", "REP"): 13, ("Charles Crouch", "REP"): 5}
    with pytest.raises(StageError, match="line up"):
        parse(page(first), page(more.replace("0 3\n", "")), names={})


def test_they_can_start_on_one_page_and_end_on_the_next() -> None:
    heading = "CHARLES\nCROUCH\n[R]\nTotal\nVotes\n"
    first = "GOVERNOR\nCounty\nGREG\nABBOTT\n[R]\nANDERSON 10\nANDREWS 3\nTOTAL VOTES 13\n"
    [race] = parse(page(f"{first}{heading}5 15\n"), page(f"{heading}0 3\n5 18\n"), names={})
    assert race.statewide == {("Greg Abbott", "REP"): 13, ("Charles Crouch", "REP"): 5}
    with pytest.raises(StageError, match="other names"):
        other = heading.replace("CHARLES", "CARLA")
        parse(page(f"{first}{heading}5 15\n"), page(f"{other}0 3\n5 18\n"), names={})


def test_a_long_name_can_push_out_the_party_and_break_at_a_hyphen() -> None:
    body = (
        "GOVERNOR\nCounty\nKENNETH\nMORGAN-\nAGUILERA\n[R]\nANGELA\nPRILLIMAN\nTotal\nVotes\n"
        "ANDERSON 4 5 9\nTOTAL VOTES 4 5 9\n"
    )
    [race] = parse(page(body), names={})
    assert [name for name, _ in race.statewide] == ["Kenneth Morgan-Aguilera", "Angela Prilliman"]


def test_a_party_can_have_one_candidate_and_several_races() -> None:
    body = "County\nAL\nBIG\n[R]\nTotal\nVotes\nANDERSON 4 4\nTOTAL VOTES 4 4\n"
    races = parse(
        page(f"U. S. REPRESENTATIVE DISTRICT 5\n{body}"),
        page(f"STATE SENATOR, DISTRICT 1\n{body}"),
        page(f"RAILROAD COMMISSIONER\n{body}"),
        names={},
    )
    contests = [r.rows["contest_id"].iloc[0] for r in races]
    assert contests == ["us-house-5", "railroad-commissioner"]


@pytest.mark.parametrize(
    ("old", "new", "message"),
    [
        ("10 2 0 12", "10 3 0 12", "ANDERSON"),
        ("10 2 0 12", "11 2 0 13", "Greg Abbott"),
        ("10 2 0 12", "12 12", "ANDERSON"),
        ("ANDERSON", "ANDERSEN", "ANDERSEN"),
        ("GREG", "CRAIG", "other names"),
    ],
)
def test_a_page_that_does_not_fit_is_rejected(old: str, new: str, message: str) -> None:
    with pytest.raises(StageError, match=message):
        parse(page(FIRST.replace(old, new)), page(LAST))


def test_a_race_without_a_total_is_rejected() -> None:
    with pytest.raises(StageError, match="governor"):
        parse(page(FIRST))


def test_a_correction_that_matches_nobody_is_rejected() -> None:
    with pytest.raises(StageError, match="NOBODY"):
        parse(page(FIRST), page(LAST), names={**NAMES, "NOBODY": "Nobody"})


@pytest.mark.parametrize(
    ("changes", "election"),
    [
        ({"primary_party": "DEM"}, "2026 REPUBLICAN PRIMARY ELECTION"),
        ({"type": "runoff"}, "2026 REPUBLICAN PRIMARY ELECTION"),
        ({}, "2026 REPUBLICAN PRIMARY RUNOFF ELECTION"),
        ({"date": "2024-03-05"}, "2026 REPUBLICAN PRIMARY ELECTION"),
    ],
)
def test_a_report_for_another_election_is_rejected(
    changes: dict[str, object], election: str
) -> None:
    with pytest.raises(StageError, match="S12"):
        parse(page(FIRST, election), page(LAST, election), **changes)
