import io
import json
import zipfile
from collections.abc import Callable
from pathlib import Path

import httpx
import pytest

from txvotes.errors import StageError
from txvotes.fetch import (
    CanvassFile,
    CkanFile,
    FetchConfig,
    SosElection,
    UrlFile,
    fetch_all,
    load_config,
)
from txvotes.paths import Paths


def make_zip() -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as z:
        z.writestr("a.txt", "a")
    return buffer.getvalue()


ZIP = make_zip()
Handler = Callable[[httpx.Request], httpx.Response]


class Server:
    def __init__(self, handler: Handler) -> None:
        self.urls: list[str] = []
        self.sleeps: list[float] = []
        self._handler = handler

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.urls.append(str(request.url))
        return self._handler(request)

    def fetch(self, tmp_path: Path, config: FetchConfig) -> Path:
        client = httpx.Client(transport=httpx.MockTransport(self))
        fetch_all(Paths.under(tmp_path), client, self.sleeps.append, config)
        return tmp_path / "raw"


def url_config(name: str = "a.zip") -> FetchConfig:
    return FetchConfig(urls=[UrlFile(source_id="S8", url=f"https://h.test/{name}", file=name)])


def test_ckan_url_comes_from_api(tmp_path: Path) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/3/action/package_show":
            assert request.url.params["id"] == "vtds"
            resources = [
                {"name": "other", "url": "https://ckan.test/other.zip"},
                {"name": "VTDs.zip", "url": "https://ckan.test/x/vtds.zip"},
            ]
            return httpx.Response(200, json={"success": True, "result": {"resources": resources}})
        assert request.url.path == "/x/vtds.zip"
        return httpx.Response(200, content=ZIP)

    config = FetchConfig(
        ckan_base="https://ckan.test",
        ckan=[CkanFile(source_id="S2", dataset="vtds", resource="VTDs.zip", file="v.zip")],
    )
    raw = Server(handler).fetch(tmp_path, config)
    assert (raw / "S2" / "v.zip").read_bytes() == ZIP
    entry = json.loads((raw / "_manifest.json").read_text())["S2/v.zip"]
    assert entry["url"] == "https://ckan.test/x/vtds.zip"
    assert entry["bytes"] == len(ZIP)
    assert len(entry["sha256"]) == 64


def test_missing_ckan_resource_exits_2(tmp_path: Path) -> None:
    server = Server(lambda _: httpx.Response(200, json={"result": {"resources": []}}))
    config = FetchConfig(
        ckan_base="https://ckan.test",
        ckan=[CkanFile(source_id="S2", dataset="vtds", resource="gone.zip", file="v.zip")],
    )
    with pytest.raises(StageError, match=r"S2.*gone\.zip") as error:
        server.fetch(tmp_path, config)
    assert error.value.exit_code == 2


def test_retry_then_exit_2(tmp_path: Path) -> None:
    server = Server(lambda _: httpx.Response(500))
    with pytest.raises(StageError, match=r"S8.*https://h\.test/a\.zip") as error:
        server.fetch(tmp_path, url_config())
    assert error.value.exit_code == 2
    assert server.sleeps == [2, 8, 32]
    assert len(server.urls) == 4


def test_recovers_after_one_failure(tmp_path: Path) -> None:
    replies = iter([httpx.Response(503), httpx.Response(200, content=ZIP)])
    server = Server(lambda _: next(replies))
    raw = server.fetch(tmp_path, url_config())
    assert (raw / "S8" / "a.zip").exists()
    assert server.sleeps == [2]


def test_second_run_downloads_nothing(tmp_path: Path) -> None:
    server = Server(lambda _: httpx.Response(200, content=ZIP))
    server.fetch(tmp_path, url_config())
    server.fetch(tmp_path, url_config())
    assert len(server.urls) == 1


def test_changed_file_is_downloaded_again(tmp_path: Path) -> None:
    server = Server(lambda _: httpx.Response(200, content=ZIP))
    raw = server.fetch(tmp_path, url_config())
    (raw / "S8" / "a.zip").write_bytes(b"damaged")
    server.fetch(tmp_path, url_config())
    assert (raw / "S8" / "a.zip").read_bytes() == ZIP


def test_error_page_instead_of_zip_is_rejected(tmp_path: Path) -> None:
    server = Server(lambda _: httpx.Response(200, text="<html>Maintenance</html>"))
    with pytest.raises(StageError) as error:
        server.fetch(tmp_path, url_config())
    assert error.value.exit_code == 2
    assert not list((tmp_path / "raw" / "S8").glob("*"))


def test_a_canvass_must_be_a_pdf(tmp_path: Path) -> None:
    canvass = CanvassFile(
        source_id="S11", url="https://x.test/c", file="c.pdf", date="2026-11-03", type="general"
    )
    config = FetchConfig(canvasses=[canvass])
    raw = Server(lambda _: httpx.Response(200, content=b"%PDF-1.6")).fetch(tmp_path, config)
    assert (raw / "S11" / "c.pdf").exists()
    with pytest.raises(StageError, match="S11"):
        Server(lambda _: httpx.Response(200, text="<html>")).fetch(tmp_path / "2", config)


SELECT = """<OPTION value="62" SELECTED>President/Vice-President
<OPTION value="100">Member, State Board of Education, District 1
<OPTION value="116">State Senator, District 2
<OPTION value="63">U. S. Representative District 1"""


def test_only_county_level_offices_are_requested(tmp_path: Path) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        text = (
            SELECT
            if "raceselect" in request.url.path
            else "<TR><TH>County</TH></TR><TD>HARRIS</TD>"
        )
        return httpx.Response(200, text=text)

    election = SosElection(number=5, date="1992-11-03", type="general")
    config = FetchConfig(sos_base="https://sos.test", sos=[election])
    raw = Server(handler).fetch(tmp_path, config)
    pages = sorted(p.name for p in (raw / "S7").glob("*race[0-9]*"))
    assert pages == ["elchist5_race62.htm", "elchist5_race63.htm"]


def test_race_page_without_results_is_rejected(tmp_path: Path) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text=SELECT if "raceselect" in request.url.path else "Error")

    election = SosElection(number=5, date="1992-11-03", type="general")
    with pytest.raises(StageError, match="S7"):
        Server(handler).fetch(tmp_path, FetchConfig(sos_base="https://sos.test", sos=[election]))


def test_shipped_config_is_valid() -> None:
    config = load_config()
    assert {f.source_id for f in config.ckan} == {"S1", "S2", "S10"}
    assert {e.date[:4] for e in config.sos} == {str(y) for y in [1992, 1993, *range(1994, 2019, 2)]}
    files = [(f.source_id, f.file) for f in [*config.ckan, *config.urls, *config.canvasses]]
    assert [c.election_id for c in config.canvasses] == [
        "2026-11-03_general",
        "2026-03-03_primary-rep",
        "2026-03-03_primary-dem",
        "2026-05-26_runoff-rep",
        "2026-05-26_runoff-dem",
        "2022-11-08_general",
        "2024-11-05_general",
    ]
    assert len(files) == len(set(files))


def test_a_file_downloaded_by_hand_is_recorded_and_never_requested(tmp_path: Path) -> None:
    canvass = CanvassFile(
        source_id="S14", url="https://x.test/reports", file="c.pdf", by_hand=True,
        statewide="t.pdf", date="2022-11-08", type="general",
    )  # fmt: skip
    config = FetchConfig(canvasses=[canvass])

    def refuse(request: httpx.Request) -> httpx.Response:
        raise AssertionError(request.url)

    client = httpx.Client(transport=httpx.MockTransport(refuse))
    paths = Paths.under(tmp_path)
    folder = paths.raw / "S14"
    folder.mkdir(parents=True)
    (folder / "c.pdf").write_bytes(b"%PDF-1.7")
    with pytest.raises(StageError, match=r"https://x.test/reports.*S14/t.pdf"):
        fetch_all(paths, client, config=config)
    (folder / "t.pdf").write_bytes(b"%PDF-1.7")
    fetch_all(paths, client, config=config)
    manifest = json.loads((paths.raw / "_manifest.json").read_text())
    assert set(manifest) == {"S14/c.pdf", "S14/t.pdf"}
