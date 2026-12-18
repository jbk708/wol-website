import json
import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from wol_website.app import app

FILES_JSON = Path(__file__).parent / "fixtures" / "files.json"

client = TestClient(app)


@pytest.fixture
def data_dir(tmp_path, monkeypatch):
    monkeypatch.setenv("WOL_DATA_DIR", str(tmp_path))
    return tmp_path


def add_release(data_dir: Path, name: str, date: str = "2026-09-14", version: str = "3") -> None:
    (data_dir / name).mkdir()
    shutil.copy(FILES_JSON, data_dir / name / "files.json")
    manifest = {"date": date, "version": version}
    (data_dir / name / "manifest.json").write_text(json.dumps(manifest))


def test_releases_lists_releases_oldest_first(data_dir):
    add_release(data_dir, "wol3_rc5_ftp", "2026-12-01")
    add_release(data_dir, "wol3_rc4_ftp", "2026-09-14")
    (data_dir / "notes.txt").write_text("not a release")
    (data_dir / "settings").mkdir()
    assert client.get("/api/releases").json() == {"releases": ["wol3_rc4_ftp", "wol3_rc5_ftp"]}


def test_releases_sort_rc10_after_rc4(data_dir):
    add_release(data_dir, "wol3_rc10_ftp", version="3.0.0-rc.10")
    add_release(data_dir, "wol3_rc4_ftp", version="3.0.0-rc.4")
    assert client.get("/api/releases").json() == {"releases": ["wol3_rc4_ftp", "wol3_rc10_ftp"]}


def test_releases_sort_by_date_before_version(data_dir):
    add_release(data_dir, "wol3_rc10_ftp", "2026-01-01", "3.0.0-rc.10")
    add_release(data_dir, "wol3_rc4_ftp", "2026-09-14", "3.0.0-rc.4")
    assert client.get("/api/releases").json() == {"releases": ["wol3_rc10_ftp", "wol3_rc4_ftp"]}


def test_releases_is_empty_without_data_dir(tmp_path, monkeypatch):
    monkeypatch.setenv("WOL_DATA_DIR", str(tmp_path / "missing"))
    assert client.get("/api/releases").json() == {"releases": []}


def test_release_files_serves_files_json(data_dir):
    add_release(data_dir, "wol3_rc4_ftp")
    response = client.get("/api/releases/wol3_rc4_ftp/files")
    assert response.status_code == 200
    assert response.json()["entries"][1]["path"] == "genomes/all.fna.xz"


def test_release_files_404_for_unknown_release(data_dir):
    assert client.get("/api/releases/wol3_rc9_ftp/files").status_code == 404


def test_release_files_404_without_files_json(data_dir):
    add_release(data_dir, "wol3_rc4_ftp")
    (data_dir / "wol3_rc4_ftp" / "files.json").unlink()
    assert client.get("/api/releases/wol3_rc4_ftp/files").status_code == 404


def test_release_files_rejects_parent_directory(data_dir):
    shutil.copy(FILES_JSON, data_dir / "files.json")
    assert client.get("/api/releases/%2E%2E/files").status_code == 404
