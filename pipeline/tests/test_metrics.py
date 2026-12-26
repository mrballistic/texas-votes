import pandas as pd
import pytest
from shapely.geometry import Point, box

from txvotes.metrics import (
    DistrictShape,
    efficiency_gap,
    mean_median,
    plan_contest_metrics,
    polsby_popper,
    reock,
)


def test_gap_favors_p1() -> None:
    # P1 wins 6 of 7 at 60-40 and loses one 0-100: W1 = 6*9 = 54, W2 = 6*40 + 49 = 289, T = 700.
    assert efficiency_gap([60] * 6 + [0], [40] * 6 + [100]) == pytest.approx((289 - 54) / 700)


def test_gap_is_zero_for_a_symmetric_map() -> None:
    assert efficiency_gap([60] * 4 + [40] * 4, [40] * 4 + [60] * 4) == 0


def test_gap_changes_sign_when_parties_swap() -> None:
    a, b = [60] * 6 + [0], [40] * 6 + [100]
    left, right = efficiency_gap(a, b), efficiency_gap(b, a)
    assert left is not None and right is not None
    assert left == -right


def test_tied_district_favors_nobody() -> None:
    assert efficiency_gap([50] * 7, [50] * 7) == 0


def test_fewer_than_seven_districts_has_no_value() -> None:
    assert efficiency_gap([60] * 6, [40] * 6) is None
    assert mean_median([60] * 6, [40] * 6) is None


def test_mean_median() -> None:
    assert mean_median([60] * 6 + [0], [40] * 6 + [100]) == pytest.approx(0.6 - 3.6 / 7)
    assert mean_median([50] * 7, [50] * 7) == 0
    even = mean_median([10, 20, 30, 40, 50, 60, 70], [90, 80, 70, 60, 50, 40, 30])
    assert even == pytest.approx(0, abs=1e-12)


def test_district_without_two_party_votes_is_left_out() -> None:
    assert mean_median([60] * 6 + [0, 0], [40] * 6 + [100, 0]) == pytest.approx(0.6 - 3.6 / 7)


def test_compactness() -> None:
    square, circle = box(0, 0, 1, 1), Point(0, 0).buffer(1, quad_segs=256)
    assert (polsby_popper(square), reock(square)) == (0.785, 0.637)
    assert (polsby_popper(circle), reock(circle)) == (1.0, 1.0)


SHAPES = {d: DistrictShape(0.5, 0.25) for d in range(1, 8)}


def votes(rows: dict[int, dict[str, float]]) -> pd.DataFrame:
    table = pd.DataFrame(
        [(d, party, n) for d, by_party in rows.items() for party, n in by_party.items()],
        columns=["district", "party", "votes"],
    )
    return table.assign(candidate=table["party"])


def test_plan_metrics() -> None:
    rows = {d: {"REP": 60.4, "DEM": 39.6, "LIB": 2.0} for d in range(1, 7)}
    rows[7] = {"DEM": 100.0, "REP": 0.0}
    m = plan_contest_metrics("P", "e", "president", votes(rows), SHAPES)
    assert (m.computable, m.reason, m.p1, m.p2) == (True, None, "REP", "DEM")
    assert (m.districts[0].p1, m.districts[0].p2, m.districts[0].other) == (60, 40, 2)
    assert (m.districts[0].winner, m.districts[6].winner) == ("REP", "DEM")
    assert m.p1_seat_share == pytest.approx(6 / 7, abs=1e-4)
    assert m.p1_vote_share == pytest.approx(360 / 700, abs=1e-4)
    assert m.efficiency_gap == pytest.approx(235 / 700, abs=1e-4)
    assert (m.mean_polsby_popper, m.mean_reock) == (0.5, 0.25)


def test_third_party_can_win_a_district() -> None:
    rows = {d: {"REP": 60.0, "DEM": 40.0} for d in range(1, 7)}
    rows[7] = {"IND": 90.0, "REP": 5.0, "DEM": 5.0}
    m = plan_contest_metrics("P", "e", "president", votes(rows), SHAPES)
    assert m.districts[6].winner == "IND"
    assert m.p1_seat_share == pytest.approx(6 / 7, abs=1e-4)


def test_rival_independents_are_not_one_party() -> None:
    # Two independents outpoll the Democrat together, but neither does alone.
    table = pd.concat(
        [
            votes({d: {"REP": 40.0, "DEM": 25.0} for d in range(1, 8)}).assign(candidate="x"),
            votes({d: {"IND": 20.0} for d in range(1, 8)}).assign(candidate="Strayhorn"),
            votes({d: {"IND": 15.0} for d in range(1, 8)}).assign(candidate="Friedman"),
        ]
    )
    table.loc[table["party"] == "DEM", "candidate"] = "y"
    m = plan_contest_metrics("P", "e", "governor", table, SHAPES)
    assert (m.p1, m.p2) == ("REP", "DEM")
    assert (m.districts[0].p2, m.districts[0].other) == (25, 35)
    assert m.p1_vote_share == pytest.approx(40 / 65, abs=1e-4)


def test_district_with_no_votes_is_listed_without_a_winner() -> None:
    rows = {d: {"REP": 60.0, "DEM": 40.0} for d in range(1, 7)}
    m = plan_contest_metrics("P", "e", "president", votes(rows), SHAPES)
    assert len(m.districts) == 7
    assert m.districts[6].winner is None


def test_uncontested_race_has_no_fairness_values() -> None:
    m = plan_contest_metrics(
        "P", "e", "us-senate", votes({d: {"REP": 10.0} for d in range(1, 8)}), SHAPES
    )
    assert (m.p1, m.p2, m.computable) == ("REP", None, True)
    assert m.efficiency_gap is m.mean_median is m.p1_seat_share is m.p1_vote_share is None
