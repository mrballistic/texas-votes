import hashlib
import json
import re
import threading
import time
import zipfile
from collections.abc import Callable, Iterable
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import UTC, date, datetime
from importlib.metadata import version
from io import BytesIO
from pathlib import Path
from typing import Annotated, Any, Literal
from urllib.parse import urlsplit

import httpx
from pydantic import BaseModel, BeforeValidator

from txvotes.elections import Election
from txvotes.errors import StageError
from txvotes.lookups import load_yaml, parse_office
from txvotes.models import ElectionType
from txvotes.paths import Paths

RETRY_WAITS = (2, 8, 32)
REQUESTS_PER_HOST = 2
USER_AGENT = f"texas-votes-atlas/{version('txvotes')} (+https://mrballistic.com)"
# The state's county pages also list these, but precinct data covers them from 1996.
NOT_NEEDED_BY_COUNTY = {"tx-senate", "tx-house"}

_OPTION = re.compile(r'<OPTION value="(\d+)"[^>]*>([^<]+)', re.IGNORECASE)

IsoDate = Annotated[str, BeforeValidator(lambda v: v.isoformat() if isinstance(v, date) else v)]


class CkanFile(BaseModel):
    source_id: str
    dataset: str
    resource: str
    file: str


class UrlFile(BaseModel):
    source_id: str
    url: str
    file: str


class ElectionDay(BaseModel):
    date: IsoDate
    type: ElectionType
    primary_party: Literal["DEM", "REP"] | None = None

    @property
    def election(self) -> Election:
        return Election(self.date, self.type, self.primary_party)

    @property
    def election_id(self) -> str:
        return self.election.id


class SosElection(ElectionDay):
    number: int
    page_date: IsoDate | None = None  # set when the page prints the wrong date


class CanvassFile(UrlFile, ElectionDay):
    """The state's canvass of one election, as a PDF."""

    names: dict[str, str] = {}  # printed names that need more than a change of case


class FetchConfig(BaseModel):
    ckan_base: str = ""
    sos_base: str = ""
    ckan: list[CkanFile] = []
    urls: list[UrlFile] = []
    canvasses: list[CanvassFile] = []
    sos: list[SosElection] = []


def load_config() -> FetchConfig:
    return FetchConfig(**load_yaml("sources.yaml"), sos=load_yaml("sos_elections.yaml"))


def is_zip(content: bytes) -> bool:
    return zipfile.is_zipfile(BytesIO(content))


def is_race_list(content: bytes) -> bool:
    return _OPTION.search(content.decode("latin-1")) is not None


def is_race_page(content: bytes) -> bool:
    return b"<TH>County</TH>" in content and b"<TD" in content


def is_pdf(content: bytes) -> bool:
    return content.startswith(b"%PDF-")


def is_place_table(content: bytes) -> bool:
    return content.startswith(b"USPS\t")


_VALID = {".zip": is_zip, ".pdf": is_pdf}


def fetch_all(
    paths: Paths,
    client: httpx.Client,
    sleep: Callable[[float], None] = time.sleep,
    config: FetchConfig | None = None,
    only: str | None = None,
) -> None:
    """Download every configured source, skipping files that are already present and unchanged."""
    config = config or load_config()
    fetcher = _Fetcher(paths.raw, client, sleep)
    try:
        fetcher.save_all(
            (f.source_id, f.file, _direct(f.url), _VALID.get(Path(f.file).suffix, is_place_table))
            for f in [*config.urls, *config.canvasses]
            if only in (None, f.source_id)
        )
        fetcher.save_all(
            (f.source_id, f.file, fetcher.ckan_url(config.ckan_base, f), is_zip)
            for f in config.ckan
            if only in (None, f.source_id)
        )
        if only in (None, "S7"):
            _fetch_sos(fetcher, config)
    finally:
        fetcher.write_manifest()


def _fetch_sos(fetcher: _Fetcher, config: FetchConfig) -> None:
    def page(name: str) -> tuple[str, Callable[[], str]]:
        return name, _direct(f"{config.sos_base}/{name}")

    lists = {e.number: f"elchist{e.number}_raceselect.htm" for e in config.sos}
    fetcher.save_all(("S7", *page(name), is_race_list) for name in lists.values())
    races = [
        f"elchist{number}_race{race_id}.htm"
        for number, name in lists.items()
        for race_id in county_races((fetcher.raw / "S7" / name).read_text("latin-1"))
    ]
    fetcher.save_all(("S7", *page(name), is_race_page) for name in races)


def county_races(race_list_html: str) -> list[str]:
    """Race numbers on a race-list page for the offices we need by county."""
    found = [(number, parse_office(label)) for number, label in _OPTION.findall(race_list_html)]
    return [n for n, office in found if office and office.code not in NOT_NEEDED_BY_COUNTY]


def _direct(url: str) -> Callable[[], str]:
    return lambda: url


Job = tuple[str, str, Callable[[], str], Callable[[bytes], bool]]


class _Fetcher:
    def __init__(self, raw: Path, client: httpx.Client, sleep: Callable[[float], None]) -> None:
        self.raw = raw
        self._client = client
        self._sleep = sleep
        self._lock = threading.Lock()
        self._hosts: dict[str, threading.Semaphore] = {}
        self._manifest_path = raw / "_manifest.json"
        self._manifest: dict[str, dict[str, Any]] = (
            json.loads(self._manifest_path.read_text()) if self._manifest_path.exists() else {}
        )

    def save_all(self, jobs: Iterable[Job]) -> None:
        with ThreadPoolExecutor(max_workers=6) as pool:
            futures = [pool.submit(self._save, *job) for job in jobs]
            try:
                for future in as_completed(futures):
                    future.result()
            except BaseException:
                pool.shutdown(wait=False, cancel_futures=True)
                raise

    def ckan_url(self, base: str, item: CkanFile) -> Callable[[], str]:
        def resolve() -> str:
            url = f"{base}/api/3/action/package_show?id={item.dataset}"
            result = json.loads(self._get(item.source_id, url, lambda c: c.startswith(b"{")))
            for resource in result["result"]["resources"]:
                if resource["name"].strip() == item.resource:
                    return str(resource["url"])
            raise StageError(2, f"{item.source_id}: {url} has no resource named {item.resource}")

        return resolve

    def _save(
        self, source_id: str, file: str, url: Callable[[], str], valid: Callable[[bytes], bool]
    ) -> None:
        key, target = f"{source_id}/{file}", self.raw / source_id / file
        known = self._manifest.get(key)
        if known and target.exists() and _sha256(target.read_bytes()) == known["sha256"]:
            return
        resolved = url()
        content = self._get(source_id, resolved, valid)
        target.parent.mkdir(parents=True, exist_ok=True)
        partial = target.with_name(target.name + ".part")
        partial.write_bytes(content)
        partial.replace(target)
        entry = {
            "url": resolved,
            "retrieved": datetime.now(UTC).isoformat(timespec="seconds"),
            "bytes": len(content),
            "sha256": _sha256(content),
        }
        with self._lock:
            self._manifest[key] = entry

    def _get(self, source_id: str, url: str, valid: Callable[[bytes], bool]) -> bytes:
        with self._lock:
            host = self._hosts.setdefault(
                urlsplit(url).netloc, threading.Semaphore(REQUESTS_PER_HOST)
            )
        problem = ""
        for wait in (*RETRY_WAITS, None):
            try:
                with host:
                    response = self._client.get(url)
                response.raise_for_status()
                if valid(response.content):
                    return response.content
                problem = "the response is not the expected file type"
            except httpx.HTTPError as error:
                problem = str(error) or type(error).__name__
            if wait is not None:
                self._sleep(wait)
        raise StageError(2, f"{source_id}: could not download {url}: {problem}")

    def write_manifest(self) -> None:
        self.raw.mkdir(parents=True, exist_ok=True)
        self._manifest_path.write_text(json.dumps(self._manifest, indent=2, sort_keys=True))


def _sha256(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def new_client() -> httpx.Client:
    return httpx.Client(
        headers={"User-Agent": USER_AGENT},
        timeout=httpx.Timeout(30, read=180),
        follow_redirects=True,
    )
