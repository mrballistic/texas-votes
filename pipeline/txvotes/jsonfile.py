import json
from pathlib import Path
from typing import Any

from txvotes.errors import StageError

MAX_BYTES = 1_500_000


def write_json(path: Path, data: Any) -> None:
    """Write compact UTF-8 JSON, refusing files too large for the web app to load quickly."""
    content = json.dumps(data, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()
    if len(content) > MAX_BYTES:
        raise StageError(7, f"{path.name} is {len(content):,} bytes; the limit is {MAX_BYTES:,}")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
