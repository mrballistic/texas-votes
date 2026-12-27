from pathlib import Path

import pytest

from txvotes.errors import StageError
from txvotes.fetch import CanvassFile
from txvotes.normalize.canvass import display_name, parse_canvass, read_canvass
from txvotes.normalize.sos import SosRace
from txvotes.normalize.tlc import UnmappedParty

CANVASS = CanvassFile(
    source_id="S11",
    url="https://example.org/canvass.pdf",
    file="canvass.pdf",
    date="2026-11-03",
    type="general",
)
HEAD = """\
                                  Texas Secretary of State

                                  {report}
                            2026 NOVEMBER GENERAL ELECTION
                                     {day}

"""
OFFICE_HEAD = """\
OFFICE NAME                               CANVASS       CANVASS         VOTER     TURNOUT
                                            VOTES       PERCENT  REGISTRATION
                                                                        COUNT

"""


def totals(body: str, day: str = "November 03, 2026") -> str:
    head = HEAD.format(report="Official Canvass Report", day=day)
    return f"{head}{OFFICE_HEAD}{body}\n12/02/2026 09:21 AM              Page 1 of 90"


def counties(body: str, day: str = "November 03, 2026") -> str:
    head = HEAD.format(report="County by County Canvass Report", day=day)
    return f"{head}\n{body}\n2026-12-02                      Page 2 of 929"


GOVERNOR = """\
GOVERNOR                                                    19,041,684    52.24 %

GREG ABBOTT (I)                  REP             1,200        54.55 %

V. ALONZO ECHAVARRIA-            LIB               100         4.55 %
GARZA

GINA HINOJOSA                    DEM               900        40.91 %

                               Total             2,200
"""
GOVERNOR_HEAD = """\
                        GREG     GINA     V. ALONZO    Total
       County          ABBOTT  HINOJOSA   ECHAVARRIA-  Votes
                       [R] (I)   [D]      GARZA
                                           [L]
"""
GOVERNOR_1 = f"""\
GOVERNOR

{GOVERNOR_HEAD}
     ANDERSON           1,000     400       60         1,460
"""
GOVERNOR_2 = f"""\
{GOVERNOR_HEAD}
     VAN ZANDT            200     500       40           740

    TOTAL VOTES         1,200     900      100         2,200
"""


def parse(*pages: str, unmapped: list[UnmappedParty] | None = None) -> list[SosRace]:
    return parse_canvass(pages, CANVASS, [] if unmapped is None else unmapped)


def test_votes_are_read_by_county_across_pages() -> None:
    [race] = parse(totals(GOVERNOR), counties(GOVERNOR_1), counties(GOVERNOR_2))
    assert race.statewide == {
        ("Greg Abbott", "REP"): 1200,
        ("Gina Hinojosa", "DEM"): 900,
        ("V. Alonzo Echavarria-Garza", "LIB"): 100,
    }
    votes = {(r.county_id, r.party): r.votes for r in race.rows.itertuples()}
    assert votes == {
        ("48001", "REP"): 1000,
        ("48001", "DEM"): 400,
        ("48001", "LIB"): 60,
        ("48467", "REP"): 200,
        ("48467", "DEM"): 500,
        ("48467", "LIB"): 40,
    }
    row = race.rows.iloc[0]
    assert (row["election_id"], row["contest_id"]) == ("2026-11-03_general", "governor")
    assert (row["geography"], row["source_id"], row["vintage"]) == ("county", "S11", None)


def test_an_office_can_continue_on_the_next_page_of_totals() -> None:
    first, rest = GOVERNOR.split("V. ALONZO")
    pages = totals(first), totals("V. ALONZO" + rest)
    [race] = parse(*pages, counties(GOVERNOR_1), counties(GOVERNOR_2))
    assert len(race.statewide) == 3


def test_an_office_name_can_wrap() -> None:
    names = """\
JUSTICE, SUPREME COURT, PLACE 2 -                           19,041,684    51.13 %
UNEXPIRED TERM

CHARI KELLY                      DEM                10       100.00 %

                               Total                10
"""
    table = """\
JUSTICE, SUPREME COURT, PLACE 2 - UNEXPIRED TERM

                        CHARI    Total
       County           KELLY    Votes
                         [D]

     ANDERSON             10        10

    TOTAL VOTES           10        10
"""
    [race] = parse(totals(names), counties(table))
    assert set(race.rows["contest_id"]) == {"supreme-court-2"}


def test_offices_the_site_does_not_show_are_skipped() -> None:
    judge = GOVERNOR.replace("GOVERNOR ", "DISTRICT JUDGE, 30TH JUDICIAL DISTRICT ")
    house = GOVERNOR.replace("GOVERNOR ", "STATE REPRESENTATIVE DISTRICT 1 ")
    races = parse(totals(judge), totals(house), counties(GOVERNOR_1.replace("GOVERNOR", "JUDGE")))
    assert races == []


@pytest.mark.parametrize(
    ("old", "new", "message"),
    [
        ("60         1,460", "61         1,460", "ANDERSON"),
        ("400       60 ", "399       61 ", "Echavarria"),
        ("400       60 ", "400          ", "ANDERSON"),
        ("ANDERSON ", "ANDERSEN ", "ANDERSEN"),
    ],
)
def test_a_misread_county_is_rejected(old: str, new: str, message: str) -> None:
    assert old in GOVERNOR_1
    with pytest.raises(StageError, match=message):
        parse(totals(GOVERNOR), counties(GOVERNOR_1.replace(old, new)), counties(GOVERNOR_2))


def test_totals_that_do_not_add_up_are_rejected() -> None:
    with pytest.raises(StageError, match="governor"):
        parse(
            totals(GOVERNOR.replace("2,200", "2,201")), counties(GOVERNOR_1), counties(GOVERNOR_2)
        )


def test_the_two_reports_must_agree() -> None:
    wrong = GOVERNOR.replace("1,200", "1,201").replace("2,200", "2,201")
    with pytest.raises(StageError, match="governor"):
        parse(totals(wrong), counties(GOVERNOR_1), counties(GOVERNOR_2))


def test_a_race_without_county_figures_is_rejected() -> None:
    with pytest.raises(StageError, match="governor"):
        parse(totals(GOVERNOR))


def test_a_report_for_another_day_is_rejected() -> None:
    with pytest.raises(StageError, match="November 05, 2024"):
        parse(totals(GOVERNOR, "November 05, 2024"))


def test_candidates_with_equal_totals_cannot_be_told_apart() -> None:
    tied = GOVERNOR.replace("  900 ", "1,200 ").replace("2,200", "2,500")
    table = GOVERNOR_1.replace(" 400 ", "1,200").replace("1,460", "2,260")
    table2 = GOVERNOR_2.replace("500", "  0").replace("740", "240")
    table2 = table2.replace("  900 ", "1,200 ").replace("2,200", "2,500")
    with pytest.raises(StageError, match="same total"):
        parse(totals(tied), counties(table), counties(table2))


def test_unknown_party_is_reported() -> None:
    unmapped: list[UnmappedParty] = []
    [race] = parse(
        totals(GOVERNOR.replace("LIB", "QQQ")),
        counties(GOVERNOR_1),
        counties(GOVERNOR_2),
        unmapped=unmapped,
    )
    assert unmapped == [UnmappedParty("QQQ", "S11", 2026, "governor", "V. Alonzo Echavarria-Garza")]
    assert ("V. Alonzo Echavarria-Garza", "OTH") in race.statewide


@pytest.mark.parametrize(
    ("printed", "shown"),
    [
        ("GREG ABBOTT (I)", "Greg Abbott"),
        ("MELISSA MCDONOUGH", "Melissa McDonough"),
        ("FREDERICK D. HAYNES III", "Frederick D. Haynes III"),
        ("MARLÓN DURÁN", "Marlón Durán"),
        ('BRADFORD "BRAD" HALL', 'Bradford "Brad" Hall'),
        ("MARQUETTE GREENE-SCOTT", "Marquette Greene-Scott"),
        ("BETO O'ROURKE", "Beto O'Rourke"),
        ("ARTHUR DIBIANCA", "Arthur DiBianca"),
        ("YOLANDA R.  PRINCE", "Yolanda R. Prince"),
    ],
)
def test_names_are_not_shown_in_capitals(printed: str, shown: str) -> None:
    assert display_name(printed) == shown


def write_pdf(path: Path, pages: list[str]) -> None:
    """A PDF with one line of fixed-width text per line of each page."""
    objects = ["<< /Type /Catalog /Pages 2 0 R >>", "", ""]
    objects[2] = "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>"
    kids = []
    for page in pages:
        lines = [
            line.replace("\\", r"\\").replace("(", r"\(").replace(")", r"\)")
            for line in page.split("\n")
        ]
        text = "BT /F1 8 Tf 9 TL 20 760 Td " + " ".join(f"({line}) Tj T*" for line in lines) + " ET"
        objects.append(f"<< /Length {len(text)} >>\nstream\n{text}\nendstream")
        objects.append(
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {len(objects)} 0 R >>"
        )
        kids.append(f"{len(objects)} 0 R")
    objects[1] = f"<< /Type /Pages /Kids [{' '.join(kids)}] /Count {len(kids)} >>"
    content, offsets = b"%PDF-1.4\n", []
    for number, body in enumerate(objects, 1):
        offsets.append(len(content))
        content += f"{number} 0 obj\n{body}\nendobj\n".encode("latin-1")
    table = "".join(f"{offset:010d} 00000 n \n" for offset in offsets)
    end = f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n{table}"
    end += f"trailer << /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{len(content)}\n%%EOF"
    path.write_bytes(content + end.encode())


def test_the_pdf_itself_is_read(tmp_path: Path) -> None:
    pdf = tmp_path / "canvass.pdf"
    write_pdf(pdf, ["COVER", totals(GOVERNOR), counties(GOVERNOR_1), counties(GOVERNOR_2)])
    [race] = read_canvass(pdf, CANVASS, [])
    assert race.statewide["Gina Hinojosa", "DEM"] == 900


def canvass(**changes: object) -> CanvassFile:
    return CanvassFile.model_validate({**CANVASS.model_dump(), **changes})


# The state's 2022 and 2024 reports start some rows at the margin and cut off long county names.
OLDER_TOTALS = GOVERNOR.replace(" Total ", " Total Votes ").replace("GARZA\n", "")
OLDER_1 = f"""\
GOVERNOR

{GOVERNOR_HEAD}
COLLINGSWOR             1,000     400       60         1,460
"""
OLDER_2 = f"""\
{GOVERNOR_HEAD}
THROCKMORT                200     500       40           740

TOTAL VOTES             1,200     900      100         2,200
"""


def test_older_reports_start_rows_at_the_margin_and_cut_off_names() -> None:
    names = {"V. ALONZO ECHAVARRIA-": "V. Alonzo Echavarria-Garza"}
    pages = totals(OLDER_TOTALS), counties(OLDER_1), counties(OLDER_2)
    [race] = parse_canvass(pages, canvass(names=names), [])
    assert race.statewide[("V. Alonzo Echavarria-Garza", "LIB")] == 100
    assert set(race.rows["county_id"]) == {"48087", "48447"}


def test_a_correction_must_match_a_printed_name() -> None:
    pages = totals(GOVERNOR), counties(GOVERNOR_1), counties(GOVERNOR_2)
    with pytest.raises(StageError, match="NOBODY"):
        parse_canvass(pages, canvass(names={"NOBODY": "Nobody"}), [])


UNOPPOSED = """\
U. S. REPRESENTATIVE DISTRICT 9

                       AL GREEN (I)
      County              [DEM]        Total Votes
     BRAZORIA              30,075           30,075
      HARRIS              108,473          108,473
 TOTAL VOTES              138,548          138,548
"""


def test_races_can_be_named_when_there_is_no_statewide_report() -> None:
    named = canvass(candidates={"us-house-9": [("Al Green", "DEM")]})
    [race] = parse_canvass([counties(UNOPPOSED), counties(GOVERNOR_1)], named, [])
    assert race.statewide == {("Al Green", "DEM"): 138548}
    assert list(race.rows["votes"]) == [30075, 108473]


def test_a_named_race_must_be_in_the_report_and_add_up() -> None:
    with pytest.raises(StageError, match="us-house-11"):
        parse_canvass(
            [counties(UNOPPOSED)], canvass(candidates={"us-house-11": [("A", "REP")]}), []
        )
    named = canvass(candidates={"us-house-9": [("Al Green", "DEM")]})
    with pytest.raises(StageError, match="add up"):
        parse_canvass([counties(UNOPPOSED.replace("30,075 ", "30,076 ", 1))], named, [])
    with pytest.raises(StageError, match="us-house-9"):
        parse_canvass([counties(UNOPPOSED.replace("30,075", "30,076"))], named, [])


def test_a_race_the_report_misprints_can_be_skipped() -> None:
    pages = totals(GOVERNOR), counties(GOVERNOR_1), counties(GOVERNOR_2)
    assert parse_canvass(pages, canvass(skip=["governor"]), []) == []
    with pytest.raises(StageError, match="us-senate"):
        parse_canvass(pages, canvass(skip=["us-senate"]), [])
