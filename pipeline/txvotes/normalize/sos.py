"""Secretary of State returns: one HTML table per race with a row per county."""

import re
from dataclasses import dataclass

import pandas as pd
from lxml import html as lxml_html

from txvotes.elections import Election
from txvotes.errors import StageError
from txvotes.fetch import ElectionDay, SosElection
from txvotes.lookups import Office, county_fips, map_party, parse_office
from txvotes.models import RESULT_COLUMNS
from txvotes.normalize.tlc import UnmappedParty

_TOTAL_COLUMNS = 3  # Votes, Voters, TurnOut
_TITLE = re.compile(r"<H3[^>]*>\s*([\d/]+)\s*</H3>\s*([^<]+)", re.IGNORECASE)


@dataclass(frozen=True)
class SosRace:
    rows: pd.DataFrame
    statewide: dict[tuple[str, str], int]  # by candidate name and party


def read_sos_race(html: str, election: SosElection, unmapped: list[UnmappedParty]) -> SosRace:
    title = _TITLE.search(html)
    year = election.date[:4]
    if not title:
        raise StageError(4, f"S7: a page for {election.election_id} has no title")
    month, day, page_year = title[1].split("/")
    if f"{page_year}-{int(month):02d}-{int(day):02d}" != (election.page_date or election.date):
        raise StageError(4, f"S7: page dated {title[1]} was expected to be {election.date}")
    label = title[2].strip().removesuffix("-").strip()
    office = parse_office(label)
    if office is None:
        raise StageError(4, f"S7: unexpected office {label} in {year}")

    table = [
        [" ".join(str(cell.text_content()).split()) for cell in row.xpath("./th|./td")]
        for row in lxml_html.fromstring(html).xpath("//table[1]//tr")
    ]
    first, second, parties = (row[1:-_TOTAL_COLUMNS] for row in table[:3])
    names = [
        a.rstrip("/").strip() if office.code == "president" else f"{a} {b}".strip()
        for a, b in zip(first, second, strict=True)
    ]
    where = f"{office.contest_id} in {year}"
    if len(parties) != len(names):
        raise StageError(4, f"S7: cannot read the candidates for {where}: {names}")

    codes: list[str] = []
    for name, party in zip(names, parties, strict=True):
        code = map_party(
            party, election_id=election.election_id, office=office.code, candidate=name
        )
        if code is None:
            unmapped.append(UnmappedParty(party, "S7", int(year), office.contest_id, name))
        codes.append(code or "OTH")

    candidates = list(zip(names, codes, strict=True))
    if len(set(candidates)) != len(candidates):
        raise StageError(4, f"S7: a candidate is listed twice for {where}: {candidates}")

    counties = {row[0]: _numbers(row[1:-_TOTAL_COLUMNS]) for row in table[3:]}
    if "ALL COUNTIES" in counties:
        totals = counties.pop("ALL COUNTIES")
    elif len(counties) == 1:  # a district inside one county
        totals = next(iter(counties.values()))
    else:
        raise StageError(4, f"S7: no state total for {where}")
    return state_race("S7", election, office, candidates, counties, totals)


def state_race(
    source: str,
    election: ElectionDay,
    office: Office,
    candidates: list[tuple[str, str]],
    counties: dict[str, list[int]],
    totals: list[int],
) -> SosRace:
    """Votes by county name, in the order of `candidates`, once they add up to `totals`."""
    where = f"{office.contest_id} in {election.date[:4]}"
    fips = {county: county_fips(county) for county in counties}
    if unknown := [county for county, code in fips.items() if code is None]:
        raise StageError(4, f"{source}: unknown counties {', '.join(unknown)} for {where}")
    for i, ((name, _), stated) in enumerate(zip(candidates, totals, strict=True)):
        total = sum(votes[i] for votes in counties.values())
        if total != stated:
            raise StageError(
                4, f"{source}: {name}, {where}: state total {stated}, county sum {total}"
            )

    meta = Election(election.date, election.type)
    rows = [
        {
            "election_id": meta.id,
            "election_date": meta.date,
            "election_type": meta.type,
            "primary_party": None,
            "contest_id": office.contest_id,
            "office": office.code,
            "district": office.district,
            "geography": "county",
            "county_id": fips[county],
            "unit_id": fips[county],
            "vintage": None,
            "candidate": name,
            "party": code,
            "votes": count,
            "source_id": source,
        }
        for county, votes in counties.items()
        if sum(votes)
        for (name, code), count in zip(candidates, votes, strict=True)
    ]
    frame = pd.DataFrame(rows, columns=RESULT_COLUMNS).astype({"district": "Int64"})
    return SosRace(frame, dict(zip(candidates, totals, strict=True)))


def _numbers(cells: list[str]) -> list[int]:
    return [int(cell.replace(",", "") or 0) for cell in cells]
