import asyncio
import json
from pathlib import Path

import httpx

from wol_website.ftp_listing import (
    Entry,
    build_listing,
    crawl,
    parse_index,
    parse_releases,
    read_releases,
    summarize,
    write_listing,
)

FIXTURES = Path(__file__).parent / "fixtures" / "ftp"
ROOT = "https://ftp.example.org/wol3/"
PAGES = {
    ROOT: "root.html",
    f"{ROOT}wol3_rc4_ftp/": "release.html",
    f"{ROOT}wol3_rc4_ftp/genomes/": "genomes.html",
}
SIZES = {
    f"{ROOT}wol3_rc4_ftp/README.md": 10260,
    f"{ROOT}wol3_rc4_ftp/genomes/all.fna.xz": 225_000_000_000,
    f"{ROOT}wol3_rc4_ftp/genomes/genome%20list.txt": 2_156_682,
}


def fake_ftp(request: httpx.Request) -> httpx.Response:
    url = str(request.url)
    if request.method == "HEAD":
        return httpx.Response(200, headers={"content-length": str(SIZES[url])})
    return httpx.Response(200, text=(FIXTURES / PAGES[url]).read_text())


def run_with_fake_ftp(make_coroutine):
    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(fake_ftp)) as client:
            return await make_coroutine(client)

    return asyncio.run(run())


def test_parse_index_skips_parent_and_sort_links():
    links = parse_index((FIXTURES / "release.html").read_text())
    assert [(link.name, link.is_dir, link.modified) for link in links] == [
        ("README.md", False, "2026-10-05 16:41"),
        ("genomes", True, "2026-09-10 02:14"),
    ]


def test_parse_index_decodes_names_but_keeps_href():
    [_, link] = parse_index((FIXTURES / "genomes.html").read_text())
    assert link.name == "genome list.txt"
    assert link.href == "genome%20list.txt"


def test_parse_releases_lists_root_directories():
    assert parse_releases((FIXTURES / "root.html").read_text()) == ["wol3_rc4_ftp", "wol3_rc5_ftp"]


def test_read_releases_fetches_root():
    assert run_with_fake_ftp(lambda c: read_releases(c, ROOT)) == ["wol3_rc4_ftp", "wol3_rc5_ftp"]


def test_crawl_lists_every_entry_with_exact_file_sizes():
    entries = run_with_fake_ftp(lambda c: crawl(c, f"{ROOT}wol3_rc4_ftp/"))
    assert sorted(entries, key=lambda e: e.path) == [
        Entry("README.md", False, 10260, "2026-10-05 16:41"),
        Entry("genomes", True, 0, "2026-09-10 02:14"),
        Entry("genomes/all.fna.xz", False, 225_000_000_000, "2026-09-10 02:14"),
        Entry("genomes/genome list.txt", False, 2_156_682, "2026-09-08 09:38"),
    ]


def test_summarize_adds_directory_totals():
    entries = [
        Entry("genomes", True, 0, "d0"),
        Entry("genomes/a.xz", False, 5, "d1"),
        Entry("genomes/b.txt", False, 7, "d2"),
    ]
    [genomes, *_] = summarize(entries)
    assert genomes == {
        "path": "genomes",
        "is_dir": True,
        "size_bytes": 12,
        "modified": "d0",
        "file_count": 2,
        "summarized": False,
    }


def test_summarize_collapses_directories_with_too_many_entries():
    buckets = [Entry(f"db/bt2/bucket_{i}", True, 0, "d") for i in range(3)]
    files = [Entry(f"db/bt2/bucket_{i}/index.1.bt2", False, 10, "d") for i in range(3)]
    entries = [Entry("db", True, 0, "d"), Entry("db/bt2", True, 0, "d"), *buckets, *files]
    rows = summarize(entries, max_listed=2)
    assert [(r["path"], r["file_count"], r["size_bytes"], r["summarized"]) for r in rows] == [
        ("db", 3, 30, False),
        ("db/bt2", 3, 30, True),
    ]


def test_write_listing_saves_files_json(tmp_path):
    entries = [Entry("version.txt", False, 71, "d")]
    listing = build_listing("wol3_rc4_ftp", f"{ROOT}wol3_rc4_ftp/", entries, "2026-12-18")
    target = write_listing(tmp_path, listing)
    assert target == tmp_path / "wol3_rc4_ftp" / "files.json"
    saved = json.loads(target.read_text())
    assert saved["base_url"] == f"{ROOT}wol3_rc4_ftp/"
    assert saved["entries"][0]["path"] == "version.txt"
    assert list(target.parent.iterdir()) == [target]
