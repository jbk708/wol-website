"""Rebuild the data of every FTP release that is new or whose version.txt changed.

The outcome of each check is kept in `<data>/release_state.json`; the admin page shows it.
A failed rebuild leaves that release's data as it was and is tried again at the next check,
because its stored version.txt only changes after a successful rebuild.

Usage: python -m wol_website.release_check --out /data
"""

import argparse
import asyncio
import fcntl
import json
import sys
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path

import httpx

from wol_website.files import write_text_atomic
from wol_website.ftp_listing import (
    FTP_ROOT,
    make_client,
    parse_releases,
    read_listing,
    write_listing,
)
from wol_website.ingest import ingest

STATE_FILE = "release_state.json"
LOCK_FILE = ".release_check.lock"

Rebuild = Callable[[str, Path], None]


class CheckRunning(Exception):
    pass


def now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def find_changed_releases(ftp_versions: dict[str, str], state: dict) -> list[str]:
    """Releases on the FTP site whose version.txt differs from the last successful rebuild."""
    built = state.get("releases", {})
    return [
        release
        for release, version_txt in ftp_versions.items()
        if built.get(release, {}).get("version_txt") != version_txt
    ]


def read_state(out: Path) -> dict:
    file = out / STATE_FILE
    if not file.is_file():
        return {"checked_at": None, "error": None, "releases": {}}
    return json.loads(file.read_text())


def write_state(out: Path, state: dict) -> None:
    write_text_atomic(out / STATE_FILE, json.dumps(state, indent=2) + "\n")


def read_version_txt(client: httpx.Client, release: str) -> str | None:
    response = client.get(f"{FTP_ROOT}{release}/version.txt")
    # A directory without version.txt is not a release (for example a docs folder).
    if response.status_code == 404:
        return None
    response.raise_for_status()
    return response.text


def read_ftp_versions(client: httpx.Client) -> dict[str, str]:
    root = client.get(FTP_ROOT)
    root.raise_for_status()
    versions = {release: read_version_txt(client, release) for release in parse_releases(root.text)}
    return {release: text for release, text in versions.items() if text is not None}


def rebuild_release(release: str, out: Path) -> None:
    # The listing is crawled first and written last: a failure before the ingest's atomic swap
    # leaves the old data and the old files.json in place.
    listing = asyncio.run(crawl_listing(release))
    with httpx.Client(timeout=60, follow_redirects=True) as client:
        ingest(client, FTP_ROOT, release, out)
    write_listing(out, listing)


async def crawl_listing(release: str) -> dict:
    async with make_client() as client:
        return await read_listing(client, release)


def check_releases(client: httpx.Client, out: Path, rebuild: Rebuild) -> dict:
    state = read_state(out)
    state["checked_at"] = now()
    try:
        ftp_versions = read_ftp_versions(client)
    except httpx.HTTPError as error:
        state["error"] = f"Could not read the FTP site: {error}"
        write_state(out, state)
        return state
    state["error"] = None
    for release in ftp_versions:
        state["releases"].setdefault(release, {})["checked_at"] = state["checked_at"]
    write_state(out, state)
    for release in find_changed_releases(ftp_versions, state):
        state["releases"][release] |= run_rebuild(rebuild, release, out, ftp_versions[release])
        write_state(out, state)
    return state


def run_rebuild(rebuild: Rebuild, release: str, out: Path, version_txt: str) -> dict:
    print(f"{release}: rebuilding", flush=True)
    try:
        rebuild(release, out)
    except Exception as error:
        print(f"{release}: rebuild failed: {error}", file=sys.stderr, flush=True)
        return {"error": f"{type(error).__name__}: {error}", "failed_at": now()}
    print(f"{release}: rebuilt", flush=True)
    return {"version_txt": version_txt, "rebuilt_at": now(), "error": None}


def has_errors(state: dict) -> bool:
    return bool(state["error"]) or any(entry.get("error") for entry in state["releases"].values())


@contextmanager
def hold_lock(out: Path) -> Iterator[None]:
    # flock belongs to the open file, so the kernel drops it when the process ends, even after
    # a crash or kill. A lock file left behind by a dead run never blocks the next one.
    out.mkdir(parents=True, exist_ok=True)
    with (out / LOCK_FILE).open("w") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as error:
            raise CheckRunning(f"another release check holds {out / LOCK_FILE}") from error
        yield


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", required=True, type=Path, help="data directory")
    args = parser.parse_args()
    try:
        with hold_lock(args.out), httpx.Client(timeout=60, follow_redirects=True) as client:
            state = check_releases(client, args.out, rebuild_release)
    except CheckRunning as error:
        print(f"skipped: {error}")
        return
    if state["error"]:
        print(state["error"], file=sys.stderr)
    print(f"checked {len(state['releases'])} releases, state in {args.out / STATE_FILE}")
    if has_errors(state):
        sys.exit(1)


if __name__ == "__main__":
    main()
