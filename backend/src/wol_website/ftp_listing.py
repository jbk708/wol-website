"""Crawl the WoL3 FTP site over HTTPS and save a file listing per release.

The FTP site serves Apache directory index pages. They show rounded sizes
("3.5M"), so the crawler sends a HEAD request per file to get the exact
Content-Length.

Summary rule: a directory with more than MAX_LISTED_ENTRIES direct entries
(for example the 1,000 Bowtie2 bucket directories) is written as one entry
with `summarized: true`, its total file count, and its total size. Its
contents are left out of files.json. Every other file and directory is
listed.

Usage:
    uv run python -m wol_website.ftp_listing --release wol3_rc4_ftp --out ../data
    uv run python -m wol_website.ftp_listing --out ../data   # every release
"""

import argparse
import asyncio
import json
import re
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import unquote

import httpx

FTP_ROOT = "https://ftp.microbio.me/wol3/"
MAX_LISTED_ENTRIES = 100
MAX_CONNECTIONS = 8
MAX_ATTEMPTS = 4

# Parent Directory links start with "/" and column sort links start with "?".
INDEX_ROW = re.compile(r'<a href="([^"?/][^"]*)">[^<]*</a>\s*</td><td[^>]*>\s*([\d-]+ [\d:]+)')


@dataclass(frozen=True)
class Link:
    href: str
    name: str
    is_dir: bool
    modified: str


@dataclass(frozen=True)
class Entry:
    path: str
    is_dir: bool
    size_bytes: int
    modified: str


def parse_index(html: str) -> list[Link]:
    return [
        Link(href=href, name=unquote(href).rstrip("/"), is_dir=href.endswith("/"), modified=date)
        for href, date in INDEX_ROW.findall(html)
    ]


def parse_releases(root_html: str) -> list[str]:
    return [link.name for link in parse_index(root_html) if link.is_dir]


async def fetch(client: httpx.AsyncClient, method: str, url: str) -> httpx.Response:
    # The server sometimes drops a kept-alive connection mid-crawl; a fresh attempt succeeds.
    for attempt in range(MAX_ATTEMPTS):
        try:
            response = await client.request(method, url)
            break
        except httpx.TransportError:
            if attempt == MAX_ATTEMPTS - 1:
                raise
            await asyncio.sleep(2**attempt)
    response.raise_for_status()
    return response


async def read_index(client: httpx.AsyncClient, url: str) -> list[Link]:
    return parse_index((await fetch(client, "GET", url)).text)


async def read_size(client: httpx.AsyncClient, url: str) -> int:
    return int((await fetch(client, "HEAD", url)).headers["content-length"])


async def read_releases(client: httpx.AsyncClient, root_url: str = FTP_ROOT) -> list[str]:
    return parse_releases((await fetch(client, "GET", root_url)).text)


async def crawl(client: httpx.AsyncClient, dir_url: str, prefix: str = "") -> list[Entry]:
    links = await read_index(client, dir_url)
    groups = await asyncio.gather(*(crawl_link(client, dir_url, prefix, link) for link in links))
    return [entry for group in groups for entry in group]


async def crawl_link(
    client: httpx.AsyncClient, dir_url: str, prefix: str, link: Link
) -> list[Entry]:
    path = prefix + link.name
    url = dir_url + link.href
    if link.is_dir:
        return [Entry(path, True, 0, link.modified), *await crawl(client, url, path + "/")]
    return [Entry(path, False, await read_size(client, url), link.modified)]


def summarize(entries: list[Entry], max_listed: int = MAX_LISTED_ENTRIES) -> list[dict]:
    files = [e for e in entries if not e.is_dir]
    dirs = [e for e in entries if e.is_dir]
    rows = [file_row(f) for f in files]
    for d in dirs:
        inside = d.path + "/"
        contents = [f for f in files if f.path.startswith(inside)]
        children = [e for e in entries if parent_of(e.path) == d.path]
        rows.append(dir_row(d, contents, summarized=len(children) > max_listed))
    hidden = tuple(row["path"] + "/" for row in rows if row["summarized"])
    kept = [row for row in rows if not hidden or not row["path"].startswith(hidden)]
    return sorted(kept, key=lambda row: row["path"])


def parent_of(path: str) -> str:
    return path.rpartition("/")[0]


def file_row(entry: Entry) -> dict:
    return {
        "path": entry.path,
        "is_dir": False,
        "size_bytes": entry.size_bytes,
        "modified": entry.modified,
        "file_count": 1,
        "summarized": False,
    }


def dir_row(entry: Entry, contents: list[Entry], summarized: bool) -> dict:
    return {
        "path": entry.path,
        "is_dir": True,
        "size_bytes": sum(f.size_bytes for f in contents),
        "modified": entry.modified,
        "file_count": len(contents),
        "summarized": summarized,
    }


def build_listing(release: str, base_url: str, entries: list[Entry], crawled_at: str) -> dict:
    return {
        "release": release,
        "base_url": base_url,
        "crawled_at": crawled_at,
        "max_listed_entries": MAX_LISTED_ENTRIES,
        "entries": summarize(entries),
    }


def write_listing(out_dir: Path, listing: dict) -> Path:
    target = out_dir / listing["release"] / "files.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    # Write then rename so the API never serves a half-written file.
    partial = target.with_suffix(".json.partial")
    partial.write_text(json.dumps(listing, indent=1))
    partial.replace(target)
    return target


def make_client() -> httpx.AsyncClient:
    # Thousands of requests queue for the 8 connections, so the pool wait has no timeout.
    return httpx.AsyncClient(
        limits=httpx.Limits(max_connections=MAX_CONNECTIONS),
        timeout=httpx.Timeout(60, pool=None),
    )


async def read_listing(client: httpx.AsyncClient, release: str) -> dict:
    base_url = f"{FTP_ROOT}{release}/"
    entries = await crawl(client, base_url)
    crawled_at = datetime.now(UTC).isoformat(timespec="seconds")
    return build_listing(release, base_url, entries, crawled_at)


async def crawl_releases(releases: list[str] | None, out_dir: Path) -> None:
    async with make_client() as client:
        for release in releases or await read_releases(client):
            listing = await read_listing(client, release)
            target = write_listing(out_dir, listing)
            print(f"{release}: {len(listing['entries'])} listed entries, wrote {target}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--release", action="append", help="release directory (default: all)")
    parser.add_argument("--out", type=Path, default=Path("../data"), help="data directory")
    args = parser.parse_args()
    asyncio.run(crawl_releases(args.release, args.out))


if __name__ == "__main__":
    main()
