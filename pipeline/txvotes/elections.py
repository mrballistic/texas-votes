from dataclasses import dataclass
from datetime import date, timedelta
from functools import cache
from typing import Literal, cast

from txvotes.lookups import load_yaml
from txvotes.models import ElectionType


@dataclass(frozen=True)
class Election:
    date: str
    type: ElectionType
    primary_party: Literal["DEM", "REP"] | None = None

    @property
    def id(self) -> str:
        suffix = f"-{self.primary_party.lower()}" if self.primary_party else ""
        return f"{self.date}_{self.type}{suffix}"


def general_election_day(year: int) -> str:
    """The Tuesday after the first Monday in November."""
    first = date(year, 11, 1)
    monday = first + timedelta(days=(7 - first.weekday()) % 7)
    return (monday + timedelta(days=1)).isoformat()


@cache
def _set_dates() -> dict[str, dict[int, date]]:
    return cast("dict[str, dict[int, date]]", load_yaml("election_dates.yaml"))


def set_day(kind: Literal["primary", "runoff", "special-runoff"], year: int) -> str | None:
    day = _set_dates()[kind].get(year)
    return day.isoformat() if day else None
