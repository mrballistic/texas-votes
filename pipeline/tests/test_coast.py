import geopandas as gpd
import pytest
from shapely.geometry import box

from txvotes.geo.coast import sea_within, trim
from txvotes.geo.layers import AREA_CRS
from txvotes.geo.outlines import outlines

KM = 1000


def frame(shapes: dict[str, object]) -> gpd.GeoDataFrame:
    return gpd.GeoDataFrame({"unit_id": list(shapes)}, geometry=list(shapes.values()), crs=AREA_CRS)


# Two inland units, one half in the sea and one wholly in it. Land ends at x = 25 km.
UNITS = frame(
    {
        "west": box(0, 0, 10 * KM, 10 * KM),
        "middle": box(10 * KM, 0, 20 * KM, 10 * KM),
        "coast": box(20 * KM, 0, 30 * KM, 10 * KM),
        "open water": box(30 * KM, 0, 40 * KM, 10 * KM),
    }
)
LAND = box(0.05 * KM, -5 * KM, 25 * KM, 15 * KM)  # its west edge is 50 m off ours


def area(gdf: gpd.GeoDataFrame, unit: str) -> float:
    return float(gdf.set_index("unit_id").geometry[unit].area) / KM**2


def test_only_water_is_removed() -> None:
    trimmed = trim(UNITS, sea_within(UNITS, LAND), voted=set())
    assert area(trimmed, "west") == 100
    assert area(trimmed, "middle") == 100
    assert area(trimmed, "coast") == pytest.approx(50, rel=0.01)
    assert "open water" not in set(trimmed["unit_id"])


def test_a_unit_with_votes_is_never_dropped() -> None:
    trimmed = trim(UNITS, sea_within(UNITS, LAND), voted={"open water"})
    assert area(trimmed, "open water") == 100


def test_the_original_shapes_are_untouched() -> None:
    before = UNITS.copy()
    trim(UNITS, sea_within(UNITS, LAND), voted=set())
    assert before.geom_equals(UNITS).all()


def test_no_sea_changes_nothing() -> None:
    inland = UNITS.iloc[:2]
    assert trim(inland, sea_within(inland, LAND), voted=set()).geom_equals(inland).all()


def test_outlines_share_edges_and_keep_every_unit() -> None:
    X, Y = 1_500_000, 7_500_000
    gdf = frame(
        {"b": box(X, Y, X + 9 * KM, Y + 9 * KM), "a": box(X + 9 * KM, Y, X + 18 * KM, Y + 9 * KM)}
    ).assign(name=["Zed", "Abe"])
    rows = outlines(gdf, "unit_id", tolerance=50)
    assert [(r["id"], r["name"]) for r in rows] == [("a", "Abe"), ("b", "Zed")]
    points = [
        {tuple(ring[i : i + 2]) for ring in r["rings"] for i in range(0, len(ring), 2)}
        for r in rows
    ]
    assert len(points[0] & points[1]) == 2
    west, south, east, north = rows[0]["bbox"]
    lon, lat = rows[0]["center"]
    assert west < lon < east and south < lat < north


def test_a_ring_is_closed_once() -> None:
    gdf = frame({"a": box(1_500_000, 7_500_000, 1_509_000, 7_509_000)}).assign(name="Abe")
    [ring] = outlines(gdf, "unit_id", tolerance=50)[0]["rings"]
    assert len(ring) == 10
    assert ring[:2] == ring[-2:]
