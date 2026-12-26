import typer

app = typer.Typer(add_completion=False, no_args_is_help=True)


@app.callback()
def _root() -> None:
    """Build the Texas Votes Atlas data files."""


def main() -> None:
    app()
