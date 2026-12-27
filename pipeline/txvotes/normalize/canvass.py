"""The state's signed canvass: a PDF with statewide totals by race, then votes by county."""

import re
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

from pypdf import PdfReader

from txvotes.errors import StageError
from txvotes.fetch import NOT_NEEDED_BY_COUNTY, CanvassFile
from txvotes.lookups import Office, map_party, parse_office
from txvotes.models import PartyCode
from txvotes.normalize.sos import SosRace, state_race
from txvotes.normalize.tlc import UnmappedParty

_TOTALS = "Official Canvass Report"
_COUNTIES = "County by County Canvass Report"
_ALL = "TOTAL VOTES"

_DAY = re.compile(r"^\s+([A-Z][a-z]+ \d\d, \d{4})\s*$")
_PRINTED = re.compile(r"^\d[\d/-]+ .*Page \d+ of \d+")
_OFFICE = re.compile(r"^(\S.*?)\s{2,}[\d,]+\s+[\d.]+ %$")  # registered voters, turnout
_CANDIDATE = re.compile(r"^(\S.*?)\s{2,}([A-Z]+)\s+([\d,]+)\s+[\d.]+ %$")
_TOTAL = re.compile(r"^\s+Total(?: Votes)?\s+([\d,]+)$")
_COUNTY = re.compile(r"^\s*([A-Z][A-Z .'-]*?)\s{2,}([\d,]+(?:\s+[\d,]+)*)$")

_NUMERAL = re.compile(r"\b(Ii|Iii|Iv)\b")
_MC = re.compile(r"\bMc([a-zà-ÿ])")
_SPELLINGS = {"Dibianca": "DiBianca"}
_CUT_OFF = {"COLLINGSWOR": "COLLINGSWORTH", "THROCKMORT": "THROCKMORTON"}


@dataclass
class _Race:
    label: str
    candidates: list[tuple[str, str, int]] = field(default_factory=list)  # name, party, votes
    total: int | None = None


def read_canvass(pdf: Path, canvass: CanvassFile, unmapped: list[UnmappedParty]) -> list[SosRace]:
    files = [pdf.with_name(file) for file in canvass.files] if canvass.statewide else [pdf]
    pages = (
        page.extract_text(extraction_mode="layout")
        for file in files
        for page in PdfReader(file).pages
    )
    return parse_canvass(pages, canvass, unmapped)


def parse_canvass(
    pages: Iterable[str], canvass: CanvassFile, unmapped: list[UnmappedParty]
) -> list[SosRace]:
    """Read every race the site shows by county, and prove the two reports agree on each."""
    source = canvass.source_id
    names: list[str] = []
    tables: list[str] = []
    for page in pages:
        lines = [line.rstrip() for line in page.split("\n") if line.strip()]
        report = next((r for r in (_COUNTIES, _TOTALS) if any(r in line for line in lines)), None)
        if report:
            body = _body(lines, canvass)
            (names if report == _TOTALS else tables).extend(body)

    counties = _in_scope(_by_county(tables), source)
    if canvass.candidates:
        return [
            _named_race(contest, candidates, counties, canvass)
            for contest, candidates in canvass.candidates.items()
        ]
    races = _in_scope(((r.label, r) for r in _statewide(names, canvass)), source)
    if unknown := set(canvass.skip) - races.keys():
        raise StageError(4, f"{source}: no race to skip for {', '.join(sorted(unknown))}")
    found = []
    for contest, (office, race) in races.items():
        if contest in canvass.skip:
            continue
        where = f"{contest} in {canvass.date[:4]}"
        if contest not in counties:
            raise StageError(4, f"{source}: no votes by county for {where}")
        rows = counties[contest][1]
        order = _columns(race, rows, f"{source}: {where}")
        candidates: list[tuple[str, str]] = []
        for name, label, _ in race.candidates:
            party = map_party(
                label, election_id=canvass.election_id, office=office.code, candidate=name
            )
            if party is None:
                year = int(canvass.date[:4])
                unmapped.append(UnmappedParty(label, source, year, contest, name))
            candidates.append((name, party or "OTH"))
        votes = {county: [row[i] for i in order] for county, row in rows.items() if county != _ALL}
        stated = [count for _, _, count in race.candidates]
        found.append(state_race(source, canvass, office, candidates, votes, stated))
    if extra := counties.keys() - races.keys():
        raise StageError(4, f"{source}: no statewide total for {', '.join(sorted(extra))}")
    return found


def _named_race(
    contest: str,
    candidates: list[tuple[str, PartyCode]],
    counties: dict[str, tuple[Office, dict[str, list[int]]]],
    canvass: CanvassFile,
) -> SosRace:
    """A race from the county report alone, whose own total row is the check."""
    source = canvass.source_id
    where = f"{source}: {contest} in {canvass.date[:4]}"
    if contest not in counties:
        raise StageError(4, f"{where} is not in the report")
    office, rows = counties[contest]
    for county, row in rows.items():
        if len(row) != len(candidates) + 1 or sum(row[:-1]) != row[-1]:
            raise StageError(4, f"{where}: {county} does not add up: {row}")
    if _ALL not in rows:
        raise StageError(4, f"{where} has no total")
    votes = {county: row[:-1] for county, row in rows.items() if county != _ALL}
    named = [(name, str(party)) for name, party in candidates]
    return state_race(source, canvass, office, named, votes, rows[_ALL][:-1])


def display_name(printed: str) -> str:
    """A candidate's name as it is usually written; the canvass prints capitals."""
    name = " ".join(printed.removesuffix("(I)").split()).title()
    name = _NUMERAL.sub(lambda m: m[0].upper(), name)
    name = _MC.sub(lambda m: "Mc" + m[1].upper(), name)
    return " ".join(_SPELLINGS.get(word, word) for word in name.split())


def _body(lines: list[str], canvass: CanvassFile) -> list[str]:
    expected = date.fromisoformat(canvass.date).strftime("%B %d, %Y")
    for i, line in enumerate(lines):
        if day := _DAY.match(line):
            if day[1] != expected:
                raise StageError(4, f"{canvass.source_id}: a page is dated {day[1]}")
            return [line for line in lines[i + 1 :] if not _PRINTED.match(line)]
    raise StageError(4, f"{canvass.source_id}: a page has no date")


def _statewide(lines: list[str], canvass: CanvassFile) -> list[_Race]:
    races: list[_Race] = []
    for line in lines:
        if line.startswith("OFFICE NAME"):
            continue
        if match := _CANDIDATE.match(line):
            races[-1].candidates.append((match[1], match[2], _number(match[3])))
        elif match := _OFFICE.match(line):
            races.append(_Race(match[1]))
        elif match := _TOTAL.match(line):
            races[-1].total = _number(match[1])
        elif not line[0].isspace():  # the rest of a long name
            race = races[-1]
            if race.candidates:
                name, party, votes = race.candidates[-1]
                race.candidates[-1] = (_join(name, line), party, votes)
            else:
                race.label = _join(race.label, line)
    printed = {" ".join(name.split()) for race in races for name, _, _ in race.candidates}
    if unused := canvass.names.keys() - printed:
        listed = ", ".join(sorted(unused))
        raise StageError(4, f"{canvass.source_id}: no candidate is printed as {listed}")
    for race in races:
        race.candidates = [
            (canvass.names.get(" ".join(name.split())) or display_name(name), party, n)
            for name, party, n in race.candidates
        ]
    return races


def _by_county(lines: list[str]) -> list[tuple[str, dict[str, list[int]]]]:
    tables: list[tuple[str, dict[str, list[int]]]] = []
    title = False
    for line in lines:
        match = _COUNTY.match(line)
        if not match and not line[0].isspace():
            if title:
                label, rows = tables.pop()
                tables.append((_join(label, line), rows))
            else:
                tables.append((line, {}))
            title = True
            continue
        title = False
        if match:
            label, rows = tables[-1]
            county = _CUT_OFF.get(match[1], match[1])
            if county in rows:
                raise StageError(4, f"{label}: {county} is listed twice")
            rows[county] = [_number(n) for n in match[2].split()]
    return tables


def _in_scope[T](races: Iterable[tuple[str, T]], source: str) -> dict[str, tuple[Office, T]]:
    found: dict[str, tuple[Office, T]] = {}
    for label, race in races:
        office = parse_office(label)
        if office is None or office.code in NOT_NEEDED_BY_COUNTY:
            continue
        if office.contest_id in found:
            raise StageError(4, f"{source}: {office.contest_id} is listed twice")
        found[office.contest_id] = (office, race)
    return found


def _columns(race: _Race, rows: dict[str, list[int]], where: str) -> list[int]:
    """The county table's column for each candidate, matched on their statewide total."""
    stated = [votes for _, _, votes in race.candidates]
    if sum(stated) != race.total:
        raise StageError(4, f"{where}: candidates sum to {sum(stated)}, not {race.total}")
    if len(set(stated)) != len(stated):
        raise StageError(4, f"{where}: two candidates have the same total")
    for county, row in rows.items():
        if len(row) != len(stated) + 1 or sum(row[:-1]) != row[-1]:
            raise StageError(4, f"{where}: {county} does not add up: {row}")
    last = rows.get(_ALL) or next(iter(rows.values()), [])  # a district inside one county
    if sorted(last[:-1]) != sorted(stated):
        raise StageError(4, f"{where}: the county report's totals are {last}, not {stated}")
    return [last.index(votes) for votes in stated]


def _join(start: str, rest: str) -> str:
    return start + rest if start.endswith("-") and not start.endswith(" -") else f"{start} {rest}"


def _number(text: str) -> int:
    return int(text.replace(",", ""))
