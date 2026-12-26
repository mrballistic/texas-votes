"""Fairness and compactness measures for a district plan under one contest."""

import math
from collections.abc import Sequence
from dataclasses import dataclass
from statistics import fmean, median

import geopandas as gpd
import pandas as pd
import shapely
from pydantic import BaseModel
from shapely.geometry.base import BaseGeometry

from txvotes.jsonfile import write_json
from txvotes.lookups import offices
from txvotes.models import PartyCode
from txvotes.paths import Paths
from txvotes.plans import load_plans

MIN_DISTRICTS = 7


def efficiency_gap(p1: Sequence[int], p2: Sequence[int]) -> float | None:
    """Positive when the plan favors the first party."""
    total = sum(p1) + sum(p2)
    if len(p1) < MIN_DISTRICTS or total == 0:
        return None
    wasted1 = wasted2 = 0
    for a, b in zip(p1, p2, strict=True):
        needed = (a + b) // 2 + 1
        # In a tie nobody wins, and both parties waste the same number of votes.
        wasted1 += a - needed if a > b else a
        wasted2 += b - needed if b > a else b
    return (wasted2 - wasted1) / total


def mean_median(p1: Sequence[int], p2: Sequence[int]) -> float | None:
    """Median minus mean of the first party's share; positive when the plan favors it."""
    if len(p1) < MIN_DISTRICTS:
        return None
    shares = [a / (a + b) for a, b in zip(p1, p2, strict=True) if a + b]
    return median(shares) - fmean(shares) if shares else None


def polsby_popper(shape: BaseGeometry) -> float:
    return round(4 * math.pi * shape.area / shape.length**2, 3)


def reock(shape: BaseGeometry) -> float:
    radius = float(shapely.minimum_bounding_radius(shape))
    return round(shape.area / (math.pi * radius**2), 3)


@dataclass(frozen=True)
class DistrictShape:
    polsby_popper: float
    reock: float


class DistrictMetrics(BaseModel):
    district: int
    p1: int
    p2: int
    other: int
    winner: PartyCode | None
    polsby_popper: float
    reock: float


class PlanContestMetrics(BaseModel):
    plan_id: str
    election_id: str
    contest_id: str
    computable: bool
    reason: str | None = None
    split_counties: list[str] = []
    p1: PartyCode | None = None
    p2: PartyCode | None = None
    districts: list[DistrictMetrics] = []
    efficiency_gap: float | None = None
    mean_median: float | None = None
    p1_seat_share: float | None = None
    p1_vote_share: float | None = None
    mean_polsby_popper: float | None = None
    mean_reock: float | None = None


def plan_contest_metrics(
    plan_id: str,
    election_id: str,
    contest_id: str,
    votes: pd.DataFrame,
    shapes: dict[int, DistrictShape],
) -> PlanContestMetrics:
    """`votes` has one row per district and candidate. P1 and P2 are the two leading candidates."""
    ranked = votes.groupby(["candidate", "party"])["votes"].sum().sort_values(ascending=False)
    leaders = list(ranked[ranked > 0].index[:2])
    c1, p1 = leaders[0]
    c2, p2 = leaders[1] if len(leaders) > 1 else (None, None)
    party_of = dict(ranked.index)
    table = votes.pivot_table(index="district", columns="candidate", values="votes", aggfunc="sum")
    table = table.reindex(sorted(shapes)).fillna(0).round().astype(int)

    districts = []
    for district, row in table.iterrows():
        number, total = int(str(district)), int(row.sum())
        first, second = int(row[c1]), int(row[c2]) if c2 else 0
        districts.append(
            DistrictMetrics.model_validate(
                {
                    "district": number,
                    "p1": first,
                    "p2": second,
                    "other": total - first - second,
                    "winner": party_of[row.idxmax()] if total else None,
                    "polsby_popper": shapes[number].polsby_popper,
                    "reock": shapes[number].reock,
                }
            )
        )
    values: dict[str, float | None] = {}
    if p2:
        a, b = [d.p1 for d in districts], [d.p2 for d in districts]
        values = {
            "efficiency_gap": _rounded(efficiency_gap(a, b)),
            "mean_median": _rounded(mean_median(a, b)),
            "p1_seat_share": _rounded(sum(d.winner == p1 for d in districts) / len(districts)),
            "p1_vote_share": _rounded(sum(a) / (sum(a) + sum(b))),
        }
    return PlanContestMetrics.model_validate(
        {
            "plan_id": plan_id,
            "election_id": election_id,
            "contest_id": contest_id,
            "computable": True,
            "p1": p1,
            "p2": p2,
            "districts": districts,
            "mean_polsby_popper": round(fmean(s.polsby_popper for s in shapes.values()), 3),
            "mean_reock": round(fmean(s.reock for s in shapes.values()), 3),
            **values,
        }
    )


def _rounded(value: float | None) -> float | None:
    return None if value is None else round(value, 4)


def metrics_all(paths: Paths) -> None:
    """Write one file per plan and contest, and an index per plan."""
    votes = pd.read_parquet(paths.build / "district_votes.parquet")
    status = pd.read_parquet(paths.build / "computable.parquet")
    results = pd.read_parquet(
        paths.build / "results.parquet", columns=["election_id", "contest_id"]
    )
    contests = index_contests(results)
    by_pair = {key: rows for key, rows in votes.groupby(["plan_id", "election_id", "contest_id"])}

    for plan in load_plans():
        shapes = _plan_shapes(paths, plan.id) if plan.source else {}
        folder = paths.publish / "metrics" / plan.id
        index = []
        for row in status[status["plan_id"] == plan.id].to_dict("records"):
            election = str(row["election_id"])
            for contest in contests[election]:
                if row["computable"]:
                    found = plan_contest_metrics(
                        plan.id,
                        election,
                        contest,
                        by_pair[plan.id, election, contest],
                        shapes,
                    )
                else:
                    found = PlanContestMetrics(
                        plan_id=plan.id,
                        election_id=election,
                        contest_id=contest,
                        computable=False,
                        reason=str(row["reason"]),
                        split_counties=list(row["split_counties"]),
                    )
                write_json(folder / f"{election}__{contest}.json", found.model_dump())
                index.append(
                    found.model_dump(
                        include={
                            "election_id",
                            "contest_id",
                            "computable",
                            "efficiency_gap",
                            "mean_median",
                        }
                    )
                )
        write_json(folder / "index.json", {"plan_id": plan.id, "rows": index})


def index_contests(results: pd.DataFrame) -> dict[str, list[str]]:
    codes = [code for code, info in offices().items() if info.index]
    general = results[
        results["election_id"].str.endswith("_general") & results["contest_id"].isin(codes)
    ]
    return {
        str(election): sorted(rows["contest_id"].unique(), key=codes.index)
        for election, rows in general.groupby("election_id")
    }


def _plan_shapes(paths: Paths, plan_id: str) -> dict[int, DistrictShape]:
    gdf = gpd.read_parquet(paths.build / "geo" / f"plan_{plan_id}.parquet")
    return {
        int(district): DistrictShape(polsby_popper(shape), reock(shape))
        for district, shape in zip(gdf["district"], gdf.geometry, strict=True)
    }
