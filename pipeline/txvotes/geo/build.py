from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import geopandas as gpd
import pandas as pd
from shapely.geometry.base import BaseGeometry

from txvotes.geo.coast import load_land, sea_within, trim
from txvotes.geo.layers import (
    BASE_VINTAGE,
    VINTAGES,
    load_places,
    load_plan,
    load_vtds,
    merge_counties,
    representable_plans,
)
from txvotes.geo.lineage import build_lineage
from txvotes.geo.outlines import outlines
from txvotes.geo.tiles import write_tiles
from txvotes.jsonfile import write_json
from txvotes.lookups import load_yaml
from txvotes.paths import Paths
from txvotes.plans import Plan, load_plans

COUNTY_ZOOMS = (4, 10)
VTD_ZOOMS = (5, 13)
PLAN_ZOOMS = (4, 12)
# Meters. Precinct outlines are only drawn when zoomed in.
COUNTY_TOLERANCE, PLAN_TOLERANCE, VTD_TOLERANCE = 250, 100, 15


def geo_all(paths: Paths) -> None:
    """Write map tiles, shapes for the later stages, the precinct lineage and city labels."""
    folder = paths.build / "geo"
    folder.mkdir(parents=True, exist_ok=True)
    plans = representable_plans(load_plans())
    land = load_land(paths)
    with ProcessPoolExecutor(max_workers=4) as pool:
        jobs = [pool.submit(_build_vtds, paths, vintage, land) for vintage in VINTAGES]
        jobs += [pool.submit(_build_plan, paths, plan, land) for plan in plans]
        for job in jobs:
            job.result()

    shapes = {v: gpd.read_parquet(folder / f"{v}.parquet") for v in VINTAGES}
    base = shapes.pop(BASE_VINTAGE)
    build_lineage(base, shapes).to_parquet(paths.build / "lineage.parquet", index=False)
    places = load_places(paths, load_yaml("places.yaml"))
    write_json(paths.publish / "geo" / "places.json", places)


def _build_vtds(paths: Paths, vintage: str, land: BaseGeometry) -> None:
    vtds = load_vtds(paths, vintage)
    sea = sea_within(vtds, land)
    results = pd.read_parquet(paths.build / "results.parquet", columns=["unit_id"])
    shown = trim(vtds, sea, voted=set(results["unit_id"]))
    _save(paths, vtds, shown, vintage, VTD_ZOOMS)
    for county, rows in shown.groupby("county_id"):
        data = {"units": outlines(rows, "unit_id", VTD_TOLERANCE)}
        write_json(paths.publish / "geo" / "outlines" / vintage / f"{county}.json", data)
    if vintage == BASE_VINTAGE:
        counties = merge_counties(vtds)
        shown = trim(counties, sea, voted=set(counties["county_id"]))
        _save(paths, counties, shown, "counties", COUNTY_ZOOMS)
        data = {"units": outlines(shown, "county_id", COUNTY_TOLERANCE)}
        write_json(paths.publish / "geo" / "outlines" / "counties.json", data)


def _build_plan(paths: Paths, plan: Plan, land: BaseGeometry) -> None:
    districts = load_plan(paths, plan)
    shown = trim(districts, sea_within(districts, land), voted={plan.id})
    _save(paths, districts, shown, f"plan_{plan.id}", PLAN_ZOOMS)
    named = shown.assign(
        unit_id=shown["district"].astype(str),
        name="District " + shown["district"].astype(str).str.zfill(3),
    )
    rows = outlines(named, "unit_id", PLAN_TOLERANCE)
    for row in rows:
        row["name"] = f"District {row['id']}"
    write_json(paths.publish / "geo" / "outlines" / f"plan_{plan.id}.json", {"units": rows})


def _save(
    paths: Paths,
    full: gpd.GeoDataFrame,
    shown: gpd.GeoDataFrame,
    name: str,
    zooms: tuple[int, int],
) -> None:
    """Later stages measure the full shapes; the map draws the ones trimmed to the shore."""
    full.to_parquet(paths.build / "geo" / f"{name}.parquet", index=False)
    target: Path = paths.publish / "geo" / f"{name}.pmtiles"
    write_tiles(shown, target, *zooms)
