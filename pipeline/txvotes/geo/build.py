from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import geopandas as gpd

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
from txvotes.geo.tiles import write_tiles
from txvotes.jsonfile import write_json
from txvotes.lookups import load_yaml
from txvotes.paths import Paths
from txvotes.plans import Plan, load_plans

COUNTY_ZOOMS = (4, 10)
VTD_ZOOMS = (5, 13)
PLAN_ZOOMS = (4, 12)


def geo_all(paths: Paths) -> None:
    """Write map tiles, shapes for the later stages, the precinct lineage and city labels."""
    folder = paths.build / "geo"
    folder.mkdir(parents=True, exist_ok=True)
    plans = representable_plans(load_plans())
    with ProcessPoolExecutor(max_workers=4) as pool:
        jobs = [pool.submit(_build_vtds, paths, vintage) for vintage in VINTAGES]
        jobs += [pool.submit(_build_plan, paths, plan) for plan in plans]
        for job in jobs:
            job.result()

    shapes = {v: gpd.read_parquet(folder / f"{v}.parquet") for v in VINTAGES}
    base = shapes.pop(BASE_VINTAGE)
    build_lineage(base, shapes).to_parquet(paths.build / "lineage.parquet", index=False)
    places = load_places(paths, load_yaml("places.yaml"))
    write_json(paths.publish / "geo" / "places.json", places)


def _build_vtds(paths: Paths, vintage: str) -> None:
    vtds = load_vtds(paths, vintage)
    _save(paths, vtds, vintage, VTD_ZOOMS)
    if vintage == BASE_VINTAGE:
        _save(paths, merge_counties(vtds), "counties", COUNTY_ZOOMS)


def _build_plan(paths: Paths, plan: Plan) -> None:
    _save(paths, load_plan(paths, plan), f"plan_{plan.id}", PLAN_ZOOMS)


def _save(paths: Paths, gdf: gpd.GeoDataFrame, name: str, zooms: tuple[int, int]) -> None:
    gdf.to_parquet(paths.build / "geo" / f"{name}.parquet", index=False)
    target: Path = paths.publish / "geo" / f"{name}.pmtiles"
    write_tiles(gdf, target, *zooms)
