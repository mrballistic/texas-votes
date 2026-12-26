import re
from dataclasses import dataclass
from functools import cache
from typing import Any, cast, get_args

import yaml

from txvotes.models import PartyCode
from txvotes.paths import PIPELINE_DIR

_UNEXPIRED = re.compile(r"\s*-?\s*\(?unexpired term\)?\s*$", re.IGNORECASE)
_SEAT_NAMES = {"pres": "presiding"}


# A full term and an unexpired one can be on the same ballot, with no seat number.
_TWO_RACES = {"railroad-commissioner", "us-house"}


@dataclass(frozen=True)
class Office:
    code: str
    district: int | None = None
    seat: str | None = None

    @property
    def contest_id(self) -> str:
        parts = [self.code, self.district, self.seat]
        return "-".join(str(p) for p in parts if p is not None)


@dataclass(frozen=True)
class OfficeInfo:
    code: str
    name: str
    group: str
    index: bool
    patterns: tuple[re.Pattern[str], ...]


def load_yaml(name: str) -> Any:
    return yaml.safe_load((PIPELINE_DIR / name).read_text(encoding="utf-8"))


@cache
def offices() -> dict[str, OfficeInfo]:
    return {
        o["code"]: OfficeInfo(
            o["code"],
            o["name"],
            o["group"],
            o.get("index", False),
            tuple(re.compile(p, re.IGNORECASE) for p in o["patterns"]),
        )
        for o in load_yaml("offices.yaml")
    }


@cache
def parse_office(label: str) -> Office | None:
    """Map a source's office label to an office, or None when it is out of scope."""
    label = " ".join(label.split())
    text = _UNEXPIRED.sub("", label)
    for info in offices().values():
        for pattern in info.patterns:
            if match := pattern.fullmatch(text):
                groups = match.groupdict()
                district, seat = groups.get("district"), groups.get("seat")
                if seat is not None:
                    seat = _SEAT_NAMES.get(seat.lower(), seat.lower())
                elif info.code in _TWO_RACES and text != label:
                    seat = "unexpired"
                return Office(info.code, int(district) if district else None, seat)
    return None


@cache
def _parties() -> tuple[dict[str, PartyCode], dict[tuple[str, str, str], PartyCode]]:
    data = load_yaml("parties.yaml")
    overrides = {
        (o["election_id"], o["office"], o["candidate"]): o["party"] for o in data["overrides"]
    }
    valid = set(get_args(PartyCode))
    if bad := (set(data["labels"].values()) | set(overrides.values())) - valid:
        raise ValueError(f"parties.yaml uses unknown party codes: {sorted(bad)}")
    return data["labels"], cast("dict[tuple[str, str, str], PartyCode]", overrides)


def map_party(label: str, *, election_id: str, office: str, candidate: str) -> PartyCode | None:
    """Return the party code, or None when the label is not in parties.yaml."""
    labels, overrides = _parties()
    return overrides.get((election_id, office, candidate)) or labels.get(label.strip().upper())


def _county_key(name: str) -> str:
    return re.sub(r"[^a-z]", "", name.lower())


@cache
def all_counties() -> dict[str, str]:
    """County names by 5-digit FIPS code."""
    return cast("dict[str, str]", load_yaml("counties.yaml"))


@cache
def _counties_by_key() -> dict[str, str]:
    return {_county_key(name): fips for fips, name in all_counties().items()}


def county_fips(name: str) -> str | None:
    return _counties_by_key().get(_county_key(name))


def tlc_county_fips(number: int) -> str:
    fips = f"48{number:03d}"
    if fips not in all_counties():
        raise ValueError(f"{number} is not a Texas county code")
    return fips
