import logging
from collections.abc import Callable
from typing import Annotated

import typer

from txvotes import fetch as fetch_stage
from txvotes.allocate import allocate_all
from txvotes.errors import StageError
from txvotes.geo.build import geo_all
from txvotes.metrics import metrics_all
from txvotes.normalize.combine import normalize_all
from txvotes.paths import Paths

app = typer.Typer(add_completion=False, no_args_is_help=True)


@app.callback()
def _root() -> None:
    """Build the Texas Votes Atlas data files."""
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("pyogrio").setLevel(logging.WARNING)


def _run(stage: Callable[[], None]) -> None:
    try:
        stage()
    except StageError as error:
        typer.echo(error.message, err=True)
        raise typer.Exit(error.exit_code) from error


@app.command()
def fetch(
    only: Annotated[str | None, typer.Option(help="Fetch one source, for example S7.")] = None,
) -> None:
    """Download source files into data/raw."""
    with fetch_stage.new_client() as client:
        _run(lambda: fetch_stage.fetch_all(Paths.default(), client, only=only))


@app.command()
def normalize() -> None:
    """Combine returns into data/build/results.parquet."""
    _run(lambda: normalize_all(Paths.default()))


@app.command()
def geo() -> None:
    """Build map tiles and shapes."""
    _run(lambda: geo_all(Paths.default()))


@app.command()
def allocate() -> None:
    """Estimate votes by district for every plan."""
    _run(lambda: allocate_all(Paths.default()))


@app.command()
def metrics() -> None:
    """Score every plan under every index contest."""
    _run(lambda: metrics_all(Paths.default()))


def main() -> None:
    app()
