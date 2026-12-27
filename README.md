# Texas Votes Atlas

Texas election results from 1992 to 2026, by county and precinct, with every district plan
used along the way. Counties and precincts stand as blocks on a 3D map: color is who won and
by how much, and height is votes cast.

- **Explore** finds your county by name and plays any contest through 34 years of elections, down to the precinct.
- **Districts** runs a statewide race through one or two sets of district lines and scores them.
- **Sources and methods** lists where every number comes from and how it checks out.

It works with a mouse, a keyboard, or touch: drag to move, pinch to zoom, twist to turn, and
slide two fingers up or down to tilt. Back undoes your last choice.

Unofficial. For official results, see the Texas Secretary of State.

## Run it

You need [uv](https://docs.astral.sh/uv/), Node 26 and
[tippecanoe](https://github.com/felt/tippecanoe) 2.79 or newer.

```bash
make setup      # install Python and Node packages, and browsers for the tests
make fixtures   # build a small synthetic dataset, no downloads
make data       # download about 420 MB and build the real dataset in about 3 minutes
make dev        # serve the site with the real dataset
make build      # write the site to web/dist
make check      # lint, types, tests and browser tests; run `make fixtures` first
```

Five reports have to be saved by hand first, because the state’s results sites only let a person
download them. `make data` stops and names each missing file, where to get it and where to put it.

`make data` runs `fetch`, `normalize`, `geo`, `allocate`, `metrics`, `validate` and `publish`
in order. Each is also a command, for example `cd pipeline && uv run txvotes validate`.
`publish` refuses to run until `validate` has passed. A stage that fails stops the run with its
own exit code:

| Code | Meaning |
|---|---|
| 2 | A download failed or returned the wrong kind of file |
| 4 | A source has something the pipeline does not recognize |
| 5 | Map shapes could not be repaired or tiled |
| 6 | Totals do not match official results, or results do not match the map |
| 7 | A published file is over 1.5 MB |

## Release it

The app deploys when a version tag reaches GitHub. The tag must match `web/package.json` and sit on `main`:

```bash
cd web && npm version minor --no-git-tag-version   # then commit, merge to main and push
git tag v0.2.0 && git push origin v0.2.0
```

The workflow runs every check, builds, uploads over a key that can write to one folder, checks the
live site and publishes a GitHub release. Data is too large for that, so it goes up separately from
the machine that built it, with `make deploy-data` (settings in `deploy/.env`, see `deploy/.env.example`).

A new server needs `deploy/setup_server.sh` once, as root, and a certificate. GitHub needs a `production`
environment with the secrets `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_HOST` and `DEPLOY_USER`.

## Sources

| Source | Used for |
|---|---|
| Texas Legislative Council | Precinct returns from 1996, precinct shapes, district plans from 2012 |
| Texas Secretary of State | County returns from 1992 to 2010 and for 2026, nine US House races from 2022 and 2024, official totals to 2018 and for 2022 |
| UCLA congressional district shapefiles (Lewis, DeVine, Pitcher and Martis) | Congressional plans used from 1992 to 2010 |
| US Census Bureau | City names and locations, Gulf shoreline |
| Federal Election Commission | Official totals for 2020 and for President in 2024 |
| Clerk of the US House | Official totals for US Senate in 2024 |
| OpenElections | Copies of the state’s 2026 primary canvass |

## Know before you cite

- **Precinct results are restated.** The Legislative Council reports 1996 to 2010 elections on
  2010 precinct lines and 2012 to 2024 elections on 2024 lines. Older figures are estimates.
- **2026 is by county only.** It comes from the state’s canvass of the March primaries and
  May runoffs, and of the November election. The Legislative Council has not published 2026 precinct
  results.
- **Precinct files before 2008 leave out many minor-party votes**, up to 2.7%
  for President, Governor and US Senator and up to 6% in other contests. County results include them.
- **District totals are estimates.** A precinct split between districts is divided by land area.
- **Nine unopposed US House races are by county only**, because the precinct returns leave them out:
  districts 6, 11, 25 and 31 in 2022, and districts 1, 9, 11, 13 and 20 in 2024.
- **Two 2022 totals differ from the state’s canvass on purpose.** It gives the Republican for Supreme
  Court, Place 3, exactly 10,000 more votes in Harris County than the precincts add up to, and the
  Democrat for US House 14 exactly 5,000 fewer in Galveston County. Other races on the same ballots
  fit the precinct figures, so those are used here.
- **Two 2026 Democratic runoffs are off by about 20 votes**, for Lt. Governor and Attorney General. The
  state’s county report is three days older than its statewide one.
- Texas Senate and Texas House plans used before 2012 have no digital boundaries here.

`data/publish/reconciliation.json` lists every difference from the official totals.

## Last full build

Built 2026-12-26: 54 elections in 5,257 files, about 270 MB. Of 83 candidate totals
checked against official results, 75 are within 0.1%, and the median difference is
0.020%. The differences over 0.5% are all write-in candidates.

Built with Python 3.14, tippecanoe 2.79.0 and:

| Package | Version |
|---|---|
| geopandas | 1.2.1 |
| httpx | 0.29.0 |
| lxml | 6.2.1 |
| mypy | 2.5.0 |
| pandas | 3.1.2 |
| pmtiles | 3.8.2 |
| pyarrow | 27.0.0 |
| pydantic | 2.14.4 |
| pyogrio | 0.13.0 |
| pypdf | 7.4.2 |
| pytest | 9.2.0 |
| ruff | 0.17.8 |
| shapely | 2.2.0 |
| typer | 0.30.1 |
