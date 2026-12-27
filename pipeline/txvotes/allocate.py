"""Estimate district vote totals by dividing each unit's votes by land area."""

from concurrent.futures import ProcessPoolExecutor

import geopandas as gpd
import pandas as pd

from txvotes.geo.layers import AREA_CRS, VINTAGES, representable_plans
from txvotes.lookups import offices
from txvotes.paths import Paths
from txvotes.plans import Plan, load_plans

SNAP = 0.01
COUNTIES = "counties"

_VOTE_KEYS = ["election_id", "contest_id"]


def area_weights(units: gpd.GeoDataFrame, plan: gpd.GeoDataFrame) -> pd.DataFrame:
    """Share of each unit's area in each district, ignoring area outside every district."""
    shapes, districts = units[["unit_id", "geometry"]], plan[["district", "geometry"]]
    # Most units sit wholly inside one district, which needs no intersection.
    inside = shapes.sjoin(districts, predicate="within").drop_duplicates("unit_id")
    whole = pd.DataFrame(inside[["unit_id", "district"]]).assign(weight=1.0)

    pairs = shapes[~shapes["unit_id"].isin(whole["unit_id"])].sjoin(districts)
    left = pairs.geometry.reset_index(drop=True)
    right = plan.geometry.loc[pairs["index_right"]].reset_index(drop=True)
    shares = pd.DataFrame(
        {
            "unit_id": pairs["unit_id"].to_numpy(),
            "district": pairs["district"].to_numpy(),
            "area": left.intersection(right).area.to_numpy(),
        }
    )
    shares = shares.groupby(["unit_id", "district"], as_index=False).sum()
    shares = _as_shares(shares, "area")
    shares = _as_shares(shares[shares["weight"] > SNAP], "weight")

    shares = pd.concat([whole, shares[["unit_id", "district", "weight"]]], ignore_index=True)
    outside = shapes[~shapes["unit_id"].isin(shares["unit_id"])]
    if not outside.empty:
        near = outside.sjoin_nearest(districts)
        near = near.drop_duplicates("unit_id")[["unit_id", "district"]].assign(weight=1.0)
        shares = pd.concat([shares, pd.DataFrame(near)], ignore_index=True)
    return shares[["unit_id", "district", "weight"]]


def _as_shares(rows: pd.DataFrame, column: str) -> pd.DataFrame:
    rows = rows[rows[column] > 0]
    total = rows.groupby("unit_id")[column].transform("sum")
    return rows.assign(weight=rows[column] / total)


def split_units(weights: pd.DataFrame) -> list[str]:
    counts = weights.groupby("unit_id")["district"].nunique()
    return sorted(counts[counts > 1].index.astype(str))


def allocate_votes(votes: pd.DataFrame, weights: pd.DataFrame) -> pd.DataFrame:
    """District totals per contest and candidate."""
    if missing := set(votes["unit_id"]) - set(weights["unit_id"]):
        raise ValueError(f"units without district weights: {sorted(missing)[:5]}")
    joined = votes.merge(weights, on="unit_id")
    joined["votes"] = joined["votes"] * joined["weight"]
    keys = [*_VOTE_KEYS, "district", "candidate", "party"]
    return joined.groupby(keys)["votes"].sum().reset_index()


def index_votes(results: pd.DataFrame, by: tuple[str, ...] = ("party",)) -> pd.DataFrame:
    """Totals per unit, by party or as `by` says, for general contests in charts and metrics."""
    index_offices = [code for code, info in offices().items() if info.index]
    rows = results[(results["election_type"] == "general") & results["office"].isin(index_offices)]
    keys = [*_VOTE_KEYS, "geography", "vintage", "unit_id", *by]
    return rows.groupby(keys, dropna=False)["votes"].sum().reset_index()


def votes_by_layer(votes: pd.DataFrame) -> dict[str, pd.DataFrame]:
    """The votes to divide on each map layer: county votes only for elections with no precincts."""
    precinct = votes["geography"] == "precinct"
    has_precincts = votes["election_id"].isin(votes.loc[precinct, "election_id"])
    return {
        COUNTIES: votes[~has_precincts],
        **{v: votes[precinct & (votes["vintage"] == v)] for v in VINTAGES},
    }


def allocate_all(paths: Paths) -> None:
    """Write district votes, and which plan and election pairs can be computed."""
    results = pd.read_parquet(paths.build / "results.parquet")
    # Candidates stay apart: two independents are rivals, not one party.
    votes = index_votes(results, ("candidate", "party"))
    by_layer = votes_by_layer(votes)
    elections = sorted(votes["election_id"].unique())
    plans = load_plans()
    drawn = representable_plans(plans)
    with ProcessPoolExecutor(max_workers=4) as pool:
        jobs = [
            (plan, layer, pool.submit(_layer_weights, paths, layer, plan))
            for plan in drawn
            for layer in by_layer
        ]
        weights = {(plan.id, layer): job.result() for plan, layer, job in jobs}

    totals: list[pd.DataFrame] = []
    status: list[dict[str, object]] = []
    for plan in plans:
        if plan not in drawn:
            status += [_status(plan, election, "no_geometry") for election in elections]
            continue
        for layer, rows in by_layer.items():
            split = split_units(weights[plan.id, layer]) if layer == COUNTIES else []
            reason = "split_counties" if split else None
            status += [_status(plan, e, reason, split) for e in sorted(set(rows["election_id"]))]
            if not split and not rows.empty:
                totals.append(allocate_votes(rows, weights[plan.id, layer]).assign(plan_id=plan.id))
    pd.concat(totals, ignore_index=True).to_parquet(
        paths.build / "district_votes.parquet", index=False
    )
    pd.DataFrame(status).to_parquet(paths.build / "computable.parquet", index=False)


def _status(
    plan: Plan, election: str, reason: str | None, split: list[str] | None = None
) -> dict[str, object]:
    return {
        "plan_id": plan.id,
        "election_id": election,
        "computable": reason is None,
        "reason": reason,
        "split_counties": split or [],
    }


def _layer_weights(paths: Paths, layer: str, plan: Plan) -> pd.DataFrame:
    folder = paths.build / "geo"
    units = gpd.read_parquet(folder / f"{layer}.parquet")
    if layer == COUNTIES:
        units = units.rename(columns={"county_id": "unit_id"})
    districts = gpd.read_parquet(folder / f"plan_{plan.id}.parquet")
    return area_weights(units.to_crs(AREA_CRS), districts)
