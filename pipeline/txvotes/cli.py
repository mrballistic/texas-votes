import logging
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Annotated

import typer

from txvotes import fetch as fetch_stage
from txvotes.allocate import allocate_all
from txvotes.errors import StageError
from txvotes.geo.build import geo_all
from txvotes.metrics import metrics_all
from txvotes.normalize.combine import normalize_all
from txvotes.paths import Paths
from txvotes.publish import publish_all
from txvotes.validate import validate_all

app = typer.Typer(add_completion=False, no_args_is_help=True)


@app.callback()
def _root() -> None:
    """Build the Texas Votes Atlas data files."""
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("pyogrio").setLevel(logging.WARNING)


@dataclass(frozen=True)
class Stage:
    name: str
    run: Callable[[Paths], None]


def _fetch(paths: Paths, only: str | None = None) -> None:
    with fetch_stage.new_client() as client:
        fetch_stage.fetch_all(paths, client, only=only)


STAGES = (
    Stage("fetch", _fetch),
    Stage("normalize", normalize_all),
    Stage("geo", geo_all),
    Stage("allocate", allocate_all),
    Stage("metrics", metrics_all),
    Stage("validate", validate_all),
    Stage("publish", publish_all),
)


def run_stage(stage: Stage, paths: Paths) -> None:
    """Run one stage. Publishing needs a validate pass newer than every earlier stage."""
    validated = paths.build / "validated"
    (paths.publish / "manifest.json").unlink(missing_ok=True)
    if stage.name == "publish":
        if not validated.exists():
            raise StageError(6, "run validate first: these results have not passed it")
    else:
        validated.unlink(missing_ok=True)
    stage.run(paths)
    if stage.name == "validate":
        paths.build.mkdir(parents=True, exist_ok=True)
        validated.touch()


def _run(stage: Stage, paths: Paths) -> None:
    try:
        run_stage(stage, paths)
    except StageError as error:
        typer.echo(error.message, err=True)
        raise typer.Exit(error.exit_code) from error


@app.command()
def fetch(
    only: Annotated[str | None, typer.Option(help="Fetch one source, for example S7.")] = None,
) -> None:
    """Download source files into data/raw."""
    _run(Stage("fetch", lambda paths: _fetch(paths, only)), Paths.default())


@app.command()
def normalize() -> None:
    """Combine returns into data/build/results.parquet."""
    _run(Stage("normalize", normalize_all), Paths.default())


@app.command()
def geo() -> None:
    """Build map tiles and shapes."""
    _run(Stage("geo", geo_all), Paths.default())


@app.command()
def allocate() -> None:
    """Estimate votes by district for every plan."""
    _run(Stage("allocate", allocate_all), Paths.default())


@app.command()
def metrics() -> None:
    """Score every plan under every index contest."""
    _run(Stage("metrics", metrics_all), Paths.default())


@app.command()
def validate() -> None:
    """Check totals against official results, and results against the map."""
    _run(Stage("validate", validate_all), Paths.default())


@app.command()
def publish() -> None:
    """Write the files the web application reads."""
    _run(Stage("publish", publish_all), Paths.default())


@app.command(name="all")
def run_all(
    fixtures: Annotated[bool, typer.Option(help="Use the small synthetic dataset.")] = False,
) -> None:
    """Run every stage in order, stopping at the first failure."""
    paths = Paths.fixtures() if fixtures else Paths.default()
    for stage in STAGES[1:] if fixtures else STAGES:
        started = time.monotonic()
        _run(stage, paths)
        typer.echo(f"{stage.name}: {time.monotonic() - started:.0f} s")


def main() -> None:
    app()
