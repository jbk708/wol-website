from pathlib import Path

import httpx
import pytest

from wol_website.ftp_listing import FTP_ROOT
from wol_website.ingest import ingest
from wol_website.release_check import (
    LOCK_FILE,
    STATE_FILE,
    CheckRunning,
    check_releases,
    find_changed_releases,
    has_errors,
    hold_lock,
    read_state,
)

FIXTURES = Path(__file__).parent / "fixtures"
ROOT_HTML = (FIXTURES / "ftp" / "root.html").read_text()
SOURCE = FIXTURES / "wol3_test_ftp"
RC4 = (SOURCE / "version.txt").read_text()
RC5 = RC4.replace("rc.4", "rc.5").replace("wol3_rc4", "wol3_rc5")


def ftp_client(versions: dict[str, str], broken: set[str] = frozenset()) -> httpx.Client:
    """A fake FTP site: root.html lists wol3_rc4_ftp and wol3_rc5_ftp; data files come from
    the fixture release. A release in `broken` fails to download its metadata."""

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path.removeprefix("/wol3/")
        if not path:
            return httpx.Response(200, text=ROOT_HTML)
        release, _, name = path.partition("/")
        if name == "version.txt":
            if release not in versions:
                return httpx.Response(404)
            return httpx.Response(200, text=versions[release])
        if release in broken:
            return httpx.Response(500)
        return httpx.Response(200, content=(SOURCE / name).read_bytes())

    return httpx.Client(transport=httpx.MockTransport(handler))


def ingest_with(client: httpx.Client):
    def rebuild(release: str, out: Path) -> None:
        ingest(client, FTP_ROOT, release, out)

    return rebuild


def record(rebuilt: list[str]):
    return lambda release, out: rebuilt.append(release)


def built(version_txt: str) -> dict:
    return {"version_txt": version_txt, "rebuilt_at": "2026-12-01T00:00:00+00:00", "error": None}


def test_a_new_release_is_changed():
    state = {"releases": {"wol3_rc4_ftp": built(RC4)}}
    versions = {"wol3_rc4_ftp": RC4, "wol3_rc5_ftp": RC5}
    assert find_changed_releases(versions, state) == ["wol3_rc5_ftp"]


def test_a_changed_version_txt_is_changed():
    state = {"releases": {"wol3_rc4_ftp": built(RC4)}}
    assert find_changed_releases({"wol3_rc4_ftp": RC4 + "note: fixed\n"}, state) == ["wol3_rc4_ftp"]


def test_an_unchanged_release_is_not_changed():
    state = {"releases": {"wol3_rc4_ftp": built(RC4)}}
    assert find_changed_releases({"wol3_rc4_ftp": RC4}, state) == []


def test_a_removed_release_is_not_changed():
    state = {"releases": {"wol3_rc4_ftp": built(RC4), "wol3_rc3_ftp": built("old")}}
    assert find_changed_releases({"wol3_rc4_ftp": RC4}, state) == []


def test_a_failed_release_is_changed_until_it_succeeds():
    state = {"releases": {"wol3_rc4_ftp": {"error": "boom", "failed_at": "x"}}}
    assert find_changed_releases({"wol3_rc4_ftp": RC4}, state) == ["wol3_rc4_ftp"]


def test_first_check_builds_every_release(tmp_path: Path):
    client = ftp_client({"wol3_rc4_ftp": RC4, "wol3_rc5_ftp": RC5})
    state = check_releases(client, tmp_path, ingest_with(client))
    assert (tmp_path / "wol3_rc4_ftp" / "genomes.parquet").is_file()
    assert (tmp_path / "wol3_rc5_ftp" / "genomes.parquet").is_file()
    assert state == read_state(tmp_path)
    assert state["error"] is None
    entry = state["releases"]["wol3_rc5_ftp"]
    assert entry["version_txt"] == RC5
    assert entry["error"] is None
    assert entry["checked_at"] == state["checked_at"]
    assert entry["rebuilt_at"]
    assert not has_errors(state)


def test_second_check_rebuilds_only_what_changed(tmp_path: Path):
    check_releases(ftp_client({"wol3_rc4_ftp": RC4}), tmp_path, record([]))
    rebuilt: list[str] = []
    check_releases(ftp_client({"wol3_rc4_ftp": RC4}), tmp_path, record(rebuilt))
    assert rebuilt == []
    check_releases(ftp_client({"wol3_rc4_ftp": RC4 + "x\n"}), tmp_path, record(rebuilt))
    assert rebuilt == ["wol3_rc4_ftp"]


def test_a_directory_without_version_txt_is_skipped(tmp_path: Path):
    rebuilt: list[str] = []
    state = check_releases(ftp_client({"wol3_rc4_ftp": RC4}), tmp_path, record(rebuilt))
    assert rebuilt == ["wol3_rc4_ftp"]
    assert list(state["releases"]) == ["wol3_rc4_ftp"]


def test_a_failed_rebuild_keeps_the_live_data_and_records_the_error(tmp_path: Path):
    good = ftp_client({"wol3_rc4_ftp": RC4})
    check_releases(good, tmp_path, ingest_with(good))
    live = tmp_path / "wol3_rc4_ftp"
    (live / "files.json").write_text('{"entries": []}')
    manifest = (live / "manifest.json").read_text()

    versions = {"wol3_rc4_ftp": RC4 + "x\n", "wol3_rc5_ftp": RC5}
    broken = ftp_client(versions, broken={"wol3_rc4_ftp"})
    state = check_releases(broken, tmp_path, ingest_with(broken))

    assert (live / "manifest.json").read_text() == manifest
    assert (live / "files.json").read_text() == '{"entries": []}'
    assert sorted(p.name for p in tmp_path.iterdir() if not p.name.startswith(".")) == [
        STATE_FILE,
        "wol3_rc4_ftp",
        "wol3_rc5_ftp",
    ]
    entry = state["releases"]["wol3_rc4_ftp"]
    assert entry["version_txt"] == RC4
    assert "500" in entry["error"]
    assert entry["failed_at"]
    assert state["releases"]["wol3_rc5_ftp"]["error"] is None
    assert has_errors(state)


def test_a_success_clears_the_last_error(tmp_path: Path):
    def fail(release: str, out: Path) -> None:
        raise RuntimeError("disk full")

    state = check_releases(ftp_client({"wol3_rc4_ftp": RC4}), tmp_path, fail)
    assert state["releases"]["wol3_rc4_ftp"]["error"] == "RuntimeError: disk full"
    state = check_releases(ftp_client({"wol3_rc4_ftp": RC4}), tmp_path, record([]))
    assert state["releases"]["wol3_rc4_ftp"]["error"] is None


def test_an_unreachable_ftp_site_is_recorded(tmp_path: Path):
    check_releases(ftp_client({"wol3_rc4_ftp": RC4}), tmp_path, record([]))

    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused")

    client = httpx.Client(transport=httpx.MockTransport(down))
    state = check_releases(client, tmp_path, record([]))
    assert "connection refused" in state["error"]
    assert state["releases"]["wol3_rc4_ftp"]["version_txt"] == RC4
    assert read_state(tmp_path) == state
    assert has_errors(state)


def test_the_lock_stops_a_second_check(tmp_path: Path):
    with hold_lock(tmp_path), pytest.raises(CheckRunning), hold_lock(tmp_path):
        pass


def test_a_lock_file_left_by_a_finished_run_does_not_block(tmp_path: Path):
    with hold_lock(tmp_path):
        pass
    assert (tmp_path / LOCK_FILE).exists()
    with hold_lock(tmp_path):
        pass
