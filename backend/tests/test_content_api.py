import pytest
from fastapi.testclient import TestClient

from wol_website.app import app

client = TestClient(app)

MANUAL = """---
title: Align reads
description: Align reads to WoL3.
order: 2
---

# Align reads

<!-- TODO: verify this step -->

## Part 1: Prepare

### Step 1. Install `bowtie2`

```bash
conda install bowtie2
```

| Tool | Use |
|---|---|
| Bowtie2 | short reads |

<script>alert(1)</script>

See [Part 1](#part-1-prepare).
"""


@pytest.fixture
def content(tmp_path, monkeypatch):
    monkeypatch.setenv("WOL_CONTENT_DIR", str(tmp_path))
    (tmp_path / "manuals").mkdir()
    (tmp_path / "manuals" / "alignment.md").write_text(MANUAL)
    (tmp_path / "home.md").write_text("---\ntitle: Home\ndescription: Start here.\n---\n\nHi.\n")
    (tmp_path / "secret.txt").write_text("not markdown")
    return tmp_path


def test_list_pages_returns_front_matter_sorted_by_order(content):
    assert client.get("/api/content").json() == {
        "pages": [
            {"path": "home", "title": "Home", "description": "Start here.", "order": 0},
            {
                "path": "manuals/alignment",
                "title": "Align reads",
                "description": "Align reads to WoL3.",
                "order": 2,
            },
        ]
    }


def test_page_returns_front_matter_and_html(content):
    page = client.get("/api/content/manuals/alignment").json()
    assert page["title"] == "Align reads"
    assert page["description"] == "Align reads to WoL3."
    assert "---" not in page["html"]
    assert '<h2 id="part-1-prepare">Part 1: Prepare</h2>' in page["html"]
    assert "<table>" in page["html"]
    assert '<a href="#part-1-prepare">' in page["html"]


def test_page_wraps_code_blocks(content):
    html = client.get("/api/content/manuals/alignment").json()["html"]
    assert '<div class="code-block"><pre><code class="language-bash">' in html


def test_page_drops_comments_and_raw_html(content):
    html = client.get("/api/content/manuals/alignment").json()["html"]
    assert "TODO" not in html
    assert "<!--" not in html
    assert "script" not in html


def test_page_toc_lists_h2_and_h3(content):
    assert client.get("/api/content/manuals/alignment").json()["toc"] == [
        {"level": 2, "id": "part-1-prepare", "text": "Part 1: Prepare"},
        {"level": 3, "id": "step-1-install-bowtie2", "text": "Step 1. Install bowtie2"},
    ]


def test_unknown_page_is_404(content):
    assert client.get("/api/content/manuals/nope").status_code == 404


@pytest.mark.parametrize("path", ["secret.txt", "secret", "..%2Fsecret", "manuals/..%2F..%2Fetc"])
def test_non_markdown_and_traversal_are_404(content, path):
    assert client.get(f"/api/content/{path}").status_code == 404


def test_traversal_outside_content_dir_is_404(content, tmp_path_factory):
    outside = tmp_path_factory.mktemp("outside")
    (outside / "leak.md").write_text("# Leak")
    path = f"..%2F{outside.name}%2Fleak"
    assert client.get(f"/api/content/{path}").status_code == 404
