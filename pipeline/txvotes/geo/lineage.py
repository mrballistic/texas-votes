import geopandas as gpd
import pandas as pd


def build_lineage(base: gpd.GeoDataFrame, earlier: dict[str, gpd.GeoDataFrame]) -> pd.DataFrame:
    """For each base precinct, the earlier precinct that contains its center point."""
    points = gpd.GeoDataFrame(
        {"base_unit_id": base["unit_id"]}, geometry=base.representative_point(), crs=base.crs
    )
    frames = []
    for vintage, units in earlier.items():
        joined = points.sjoin(units[["unit_id", "geometry"]], how="left", predicate="within")
        joined = joined.drop_duplicates("base_unit_id")
        unit_id = joined["unit_id"].astype(object).where(joined["unit_id"].notna(), None)
        frames.append(
            pd.DataFrame(
                {"base_unit_id": joined["base_unit_id"], "vintage": vintage, "unit_id": unit_id}
            )
        )
    return pd.concat(frames, ignore_index=True)
