"""Generate a small synthetic dataset in the same formats as the real sources.

Three counties, two precinct vintages with 12 precincts per county, five general elections
and one primary. Votes are random with a fixed seed and mean nothing.
"""

import itertools
import random
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

import geopandas as gpd
from shapely.geometry import Polygon, box

from txvotes.lookups import load_yaml
from txvotes.paths import Paths
from txvotes.plans import load_plans

SEED = 1836
SIZE = 0.6  # degrees per county side
COUNTIES = {  # county code: name, west edge, south edge
    453: ("Travis", -98.1, 30.0),
    301: ("Loving", -103.9, 31.6),
    201: ("Harris", -95.7, 29.5),
}
LEAN = {453: 0.35, 301: 0.85, 201: 0.48}  # Republican share
GRIDS = {"2010g": (4, 3), "2024pg": (3, 4)}  # columns, rows
DISTRICT_COLUMNS = 3  # per county, so every plan has 9 districts

Candidate = tuple[str, str, str]  # full name, surname, party letter
GENERALS: dict[int, dict[str, list[Candidate]]] = {
    1992: {"President": [("Ann Alvarez", "Alvarez", "D"), ("Bill Boone", "Boone", "R")]},
    1996: {
        "President": [("Carl Cole", "Cole", "D"), ("Dora Dunn", "Dunn", "R")],
        "U.S. Sen": [("Eva Ellis", "Ellis", "D"), ("Fred O'Dell", "O'Dell", "R")],
    },
    2008: {"President": [("Gina Garza", "Garza", "D"), ("Hal Hill", "Hill", "R")]},
    2012: {
        "President": [("Ida Ibarra", "Ibarra", "D"), ("Jack Jones", "Jones", "R")],
        "U.S. Rep 10": [("Kay King", "King", "D"), ("Lou Lane", "Lane", "R")],
    },
    2020: {
        "President": [("Mia Moore", "Moore", "D"), ("Ned Nash", "Nash", "R")],
        "U.S. Sen": [("Olga Ortiz", "Ortiz", "D"), ("Pete Park", "Park", "R")],
    },
}
PRIMARY: list[Candidate] = [("", "Moore", "D"), ("", "Quinn", "D"), ("", "Reyes", "D")]
MINOR: Candidate = ("Zed Zane", "Zane", "L")
SOS_PAGES = {
    1992: (5, "11/3/1992"),
    1996: (56, "11/5/1996"),
    2008: (141, "11/4/2008"),
    2012: (164, "11/6/2012"),
}
SOS_OFFICES = {
    "President": "President/Vice-President",
    "U.S. Sen": "U. S. Senator",
    "U.S. Rep 10": "U. S. Representative District 10",
}
PARTIES = {"D": "DEM", "R": "REP", "L": "LIB"}

Votes = dict[tuple[int, str], list[int]]  # (county, VTD) to votes per candidate


def generate(raw: Path) -> None:
    rng = random.Random(SEED)
    _write_shapes(raw)
    _write_places(raw)
    returns: dict[str, dict[str, str]] = {"2010g": {}, "2024pg": {}}
    totals = []
    for year, contests in GENERALS.items():
        vintage = "2010g" if year < 2011 else "2024pg"
        lines: list[str] = []
        for number, (office, candidates) in enumerate(contests.items(), start=60):
            votes = _votes(rng, vintage, candidates)
            lines += _return_lines(office, candidates, votes)
            if year in SOS_PAGES:
                minor = {fips: rng.randint(1, 40) for fips in COUNTIES}
                _write_state_page(raw, year, number, office, candidates, votes, minor)
            else:
                totals.append(_official(office, candidates, votes))
        if year >= 1996:
            returns[vintage][f"{year}_General_Election_Returns.csv"] = "".join(lines)
    primary = _return_lines("President", PRIMARY, _votes(rng, "2024pg", PRIMARY))
    returns["2024pg"]["2020_Democratic_Primary_Election_Returns.csv"] = "".join(primary)

    header = "County,FIPS,VTD,cntyvtd,Office,Name,Party,Incumbent,Votes\n"
    for vintage, archive in (("2010g", "returns_2010g.zip"), ("2024pg", "returns_2024g.zip")):
        files = {name: (header + body).encode() for name, body in returns[vintage].items()}
        _write_zip(raw / "S1" / archive, files)
    (raw / "official_totals.yaml").write_text("\n".join(totals) + "\n", encoding="utf-8")


def _cells(vintage: str) -> dict[tuple[int, str], Polygon]:
    columns, rows = GRIDS[vintage]
    width, height = SIZE / columns, SIZE / rows
    return {
        (fips, f"{row * columns + column + 1:04d}"): box(
            west + column * width,
            south + row * height,
            west + (column + 1) * width,
            south + (row + 1) * height,
        )
        for fips, (_, west, south) in COUNTIES.items()
        for row in range(rows)
        for column in range(columns)
    }


def _votes(rng: random.Random, vintage: str, candidates: list[Candidate]) -> Votes:
    votes: Votes = {}
    two_party = [party for *_, party in candidates] == ["D", "R"]
    for fips, vtd in _cells(vintage):
        turnout = rng.randint(4, 12) if fips == 301 else rng.randint(400, 3000)
        shares = [rng.uniform(0.2, 1) for _ in candidates]
        if two_party:
            republican = min(0.97, max(0.03, rng.gauss(LEAN[fips], 0.12)))
            shares = [1 - republican, republican]
        votes[fips, vtd] = [round(turnout * share / sum(shares)) for share in shares]
    return votes


def _return_lines(office: str, candidates: list[Candidate], votes: Votes) -> list[str]:
    return [
        f"{COUNTIES[fips][0]},{fips},{vtd},{fips}{vtd},{office},{surname},{party},N,{counts[i]}\n"
        for i, (_, surname, party) in enumerate(candidates)
        for (fips, vtd), counts in votes.items()
    ]


def _write_state_page(
    raw: Path,
    year: int,
    number: int,
    office: str,
    candidates: list[Candidate],
    votes: Votes,
    minor: dict[int, int],
) -> None:
    """A county table with one minor candidate the precinct file leaves out."""
    election, day = SOS_PAGES[year]
    counties = {
        name: [sum(v[i] for (f, _), v in votes.items() if f == fips) for i in range(2)]
        + [minor[fips]]
        for fips, (name, *_) in COUNTIES.items()
    }
    state = [sum(column) for column in zip(*counties.values(), strict=True)]
    listed = [*candidates, MINOR]
    president = office == "President"
    first = [f"{full}/" if president else full.rsplit(" ", 1)[0] for full, *_ in listed]
    second = ["Running Mate" if president else full.rsplit(" ", 1)[1] for full, *_ in listed]
    parties = [PARTIES[party] for *_, party in listed]
    body = [
        _table_row("TD", [name.upper(), *(f"{n:,}" for n in [*counts, sum(counts)]), "N/A", "N/A"])
        for name, counts in {"ALL COUNTIES": state, **counties}.items()
    ]
    page = (
        f"<html><H2>{year} General Election</H2><H3>{day}</H3>{SOS_OFFICES[office]}<TABLE>"
        + _table_row("TH", ["...", *first, "...", "...", "..."])
        + _table_row("TH", ["...", *second, "Total", "Total", "..."])
        + _table_row("TH", ["County", *parties, "Votes", "Voters", "TurnOut"])
        + "".join(body)
        + "</TABLE></html>"
    )
    folder = raw / "S7"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"elchist{election}_race{number}.htm").write_text(page, encoding="latin-1")


def _table_row(tag: str, cells: list[str]) -> str:
    return "<TR>" + "".join(f"<{tag}>{cell}</{tag}>" for cell in cells) + "</TR>\n"


def _official(office: str, candidates: list[Candidate], votes: Votes) -> str:
    contest = {"President": "president", "U.S. Sen": "us-senate"}[office]
    lines = [
        "- election_id: 2020-11-03_general",
        f"  contest_id: {contest}",
        "  source: Synthetic fixture",
        "  candidates:",
    ]
    for i, (full, _, party) in enumerate(candidates):
        total = sum(counts[i] for counts in votes.values())
        lines.append(f"    - {{name: {full}, party: {PARTIES[party]}, votes: {total}}}")
    return "\n".join(lines)


def _write_shapes(raw: Path) -> None:
    for vintage in GRIDS:
        cells = _cells(vintage)
        columns = {"CNTY": [fips for fips, _ in cells], "VTD": [vtd for _, vtd in cells]}
        _write_shapefile(raw / "S2" / f"vtd{vintage}.zip", columns, list(cells.values()))
    for index, plan in enumerate(p for p in load_plans() if p.source):
        shapes = _districts(shift=(index % 5) * 0.03)
        numbers = list(range(1, len(shapes) + 1))
        if plan.source == "S10":
            _write_shapefile(raw / "S10" / f"{plan.id}.zip", {"District": numbers}, shapes)
        else:
            congress = str(plan.source).removeprefix("S9:")
            texas = {"STATENAME": ["Texas"] * len(shapes), "DISTRICT": numbers}
            _write_shapefile(raw / "S9" / f"districts{congress}.zip", texas, shapes)

    corners = [(west, south) for _, west, south in COUNTIES.values()]
    lows, highs = (
        [min(c) for c in zip(*corners, strict=True)],
        [max(c) + SIZE for c in zip(*corners, strict=True)],
    )
    _write_shapefile(raw / "COAST" / "states.zip", {"STUSPS": ["TX"]}, [box(*lows, *highs)])


def _districts(shift: float) -> list[Polygon]:
    """Vertical strips of each county; the shift makes neighboring plans differ."""
    strip = SIZE / DISTRICT_COLUMNS
    shapes = []
    for _, west, south in COUNTIES.values():
        edges = [west, west + strip + shift, west + 2 * strip + shift, west + SIZE]
        shapes += [box(a, south, b, south + SIZE) for a, b in itertools.pairwise(edges)]
    return shapes


def _write_shapefile(target: Path, columns: dict[str, list[Any]], shapes: list[Polygon]) -> None:
    with TemporaryDirectory() as folder:
        gdf = gpd.GeoDataFrame(columns, geometry=shapes, crs=4269)
        gdf.to_file(Path(folder) / f"{target.stem}.shp")
        files = {p.name: p.read_bytes() for p in sorted(Path(folder).iterdir())}
    _write_zip(target, files)


def _write_zip(target: Path, files: dict[str, bytes]) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, content in files.items():
            archive.writestr(name, content)


def _write_places(raw: Path) -> None:
    columns = "USPS GEOID ANSICODE NAME LSAD FUNCSTAT ALAND AWATER ALAND_SQMI AWATER_SQMI"
    lines = ["\t".join([*columns.split(), "INTPTLAT", "INTPTLONG"])]
    for i, name in enumerate(load_yaml("places.yaml")):
        lat, lon = 27 + i % 6 * 1.4, -103 + i % 7 * 1.2
        lines.append(f"TX\t{i}\t{i}\t{name} city\t25\tA\t1\t1\t1\t1\t{lat:.4f}\t{lon:.4f}")
    folder = raw / "GAZ"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "places.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    generate(Paths.fixtures().raw)
