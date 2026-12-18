import json
import re
import shutil
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from wol_website import crawlers
from wol_website.frontend_files import FrontendMiddleware

INDEX_HTML = Path(__file__).resolve().parents[2] / "frontend" / "index.html"


@pytest.fixture
def client(site: Path) -> TestClient:
    static = site / "static"
    static.mkdir()
    shutil.copy(INDEX_HTML, static / "index.html")
    app = FastAPI()
    app.include_router(crawlers.router)
    app.add_middleware(FrontendMiddleware, directory=static)
    return TestClient(app)


def head_value(html: str, pattern: str) -> str:
    match = re.search(pattern, html, re.DOTALL)
    assert match, pattern
    return match.group(1)


def json_script(html: str, attributes: str) -> dict:
    return json.loads(head_value(html, f"<script {re.escape(attributes)}>(.*?)</script>"))


def test_content_page_has_meta_and_rendered_html(client):
    response = client.get("/manuals/alignment")
    assert response.status_code == 200
    html = response.text
    assert "<title>Align reads - Web of Life 3</title>" in html
    assert '<meta name="description" content="Align reads to WoL3." />' in html
    assert '<link rel="canonical" href="https://wol.example.org/manuals/alignment" />' in html
    assert '<meta property="og:title" content="Align reads - Web of Life 3" />' in html
    root = head_value(html, r'<div id="root">(.*)</div>\s*<script')
    assert '<h1 id="align-reads">Align reads</h1>' in root
    assert "TODO" not in html
    initial = json_script(html, 'type="application/json" id="initial-page"')
    assert initial["path"] == "manuals/alignment"
    assert initial["page"]["title"] == "Align reads"


def test_home_and_downloads_have_dataset_json_ld(client):
    for path in ["/", "/downloads"]:
        dataset = json_script(client.get(path).text, 'type="application/ld+json"')
        assert dataset["@type"] == "Dataset"
        assert dataset["version"] == "3.0.0-rc.4"
        assert dataset["dateModified"] == "2026-09-14"
        assert dataset["url"] == "https://wol.example.org/"
        assert "license" not in dataset
        downloads = {d["name"]: d for d in dataset["distribution"]}
        assert downloads["genomes/all.fna.xz"] == {
            "@type": "DataDownload",
            "name": "genomes/all.fna.xz",
            "contentUrl": "https://ftp.example.org/wol3/wol3_test_ftp/genomes/all.fna.xz",
            "encodingFormat": "application/x-xz",
            "contentSize": "300 B",
        }
    downloads_page = client.get("/downloads").text
    assert "<title>Downloads - Web of Life 3</title>" in downloads_page
    assert "<title>Web of Life 3</title>" in client.get("/").text


def test_genome_page_has_summary(client):
    html = client.get("/genomes/G000006745").text
    assert "<title>G000006745 - Web of Life 3</title>" in html
    assert "Vibrio cholerae O1 biovar El Tor str. N16961" in html
    assert '<a href="/taxonomy/species/Vibrio%20cholerae">Vibrio cholerae</a>' in html
    assert '<link rel="canonical" href="https://wol.example.org/genomes/G000006745" />' in html


def test_taxon_page_has_summary(client):
    html = client.get("/taxonomy/genus/Vibrio").text
    assert "<title>Vibrio (genus) - Web of Life 3</title>" in html
    assert "The genus Vibrio has" in html
    assert "Lineage: Bacteria; Pseudomonadota" in html
    assert '<link rel="canonical" href="https://wol.example.org/taxonomy/genus/Vibrio" />' in html


@pytest.mark.parametrize("path", ["/genomes/G999999999", "/taxonomy/genus/Nope"])
def test_unknown_genome_or_taxon_is_404(client, path):
    response = client.get(path)
    assert response.status_code == 404
    assert '<div id="root">' in response.text


def test_other_routes_get_the_plain_index(client):
    assert client.get("/genomes").text == INDEX_HTML.read_text()


def test_crawler_paths_pass_through_the_frontend(client):
    assert client.get("/robots.txt").text.startswith("# Web of Life 3")
    assert client.get("/manuals/alignment.md").text.startswith("# Align reads")
