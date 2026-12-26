from pathlib import Path

import pytest

from txvotes.cli import Stage, run_stage
from txvotes.errors import StageError
from txvotes.paths import Paths


def ok(_: Paths) -> None:
    pass


def fail(_: Paths) -> None:
    raise StageError(6, "bad totals")


def stage(name: str, run: object = ok) -> Stage:
    return Stage(name, run)  # type: ignore[arg-type]


def test_publish_is_refused_until_validate_passes(tmp_path: Path) -> None:
    paths = Paths.under(tmp_path)
    with pytest.raises(StageError, match="validate"):
        run_stage(stage("publish"), paths)
    run_stage(stage("validate"), paths)
    run_stage(stage("publish"), paths)


def test_a_failed_validate_blocks_publish(tmp_path: Path) -> None:
    paths = Paths.under(tmp_path)
    run_stage(stage("validate"), paths)
    with pytest.raises(StageError, match="bad totals"):
        run_stage(stage("validate", fail), paths)
    with pytest.raises(StageError, match="validate"):
        run_stage(stage("publish"), paths)


def test_rerunning_an_earlier_stage_requires_validate_again(tmp_path: Path) -> None:
    paths = Paths.under(tmp_path)
    run_stage(stage("validate"), paths)
    run_stage(stage("normalize"), paths)
    with pytest.raises(StageError, match="validate"):
        run_stage(stage("publish"), paths)


def test_a_new_stage_removes_the_manifest(tmp_path: Path) -> None:
    paths = Paths.under(tmp_path)
    paths.publish.mkdir(parents=True)
    (paths.publish / "manifest.json").write_text("{}")
    with pytest.raises(StageError):
        run_stage(stage("geo", fail), paths)
    assert not (paths.publish / "manifest.json").exists()
