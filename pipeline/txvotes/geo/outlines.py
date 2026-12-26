"""Simplified outlines the web map uses for block edges, shadows, selection and zooming."""

from typing import Any

import geopandas as gpd
import shapely


def outlines(gdf: gpd.GeoDataFrame, key: str, tolerance: float) -> list[dict[str, Any]]:
    """One row per unit, by name. Neighbors keep the same shared edge."""
    shapes = gdf.geometry
    if shapely.coverage_is_valid(shapes.to_numpy()):
        shapes = gpd.GeoSeries(
            shapely.coverage_simplify(shapes.to_numpy(), tolerance), index=gdf.index, crs=gdf.crs
        )
    else:
        shapes = shapes.simplify(tolerance)
    centers = shapes.representative_point().to_crs(4326)
    shapes = shapes.to_crs(4326)
    rows = [
        {
            "id": unit,
            "name": name,
            "center": _round([center.x, center.y]),
            "bbox": _round(shape.bounds),
            "rings": [
                _round(shapely.get_coordinates(ring).ravel())
                for part in shapely.get_parts(shape)
                for ring in (part.exterior, *part.interiors)
            ],
        }
        for unit, name, center, shape in zip(gdf[key], gdf["name"], centers, shapes, strict=True)
    ]
    return sorted(rows, key=lambda row: (row["name"], row["id"]))


def _round(values: Any) -> list[float]:
    return [round(float(v), 5) for v in values]
