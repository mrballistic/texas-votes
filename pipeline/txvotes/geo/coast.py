"""Trim map shapes to the shoreline. Precinct and district shapes run miles into the Gulf."""

import geopandas as gpd
import shapely
from shapely.geometry.base import BaseGeometry

from txvotes.geo.layers import AREA_CRS, read_shapefile
from txvotes.paths import Paths

# Differences between two maps of the same border are thin or small; the sea is neither.
SLIVER_WIDTH = 800
MIN_SEA_AREA = 20e6
MIN_LEFT = 0.01


def load_land(paths: Paths) -> BaseGeometry:
    states = read_shapefile(paths.raw / "COAST" / "states.zip", where="STUSPS = 'TX'")
    land: BaseGeometry = states.to_crs(AREA_CRS).union_all()
    return land


def sea_within(units: gpd.GeoDataFrame, land: BaseGeometry) -> BaseGeometry:
    """The open water and large bays that `units` cover."""
    outside = units.union_all().difference(land)
    opened = outside.buffer(-SLIVER_WIDTH / 2).buffer(SLIVER_WIDTH / 2)
    return shapely.union_all([p for p in shapely.get_parts(opened) if p.area >= MIN_SEA_AREA])


def trim(units: gpd.GeoDataFrame, sea: BaseGeometry, voted: set[str]) -> gpd.GeoDataFrame:
    """Remove the sea. A unit that is all water goes too, unless someone voted in it."""
    wet = units.intersects(sea) if not sea.is_empty else None
    if wet is None or not wet.any():
        return units
    trimmed = units.copy()
    trimmed.loc[wet, "geometry"] = units.geometry[wet].difference(sea)
    gone = trimmed.area < units.area * MIN_LEFT
    keep = units.iloc[:, 0].isin(voted)
    trimmed.loc[gone & keep, "geometry"] = units.geometry[gone & keep]
    return trimmed[~gone | keep].reset_index(drop=True)
