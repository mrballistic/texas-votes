import geopandas as gpd
import pandas as pd
import pytest
from builders import DEFAULT_ROWS, G2008, G2012, NEW, OLD, Row, result_rows
from shapely.geometry import Polygon, box

from txvotes.allocate import (
    COUNTIES,
    allocate_votes,
    area_weights,
    index_votes,
    split_units,
    votes_by_layer,
)
from txvotes.elections import Election
from txvotes.geo.layers import AREA_CRS


def units(shapes: dict[str, Polygon]) -> gpd.GeoDataFrame:
    return gpd.GeoDataFrame({"unit_id": list(shapes)}, geometry=list(shapes.values()), crs=AREA_CRS)


def plan(*shapes: Polygon) -> gpd.GeoDataFrame:
    return gpd.GeoDataFrame(
        {"district": range(1, len(shapes) + 1)}, geometry=list(shapes), crs=AREA_CRS
    )


def weights(unit: Polygon, *districts: Polygon) -> dict[int, float]:
    rows = area_weights(units({"u": unit}), plan(*districts))
    return {int(d): round(w, 6) for d, w in zip(rows["district"], rows["weight"], strict=True)}


LEFT, RIGHT = box(0, 0, 1000, 1000), box(1000, 0, 2000, 1000)


def test_split_unit_keeps_its_shares() -> None:
    assert weights(box(400, 0, 1400, 1000), LEFT, RIGHT) == {1: 0.6, 2: 0.4}


def test_slivers_are_snapped_away() -> None:
    assert weights(box(5, 0, 1005, 1000), LEFT, RIGHT) == {1: 1.0}


def test_two_percent_is_not_a_sliver() -> None:
    assert weights(box(20, 0, 1020, 1000), LEFT, RIGHT) == {1: 0.98, 2: 0.02}


def test_area_outside_the_plan_is_ignored() -> None:
    assert weights(box(500, -1000, 1500, 1000), LEFT, RIGHT) == {1: 0.5, 2: 0.5}


def test_unit_outside_the_plan_goes_to_the_nearest_district() -> None:
    assert weights(box(2100, 0, 2200, 100), LEFT, RIGHT) == {2: 1.0}


def test_every_unit_has_weights_that_sum_to_one() -> None:
    many = units({f"u{i}": box(i * 90, 0, i * 90 + 90, 1000) for i in range(22)})
    rows = area_weights(many, plan(LEFT, RIGHT))
    totals = rows.groupby("unit_id")["weight"].sum()
    assert len(totals) == 22
    assert totals.to_numpy() == pytest.approx(1)


def test_votes_are_conserved() -> None:
    w = pd.DataFrame({"unit_id": ["a", "a", "b"], "district": [1, 2, 2], "weight": [0.3, 0.7, 1.0]})
    votes = pd.DataFrame(
        {
            "election_id": "e",
            "contest_id": "president",
            "unit_id": ["a", "b", "a"],
            "party": ["DEM", "DEM", "REP"],
            "candidate": ["DEM", "DEM", "REP"],
            "votes": [101, 7, 13],
        }
    )
    result = allocate_votes(votes, w)
    assert result.groupby("party")["votes"].sum().to_dict() == pytest.approx(
        {"DEM": 108, "REP": 13}
    )
    dem2 = result[(result["party"] == "DEM") & (result["district"] == 2)]["votes"]
    assert float(dem2.iloc[0]) == pytest.approx(77.7)


def test_unit_without_weights_is_an_error() -> None:
    w = pd.DataFrame({"unit_id": ["a"], "district": [1], "weight": [1.0]})
    votes = pd.DataFrame(
        {
            "election_id": "e",
            "contest_id": "c",
            "unit_id": ["zzz"],
            "party": ["DEM"],
            "candidate": ["DEM"],
            "votes": [1],
        }
    )
    with pytest.raises(ValueError, match="zzz"):
        allocate_votes(votes, w)


def test_split_units_lists_only_split_ones() -> None:
    w = pd.DataFrame(
        {
            "unit_id": ["48001", "48003", "48003"],
            "district": [1, 1, 2],
            "weight": [1.0, 0.6, 0.4],
        }
    )
    assert split_units(w) == ["48003"]


def test_county_votes_are_used_only_where_there_are_no_precincts() -> None:
    g2026 = Election("2026-11-03", "general")
    rows: list[Row] = [*DEFAULT_ROWS, (g2026, "governor", "48001", "Gina Hinojosa", "DEM", 7)]
    layers = votes_by_layer(index_votes(result_rows(rows)))
    assert {layer: set(votes["election_id"]) for layer, votes in layers.items()} == {
        COUNTIES: {g2026.id},
        OLD: {G2008.id},
        NEW: {G2012.id},
    }
    assert list(layers[COUNTIES]["votes"]) == [7]
