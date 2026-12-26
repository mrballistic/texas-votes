import gzip
import logging
import zipfile
from pathlib import Path

import geopandas as gpd
import mapbox_vector_tile
import pytest
from pmtiles.reader import MmapSource, Reader
from shapely.geometry import Point, Polygon, box

from txvotes.errors import StageError
from txvotes.geo.layers import (
    AREA_CRS,
    load_counties,
    load_places,
    load_plan,
    load_vtds,
    repair,
    representable_plans,
)
from txvotes.geo.lineage import build_lineage
from txvotes.geo.tiles import write_tiles
from txvotes.paths import Paths
from txvotes.plans import Plan, load_plans

X, Y = 1_500_000, 7_500_000  # a point inside Texas in EPSG:3083


def square(col: int, row: int = 0, size: int = 10_000) -> Polygon:
    return box(X + col * size, Y + row * size, X + (col + 1) * size, Y + (row + 1) * size)


def write_shapefile(path: Path, name: str, gdf: gpd.GeoDataFrame) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    folder = path.parent / f"_{name}"
    folder.mkdir()
    gdf.to_file(folder / f"{name}.shp")
    with zipfile.ZipFile(path, "w") as z:
        for part in folder.iterdir():
            z.write(part, f"{name}/{part.name}")


@pytest.fixture
def paths(tmp_path: Path) -> Paths:
    vtds = gpd.GeoDataFrame(
        {"CNTY": [1, 1, 3], "VTD": ["0001", "0002", "0001"]},
        geometry=[square(0), square(1), square(2)],
        crs=AREA_CRS,
    ).to_crs(3081)
    write_shapefile(tmp_path / "raw/S2/vtd2024pg.zip", "VTDs", vtds)
    return Paths.under(tmp_path)


def test_vtd_keys_match_results(paths: Paths) -> None:
    vtds = load_vtds(paths, "vtd2024pg")
    assert vtds.crs == AREA_CRS
    assert list(vtds["unit_id"]) == [
        "vtd2024pg:48001-0001",
        "vtd2024pg:48001-0002",
        "vtd2024pg:48003-0001",
    ]
    assert list(vtds["name"]) == ["Anderson 0001", "Anderson 0002", "Andrews 0001"]


def test_counties_are_merged_precincts(paths: Paths) -> None:
    counties = load_counties(paths).set_index("county_id")
    assert list(counties.index) == ["48001", "48003"]
    assert counties.loc["48001", "geometry"].area == pytest.approx(2e8, rel=1e-3)
    assert counties.loc["48001", "name"] == "Anderson"
    assert counties.loc["48001", "end_date"] == "9999-12-31"


def test_council_plan(paths: Paths) -> None:
    plan = gpd.GeoDataFrame({"District": [2, 1]}, geometry=[square(0), square(1)], crs=AREA_CRS)
    write_shapefile(paths.raw / "S10/PLANC1.zip", "PLANC1", plan)
    loaded = load_plan(paths, Plan("PLANC1", "congress", 2012, 2020, "S10"))
    assert list(loaded["district"]) == [1, 2]
    assert set(loaded["plan_id"]) == {"PLANC1"}


def test_congress_plan_keeps_only_texas(paths: Paths) -> None:
    plan = gpd.GeoDataFrame(
        {"STATENAME": ["Texas", "Ohio"], "DISTRICT": [1.0, 1.0]},
        geometry=[square(0), square(1)],
        crs=AREA_CRS,
    )
    write_shapefile(paths.raw / "S9/districts103.zip", "districts103", plan)
    assert len(load_plan(paths, Plan("PLANC657", "congress", 1992, 1994, "S9:103"))) == 1


def test_plan_without_geometry_is_logged(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.INFO)
    kept = representable_plans([Plan("PLANS567", "tx-senate", 1992, 1992, None)])
    assert kept == []
    assert "plan PLANS567: no geometry, skipped" in caplog.text


def test_shipped_plans() -> None:
    plans = load_plans()
    assert len(plans) == 23
    assert all(p.source for p in plans if p.last_year >= 2012 or p.chamber == "congress")
    for chamber in ("congress", "tx-senate", "tx-house"):
        years = [y for p in plans if p.chamber == chamber for y in p.years]
        assert years == list(range(1992, 2027, 2))


def test_repair_fixes_small_faults() -> None:
    bad = Polygon(
        [(0, 0), (1000, 0), (1000, 1000), (500, 1000), (500.01, 1001), (500, 1000), (0, 1000)]
    )
    gdf = gpd.GeoDataFrame({"a": [1]}, geometry=[bad], crs=AREA_CRS)
    fixed = repair(gdf, "test")
    assert fixed.is_valid.all()
    assert set(fixed.geom_type) <= {"Polygon", "MultiPolygon"}


def test_repair_that_loses_area_exits_5() -> None:
    ring = [(0, 0), (10, 0), (10, 10), (0, 10)]
    twice = Polygon([*ring, *ring])
    with pytest.raises(StageError, match="test") as error:
        repair(gpd.GeoDataFrame({"a": [1]}, geometry=[twice], crs=AREA_CRS), "test")
    assert error.value.exit_code == 5


def units(ids: list[str], shapes: list[Polygon]) -> gpd.GeoDataFrame:
    return gpd.GeoDataFrame({"unit_id": ids}, geometry=shapes, crs=AREA_CRS)


def test_lineage_uses_the_polygon_holding_the_center() -> None:
    base = units(["new:a", "new:b"], [square(0), square(5)])
    earlier = units(["old:1", "old:2"], [square(0).buffer(100), square(1)])
    rows = build_lineage(base, {"old": earlier}).to_dict("records")
    assert rows[0] == {"base_unit_id": "new:a", "vintage": "old", "unit_id": "old:1"}
    assert rows[1]["base_unit_id"] == "new:b"
    assert rows[1]["unit_id"] is None


def test_lineage_is_one_row_per_unit_when_polygons_overlap() -> None:
    base = units(["new:a"], [square(0)])
    earlier = units(["old:1", "old:2"], [square(0), square(0)])
    assert len(build_lineage(base, {"old": earlier})) == 1


def test_tiles_keep_every_feature_and_its_properties(tmp_path: Path) -> None:
    gdf = gpd.GeoDataFrame(
        {
            "unit_id": [f"v:{i}" for i in range(40)],
            "county_id": "48001",
            "name": [f"Anderson {i}" for i in range(40)],
        },
        geometry=[square(i % 8, i // 8, 1000) for i in range(40)],
        crs=AREA_CRS,
    )
    target = tmp_path / "vtd_test.pmtiles"
    write_tiles(gdf, target, 5, 6)
    with target.open("rb") as file:
        reader = Reader(MmapSource(file))
        assert (reader.header()["min_zoom"], reader.header()["max_zoom"]) == (5, 6)
        lon, lat = gdf.to_crs(4326).geometry.iloc[0].centroid.coords[0]
        layer = tile_at(reader, lon, lat, 5)["vtd_test"]
    assert {f["properties"]["unit_id"] for f in layer["features"]} == set(gdf["unit_id"])
    assert set(layer["features"][0]["properties"]) == {"unit_id", "county_id", "name"}


def tile_at(reader: Reader, lon: float, lat: float, zoom: int) -> dict:  # type: ignore[type-arg]
    import math

    n = 2**zoom
    x = int((lon + 180) / 360 * n)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    data = reader.get(zoom, x, y)
    assert data is not None
    return mapbox_vector_tile.decode(gzip.decompress(data))  # type: ignore[no-any-return]


def test_places(tmp_path: Path) -> None:
    raw = tmp_path / "raw/GAZ"
    raw.mkdir(parents=True)
    columns = "USPS GEOID ANSICODE NAME LSAD FUNCSTAT ALAND AWATER ALAND_SQMI AWATER_SQMI"
    header = "\t".join([*columns.split(), "INTPTLAT", "INTPTLONG   "]) + "\n"
    (raw / "places.txt").write_text(
        header + "TX\t4835000\t1\tHouston city\t25\tA\t1\t1\t1\t1\t29.786\t-95.3885   \n"
    )
    assert load_places(Paths.under(tmp_path), ["Houston"]) == [
        {"name": "Houston", "lat": 29.786, "lon": -95.3885}
    ]
    with pytest.raises(StageError, match="Nowhere"):
        load_places(Paths.under(tmp_path), ["Nowhere"])


def test_point_helper_is_inside_texas() -> None:
    lon, lat = gpd.GeoSeries([Point(X, Y)], crs=AREA_CRS).to_crs(4326).iloc[0].coords[0]
    assert -106.7 < lon < -93.5 and 25.8 < lat < 36.6
