from dataclasses import dataclass
from functools import cache
from typing import Literal

from txvotes.elections import general_election_day
from txvotes.lookups import load_yaml

Chamber = Literal["congress", "tx-senate", "tx-house"]


@dataclass(frozen=True)
class Plan:
    id: str
    chamber: Chamber
    first_year: int
    last_year: int
    source: str | None

    @property
    def years(self) -> range:
        return range(self.first_year, self.last_year + 1, 2)

    @property
    def elections(self) -> list[str]:
        return [f"{general_election_day(year)}_general" for year in self.years]


@cache
def load_plans() -> tuple[Plan, ...]:
    return tuple(Plan(**item) for item in load_yaml("plans.yaml"))
