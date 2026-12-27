from pathlib import Path

import pandas as pd
import pytest

from txvotes.elections import Election
from txvotes.errors import StageError
from txvotes.models import RESULT_COLUMNS
from txvotes.normalize.combine import combine, read_official_totals
from txvotes.normalize.sos import SosRace

G2004 = Election("2004-11-02", "general")
G2010 = Election("2010-11-02", "general")
G2012 = Election("2012-11-06", "general")

Row = tuple[str, str, str, int]  # unit, candidate, party, votes


def frame(election: Election, contest: str, source: str, rows: list[Row]) -> pd.DataFrame:
    precinct = source == "S1"
    records = [
        {
            "election_id": election.id,
            "election_date": election.date,
            "election_type": election.type,
            "primary_party": election.primary_party,
            "contest_id": contest,
            "office": contest.rstrip("-0123456789"),
            "district": None,
            "geography": "precinct" if precinct else "county",
            "county_id": unit[:5],
            "unit_id": f"v:{unit}" if precinct else unit,
            "vintage": "v" if precinct else None,
            "candidate": name,
            "party": party,
            "votes": votes,
            "source_id": source,
        }
        for unit, name, party, votes in rows
    ]
    return pd.DataFrame(records, columns=RESULT_COLUMNS).astype({"district": "Int64"})


def race(election: Election, contest: str, rows: list[Row]) -> SosRace:
    df = frame(election, contest, "S7", rows)
    return SosRace(df, {(n, p): v for _, n, p, v in rows})


def candidates(df: pd.DataFrame, geography: str) -> set[tuple[str, str]]:
    df = df[df["geography"] == geography]
    return set(zip(df["candidate"], df["party"], strict=True))


def test_county_rows_come_from_state_through_2010() -> None:
    precinct = frame(G2010, "governor", "S1", [("48001-1", "Perry", "REP", 90)])
    result = combine(precinct, [race(G2010, "governor", [("48001", "Rick Perry", "REP", 100)])])
    county = result.results[result.results["geography"] == "county"]
    assert list(zip(county["votes"], county["source_id"], strict=True)) == [(100, "S7")]


def test_county_rows_are_precinct_sums_from_2012() -> None:
    rows = [("48001-1", "Cruz", "REP", 4), ("48001-2", "Cruz", "REP", 5)]
    precinct = frame(G2012, "us-senate", "S1", rows)
    result = combine(precinct, [race(G2012, "us-senate", [("48001", "Ted Cruz", "REP", 10)])])
    county = result.results[result.results["geography"] == "county"]
    assert county[["unit_id", "candidate", "votes", "source_id"]].to_numpy().tolist() == [
        ["48001", "Ted Cruz", 9, "S1"]
    ]
    assert county["vintage"].isna().all()


def test_omitted_votes() -> None:
    precinct = frame(G2010, "governor", "S1", [("48001-1", "Perry", "REP", 94)])
    state = race(
        G2010, "governor", [("48001", "Rick Perry", "REP", 94), ("48001", "Al Doe", "LIB", 6)]
    )
    omitted = combine(precinct, [state]).omitted
    assert omitted.to_dict("records") == [
        {"election_id": G2010.id, "contest_id": "governor", "omitted_votes": 6}
    ]


def test_omitted_votes_are_never_negative() -> None:
    precinct = frame(G2010, "governor", "S1", [("48001-1", "Perry", "REP", 101)])
    result = combine(precinct, [race(G2010, "governor", [("48001", "Rick Perry", "REP", 100)])])
    assert list(result.omitted["omitted_votes"]) == [0]


def test_full_names_replace_surnames() -> None:
    rows = [("48001-1", "Bush", "REP", 1), ("48001-1", "LaRouche", "WRI", 1)]
    precinct = frame(G2004, "president", "S1", rows)
    state_rows = [("48001", "George W. Bush", "REP", 1), ("48001", "L. LaRouche, Jr.", "WRI", 1)]
    results = combine(precinct, [race(G2004, "president", state_rows)]).results
    assert candidates(results, "precinct") == {
        ("George W. Bush", "REP"),
        ("L. LaRouche, Jr.", "WRI"),
    }


def test_names_use_curly_quotes_everywhere() -> None:
    precinct = frame(G2010, "governor", "S1", [("48001-1", "O'Neill", "REP", 1)])
    result = combine(precinct, [race(G2010, "governor", [("48001", "Pat O'Neill", "REP", 1)])])
    assert set(result.results["candidate"]) == set(result.official["candidate"]) == {"Pat O’Neill"}


def test_same_surname_is_matched_on_party() -> None:
    rows = [("48001-1", "Smith", "REP", 2), ("48001-1", "Smith", "DEM", 1)]
    state = [("48001", "Lamar S. Smith", "REP", 2), ("48001", "Rhett R. Smith", "DEM", 1)]
    results = combine(
        frame(G2004, "us-house-21", "S1", rows), [race(G2004, "us-house-21", state)]
    ).results
    assert candidates(results, "precinct") == {
        ("Lamar S. Smith", "REP"),
        ("Rhett R. Smith", "DEM"),
    }


def test_ambiguous_surname_is_left_alone() -> None:
    state = [("48001", "Ann Lee", "IND", 1), ("48001", "Bob Lee", "IND", 1)]
    results = combine(
        frame(G2004, "us-house-1", "S1", [("48001-1", "Lee", "IND", 2)]),
        [race(G2004, "us-house-1", state)],
    ).results
    assert candidates(results, "precinct") == {("Lee", "IND")}


def test_lone_railroad_seat_is_dropped() -> None:
    precinct = frame(G2004, "railroad-commissioner-2", "S1", [("48001-1", "Doe", "REP", 1)])
    state = race(G2004, "railroad-commissioner", [("48001", "Al Doe", "REP", 1)])
    results = combine(precinct, [state]).results
    assert set(results["contest_id"]) == {"railroad-commissioner"}
    assert candidates(results, "precinct") == {("Al Doe", "REP")}


def test_railroad_seats_are_matched_by_candidate() -> None:
    precinct = pd.concat(
        [
            frame(G2012, "railroad-commissioner-1", "S1", [("48001-1", "Craddick", "REP", 1)]),
            frame(G2012, "railroad-commissioner-2", "S1", [("48001-1", "Smitherman", "REP", 2)]),
        ]
    )
    state = [
        race(G2012, "railroad-commissioner-unexpired", [("48001", "B. Smitherman", "REP", 2)]),
        race(G2012, "railroad-commissioner", [("48001", "Christi Craddick", "REP", 1)]),
    ]
    results = combine(precinct, state).results
    rows = results[results["geography"] == "precinct"]
    assert dict(zip(rows["contest_id"], rows["candidate"], strict=True)) == {
        "railroad-commissioner": "Christi Craddick",
        "railroad-commissioner-unexpired": "B. Smitherman",
    }


def test_court_seats_are_matched_by_candidate_not_number() -> None:
    precinct = pd.concat(
        [
            frame(G2004, "supreme-court-1", "S1", [("48001-1", "Hankinson", "REP", 1)]),
            frame(G2004, "supreme-court-3", "S1", [("48001-1", "Enoch", "REP", 2)]),
        ]
    )
    state = [
        race(G2004, "supreme-court-1", [("48001", "Craig T. Enoch", "REP", 2)]),
        race(G2004, "supreme-court-4", [("48001", "Deborah Hankinson", "REP", 1)]),
    ]
    results = combine(precinct, state).results
    rows = results[results["geography"] == "precinct"]
    assert dict(zip(rows["contest_id"], rows["candidate"], strict=True)) == {
        "supreme-court-1": "Craig T. Enoch",
        "supreme-court-4": "Deborah Hankinson",
    }


def test_seat_with_the_same_number_but_other_people_exits_4() -> None:
    precinct = frame(G2004, "supreme-court-1", "S1", [("48001-1", "Hankinson", "REP", 1)])
    state = race(G2004, "supreme-court-1", [("48001", "Craig T. Enoch", "REP", 2)])
    with pytest.raises(StageError, match="supreme-court-1") as error:
        combine(precinct, [state])
    assert error.value.exit_code == 4


def test_accents_do_not_prevent_a_match() -> None:
    precinct = frame(G2004, "governor", "S1", [("48001-1", "Yanez", "DEM", 1)])
    results = combine(
        precinct, [race(G2004, "governor", [("48001", "Linda Yañez", "DEM", 1)])]
    ).results
    assert candidates(results, "precinct") == {("Linda Yañez", "DEM")}


def test_last_unmatched_candidate_of_a_party_is_matched() -> None:
    rows = [("48001-1", "Dogget Taylor", "REP", 1), ("48001-1", "Doe", "DEM", 1)]
    state = [("48001", "Teresa Doggett", "REP", 1), ("48001", "Al Doe", "DEM", 1)]
    results = combine(
        frame(G2004, "us-house-10", "S1", rows), [race(G2004, "us-house-10", state)]
    ).results
    assert candidates(results, "precinct") == {("Teresa Doggett", "REP"), ("Al Doe", "DEM")}


def test_write_in_total_is_not_given_to_one_person() -> None:
    results = combine(
        frame(G2004, "president", "S1", [("48001-1", "Write-In", "WRI", 5)]),
        [race(G2004, "president", [("48001", "Jo Roe", "WRI", 5)])],
    ).results
    assert candidates(results, "precinct") == {("Write-In", "WRI")}


def test_two_railroad_seats_keep_numbers() -> None:
    precinct = pd.concat(
        frame(G2012, f"railroad-commissioner-{n}", "S1", [("48001-1", "Doe", "REP", 1)])
        for n in (1, 2)
    )
    contests = set(combine(precinct, []).results["contest_id"])
    assert contests == {"railroad-commissioner-1", "railroad-commissioner-2"}


def test_official_totals_are_kept() -> None:
    precinct = frame(G2010, "governor", "S1", [("48001-1", "Perry", "REP", 94)])
    state = race(G2010, "governor", [("48001", "Rick Perry", "REP", 100)])
    assert combine(precinct, [state]).official.to_dict("records") == [
        {
            "election_id": G2010.id,
            "contest_id": "governor",
            "candidate": "Rick Perry",
            "party": "REP",
            "votes": 100,
            "source": "S7",
        }
    ]


def test_official_totals_name_the_report_they_come_from() -> None:
    g2026 = Election("2026-11-03", "general")
    df = frame(g2026, "governor", "S11", [("48001", "Gina Hinojosa", "DEM", 7)])
    result = combine(frame(G2012, "governor", "S1", []), [SosRace(df, {})])
    assert list(result.official["source"]) == ["S11"]
    assert list(result.results["source_id"]) == ["S11"]


def test_recent_totals_supply_names_and_omitted_votes() -> None:
    columns = ["election_id", "contest_id", "candidate", "party", "votes", "source"]
    g2020 = Election("2020-11-03", "general")
    totals = pd.DataFrame(
        [
            (g2020.id, "president", "Donald J. Trump", "REP", 12, "FEC"),
            (g2020.id, "us-senate", "John Cornyn", "REP", None, None),
        ],
        columns=columns,
    ).astype({"votes": "Int64"})
    precinct = pd.concat(
        [
            frame(g2020, "president", "S1", [("48001-1", "Trump", "REP", 10)]),
            frame(g2020, "us-senate", "S1", [("48001-1", "Cornyn", "REP", 10)]),
        ]
    )
    result = combine(precinct, [], totals)
    assert candidates(result.results, "county") == {
        ("Donald J. Trump", "REP"),
        ("John Cornyn", "REP"),
    }
    assert result.omitted.to_dict("records") == [
        {"election_id": g2020.id, "contest_id": "president", "omitted_votes": 2}
    ]


def test_a_dataset_can_bring_its_own_official_totals(tmp_path: Path) -> None:
    shipped = read_official_totals(tmp_path)
    assert "Donald J. Trump" in set(shipped["candidate"])
    (tmp_path / "official_totals.yaml").write_text(
        "- election_id: e\n  contest_id: president\n  source: X\n"
        "  candidates: [{name: Al Doe, party: REP, votes: 3}]\n"
    )
    assert list(read_official_totals(tmp_path)["candidate"]) == ["Al Doe"]


def test_state_county_rows_fill_a_contest_the_council_leaves_out() -> None:
    precinct = frame(G2012, "us-senate", "S1", [("48001-1", "Cruz", "REP", 4)])
    races = [
        race(G2012, "us-senate", [("48001", "Ted Cruz", "REP", 10)]),
        race(G2012, "us-house-3", [("48001", "Sam Johnson", "REP", 7)]),
    ]
    results = combine(precinct, races).results
    house = results[results["contest_id"] == "us-house-3"]
    assert house[["geography", "candidate", "votes", "source_id"]].to_numpy().tolist() == [
        ["county", "Sam Johnson", 7, "S7"]
    ]
    senate = results[(results["contest_id"] == "us-senate") & (results["geography"] == "county")]
    assert list(senate["source_id"]) == ["S1"]
