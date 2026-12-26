"""Read source shapefiles into one shape: EPSG:3083 with the keys the results use."""

import logging
import zipfile
from collections.abc import Iterable
from pathlib import Path

import geopandas as gpd
import pandas as pd
import shapely
from shapely.geometry.base import BaseGeometry

from txvotes.errors import StageError
from txvotes.lookups import all_counties, tlc_county_fips
from txvotes.paths import Paths
from txvotes.plans import Plan

AREA_CRS = "EPSG:3083"
VINTAGES = ("vtd2010g", "vtd2024pg")
BASE_VINTAGE = "vtd2024pg"
MAX_AREA_LOSS = 0.001
# No Texas county boundary has changed since before the first election we publish.
COUNTY_START_DATE = "1992-01-01"

log = logging.getLogger(__name__)


def repair(gdf: gpd.GeoDataFrame, layer: str) -> gpd.GeoDataFrame:
    """Fix invalid polygons; fail when that changes the layer's area noticeably."""
    invalid = ~gdf.is_valid
    if not invalid.any():
        return gdf
    before = float(gdf.area.sum())
    fixed = gdf.copy()
    fixed.loc[invalid, "geometry"] = [
        _polygons_only(shapely.make_valid(shape)) for shape in gdf.geometry[invalid]
    ]
    after = float(fixed.area.sum())
    if after < before * (1 - MAX_AREA_LOSS):
        raise StageError(
            5, f"{layer}: repairing polygons lost {1 - after / before:.2%} of the area"
        )
    return fixed


def _polygons_only(shape: BaseGeometry) -> BaseGeometry:
    parts = shapely.get_parts(shape)
    return shapely.union_all([p for p in parts if p.geom_type in ("Polygon", "MultiPolygon")])


def read_shapefile(archive: Path, where: str | None = None) -> gpd.GeoDataFrame:
    """Read the one shapefile in a zip, which may sit in a folder inside it."""
    with zipfile.ZipFile(archive) as z:
        members = [name for name in z.namelist() if name.lower().endswith(".shp")]
    if len(members) != 1:
        raise StageError(5, f"{archive.name}: expected one shapefile, found {members}")
    return gpd.read_file(f"/vsizip/{archive.resolve()}/{members[0]}", where=where)


def load_vtds(paths: Paths, vintage: str) -> gpd.GeoDataFrame:
    raw = read_shapefile(paths.raw / "S2" / f"{vintage}.zip")[["CNTY", "VTD", "geometry"]]
    county = raw["CNTY"].map(lambda code: tlc_county_fips(int(code)))
    vtd = raw["VTD"].astype(str).str.strip()
    gdf = gpd.GeoDataFrame(
        {
            "unit_id": vintage + ":" + county + "-" + vtd,
            "county_id": county,
            "name": county.map(all_counties()) + " " + vtd,
        },
        geometry=raw.geometry,
        crs=raw.crs,
    )
    return repair(gdf.to_crs(AREA_CRS), vintage)


def load_counties(paths: Paths) -> gpd.GeoDataFrame:
    return merge_counties(load_vtds(paths, BASE_VINTAGE))


def merge_counties(vtds: gpd.GeoDataFrame) -> gpd.GeoDataFrame:
    """County shapes from their precincts, so both layers share every edge."""
    merged = vtds[["county_id", "geometry"]].dissolve("county_id").reset_index()
    return merged.assign(
        name=merged["county_id"].map(all_counties()),
        start_date=COUNTY_START_DATE,
        end_date="9999-12-31",
    )


def representable_plans(plans: Iterable[Plan]) -> list[Plan]:
    kept = []
    for plan in plans:
        if plan.source is None:
            log.info("plan %s: no geometry, skipped", plan.id)
        else:
            kept.append(plan)
    return kept


def load_plan(paths: Paths, plan: Plan) -> gpd.GeoDataFrame:
    if plan.source is None:
        raise ValueError(f"{plan.id} has no geometry")
    if plan.source == "S10":
        raw = read_shapefile(paths.raw / "S10" / f"{plan.id}.zip")
        district = raw["District"]
    else:
        congress = plan.source.removeprefix("S9:")
        file = paths.raw / "S9" / f"districts{congress}.zip"
        raw = read_shapefile(file, where="STATENAME = 'Texas'")
        district = raw["DISTRICT"]
    gdf = gpd.GeoDataFrame(
        {"plan_id": plan.id, "district": pd.to_numeric(district).astype(int)},
        geometry=raw.geometry,
        crs=raw.crs,
    )
    return repair(gdf.to_crs(AREA_CRS), plan.id).sort_values("district", ignore_index=True)


def load_places(paths: Paths, names: list[str]) -> list[dict[str, str | float]]:
    table = pd.read_csv(paths.raw / "GAZ" / "places.txt", sep="\t", dtype=str)
    table.columns = table.columns.str.strip()
    cities = table[table["NAME"].str.endswith(" city")]
    by_name = cities.assign(NAME=cities["NAME"].str.removesuffix(" city")).set_index("NAME")
    if missing := [name for name in names if name not in by_name.index]:
        raise StageError(5, f"Gazetteer has no city named {', '.join(missing)}")
    return [
        {
            "name": name,
            "lat": float(str(by_name.loc[name, "INTPTLAT"])),
            "lon": float(str(by_name.loc[name, "INTPTLONG"])),
        }
        for name in names
    ]
