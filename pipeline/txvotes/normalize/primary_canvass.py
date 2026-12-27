"""The state's canvass of a party primary or runoff: a PDF of votes by county for each race."""

import re
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

from pypdf import PdfReader

from txvotes.errors import StageError
from txvotes.fetch import NOT_NEEDED_BY_COUNTY, CanvassFile
from txvotes.lookups import parse_office
from txvotes.normalize.canvass import display_name
from txvotes.normalize.sos import SosRace, state_race

_ALL = "TOTAL VOTES"
_PARTY = {"DEM": "DEMOCRATIC", "REP": "REPUBLICAN"}
_TAG = re.compile(r"^\[[A-Z]\]( \(I\))?$")
_ROW = re.compile(r"^([A-Z][A-Z .'-]*?) ([\d,]+(?: [\d,]+)*)$")
_MORE = re.compile(r"^[\d,]+(?: [\d,]+)*$")


@dataclass
class _Race:
    label: str
    names: list[str] = field(default_factory=list)
    rows: list[tuple[str, list[int]]] = field(default_factory=list)
    # Columns that did not fit across the page. They are printed after the counties, in the same
    # order and without county names, on that page or later ones.
    more_names: list[str] = field(default_factory=list)
    more_rows: list[list[int]] = field(default_factory=list)


def read_primary_canvass(pdf: Path, canvass: CanvassFile) -> list[SosRace]:
    return parse_primary_canvass((page.extract_text() for page in PdfReader(pdf).pages), canvass)


def parse_primary_canvass(pages: Iterable[str], canvass: CanvassFile) -> list[SosRace]:
    """Read every race the site shows by county, checking each against its own totals."""
    source = canvass.source_id
    races: list[_Race] = []
    for page in pages:
        _read_page(page, canvass, races)

    found: dict[str, SosRace] = {}
    unused = set(canvass.names)
    for race in races:
        office = parse_office(race.label)
        if office is None or office.code in NOT_NEEDED_BY_COUNTY:
            continue
        where = f"{source}: {office.contest_id} in {canvass.election_id}"
        if office.contest_id in found:
            raise StageError(4, f"{where} is listed twice")
        names = race.names + race.more_names
        printed = race.rows
        if race.more_rows:
            if len(race.more_rows) != len(printed):
                raise StageError(4, f"{where}: rows do not line up")
            pairs = zip(printed, race.more_rows, strict=True)
            printed = [(county, row + rest) for (county, row), rest in pairs]
        rows = dict(printed)
        if len(rows) != len(printed):
            raise StageError(4, f"{where} has a county twice")
        for county, row in rows.items():
            if len(row) != len(names) + 1 or sum(row[:-1]) != row[-1]:
                raise StageError(4, f"{where}: {county} does not add up: {row}")
        totals = rows.pop(_ALL, None)
        if totals is None:
            raise StageError(4, f"{where} has no total")
        unused -= set(names)
        candidates = [
            (canvass.names.get(name) or display_name(name), str(canvass.primary_party))
            for name in names
        ]
        votes = {county: row[:-1] for county, row in rows.items()}
        found[office.contest_id] = state_race(
            source, canvass, office, candidates, votes, totals[:-1]
        )
    if unused:
        raise StageError(4, f"{source}: no candidate is printed as {', '.join(sorted(unused))}")
    return list(found.values())


def _read_page(page: str, canvass: CanvassFile, races: list[_Race]) -> None:
    lines = [line.strip() for line in page.split("\n") if line.strip()]
    _, _, election, day, *body = lines
    kind = "PRIMARY RUNOFF" if canvass.type == "runoff" else "PRIMARY"
    expected = (
        f"{canvass.date[:4]} {_PARTY[str(canvass.primary_party)]} {kind} ELECTION",
        date.fromisoformat(canvass.date).strftime("%B %d, %Y"),
    )
    if (election, day) != expected:
        raise StageError(4, f"{canvass.source_id}: found a page of {election}, {day}")

    if "County" in body:
        start = body.index("County")
        if start:
            races.append(_Race(" ".join(body[:start])))
        body = body[start + 1 :]
    if not races:
        raise StageError(4, f"{canvass.source_id}: the first page has no race")
    race = races[-1]
    names: list[str] = []
    words: list[str] = []
    for line in body:
        if _TAG.match(line) or (words and line == "Total"):  # a long name leaves no room for a tag
            names.append(" ".join(words).replace("- ", "-"))
        elif match := _ROW.match(line):
            race.names, names = _same(race.names, names, race, canvass), []
            race.rows.append((match[1], _numbers(match[2])))
        elif _MORE.match(line):
            race.more_names, names = _same(race.more_names, names, race, canvass), []
            race.more_rows.append(_numbers(line))
        else:
            words.append(line)
            continue
        words = []


def _same(known: list[str], names: list[str], race: _Race, canvass: CanvassFile) -> list[str]:
    """The names heading a table. Each page repeats them."""
    if known and names and names != known:
        raise StageError(4, f"{canvass.source_id}: {race.label} has other names on a later page")
    return known or names


def _numbers(text: str) -> list[int]:
    return [int(n.replace(",", "")) for n in text.split()]
