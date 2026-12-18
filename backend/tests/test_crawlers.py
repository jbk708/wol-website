import xml.etree.ElementTree as ET

import pytest
from fastapi.testclient import TestClient

from wol_website.app import app

SITEMAP_NS = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
client = TestClient(app)


def test_robots_blocks_api_search_and_points_to_ftp(site):
    response = client.get("/robots.txt")
    assert response.status_code == 200
    lines = response.text.splitlines()
    for rule in [
        "Disallow: /api/",
        "Disallow: /genomes?",
        "Disallow: /admin",
        "Allow: /api/content/",
        "Allow: /api/taxonomy",
        "Sitemap: https://wol.example.org/sitemap.xml",
    ]:
        assert rule in lines
    assert not any(line.startswith("Allow: /api/genomes/e") for line in lines)
    assert "https://wol.example.org/llms.txt" in response.text
    assert "https://ftp.microbio.me/wol3/" in response.text


def test_llms_txt_follows_the_convention(site):
    response = client.get("/llms.txt")
    assert response.status_code == 200
    text = response.text
    assert text.startswith("# Web of Life 3 (WoL3)\n\n> ")
    assert "19 bacterial and archaeal genomes" in text
    assert "version 3.0.0-rc.4 (release `wol3_rc4`, 2026-09-14)" in text
    assert "`G000005825`" in text
    assert "wget https://ftp.example.org/wol3/wol3_test_ftp/metadata/metadata.txt" in text
    assert "lftp -c" in text
    assert (
        "- [genomes/all.fna.xz](https://ftp.microbio.me/wol3/wol3_rc4_ftp/genomes/all.fna.xz):"
        " 300 B" in text
    )
    assert (
        "- [Align reads](https://wol.example.org/manuals/alignment.md): Align reads to WoL3."
        in text
    )
    assert "https://wol.example.org/api/docs" in text


def test_llms_txt_links_the_ftp_without_a_file_listing(site, release_data):
    (release_data / "wol3_test_ftp" / "files.json").rename(release_data / "files.json.bak")
    try:
        text = client.get("/llms.txt").text
    finally:
        (release_data / "files.json.bak").rename(release_data / "wol3_test_ftp" / "files.json")
    assert "- [FTP release](https://ftp.example.org/wol3/wol3_test_ftp/)" in text


def test_llms_full_adds_every_page_as_markdown(site):
    text = client.get("/llms-full.txt").text
    assert text.startswith(client.get("/llms.txt").text)
    assert "Source: https://wol.example.org/manuals/alignment\n\n# Align reads" in text
    assert "Source: https://wol.example.org/\n\n# Web of Life 3" in text
    assert "TODO" not in text


def test_page_markdown_drops_front_matter_and_comments(site):
    response = client.get("/manuals/alignment.md")
    assert response.status_code == 200
    assert response.headers["content-type"] == "text/markdown; charset=utf-8"
    assert response.text == "# Align reads\n\nRun `bowtie2` & wait.\n"


@pytest.mark.parametrize("path", ["/nope.md", "/../pyproject.md"])
def test_unknown_page_markdown_is_404(site, path):
    assert client.get(path).status_code == 404


def test_sitemap_index_lists_sitemaps(site, monkeypatch):
    monkeypatch.setattr("wol_website.crawlers.SITEMAP_LIMIT", 20)
    response = client.get("/sitemap.xml")
    assert response.headers["content-type"] == "application/xml"
    root = ET.fromstring(response.content)
    assert root.tag == f"{SITEMAP_NS}sitemapindex"
    locs = [loc.text for loc in root.iter(f"{SITEMAP_NS}loc")]
    assert locs[0] == "https://wol.example.org/sitemaps/1.xml"
    urls = [
        loc.text
        for n in range(1, len(locs) + 1)
        for loc in ET.fromstring(client.get(f"/sitemaps/{n}.xml").content).iter(f"{SITEMAP_NS}loc")
    ]
    assert len(urls) == len(set(urls))
    assert len(urls) > 20 * (len(locs) - 1)
    assert client.get(f"/sitemaps/{len(locs) + 1}.xml").status_code == 404
    assert client.get("/sitemaps/0.xml").status_code == 404


def test_sitemap_has_content_taxon_and_genome_pages(site):
    root = ET.fromstring(client.get("/sitemaps/1.xml").content)
    urls = [loc.text for loc in root.iter(f"{SITEMAP_NS}loc")]
    for url in [
        "https://wol.example.org/",
        "https://wol.example.org/about",
        "https://wol.example.org/manuals",
        "https://wol.example.org/manuals/alignment",
        "https://wol.example.org/downloads",
        "https://wol.example.org/taxonomy/domain/Bacteria",
        "https://wol.example.org/taxonomy/genus/Vibrio",
        "https://wol.example.org/taxonomy/species/Vibrio%20cholerae",
        "https://wol.example.org/genomes/G000006745",
    ]:
        assert url in urls
    taxa = client.get("/api/taxonomy").json()["genome_count"]
    assert sum("/genomes/G" in url for url in urls) == taxa
