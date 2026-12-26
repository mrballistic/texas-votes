from dataclasses import dataclass
from pathlib import Path

PIPELINE_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = PIPELINE_DIR.parent


@dataclass(frozen=True)
class Paths:
    raw: Path
    build: Path
    publish: Path

    @classmethod
    def under(cls, root: Path) -> Paths:
        return cls(root / "raw", root / "build", root / "publish")

    @classmethod
    def default(cls) -> Paths:
        return cls.under(REPO_DIR / "data")

    @classmethod
    def fixtures(cls) -> Paths:
        return cls.under(REPO_DIR / "fixtures")
