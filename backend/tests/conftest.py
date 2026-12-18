import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from wol_website.app import app
from wol_website.auth import SESSION_COOKIE, read_oauth_config, session_serializer
from wol_website.ingest import create_release_dir

FIXTURES = Path(__file__).parent / "fixtures"
SOURCE_URL = "https://ftp.example.org/wol3/wol3_test_ftp/"

PAGES = {
    "home.md": "---\ntitle: Web of Life 3\ndescription: WoL3 home.\n---\n\n# Web of Life 3\n",
    "about.md": "---\ntitle: About WoL3\ndescription: About.\n---\n\n# About WoL3\n",
    "manuals/index.md": "---\ntitle: Manuals\ndescription: Guides.\n---\n\n# Manuals\n",
    "manuals/alignment.md": (
        "---\ntitle: Align reads\ndescription: Align reads to WoL3.\norder: 1\n---\n\n"
        "# Align reads\n\n<!-- TODO: check\nthis step -->\nRun `bowtie2` & wait.\n"
    ),
}


@pytest.fixture(scope="session")
def release_data(tmp_path_factory: pytest.TempPathFactory) -> Path:
    data = tmp_path_factory.mktemp("data")
    create_release_dir(FIXTURES / "wol3_test_ftp", SOURCE_URL, data / "wol3_test_ftp")
    shutil.copy(FIXTURES / "files.json", data / "wol3_test_ftp" / "files.json")
    return data


@pytest.fixture
def site(release_data: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Points the app at the fixture release and a small content directory."""
    for name, text in PAGES.items():
        (tmp_path / "content" / name).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / "content" / name).write_text(text)
    monkeypatch.setenv("WOL_DATA_DIR", str(release_data))
    monkeypatch.setenv("WOL_CONTENT_DIR", str(tmp_path / "content"))
    monkeypatch.setenv("WOL_SITE_URL", "https://wol.example.org/")
    return tmp_path


SESSION_SECRET = "s" * 32
CSRF_TOKEN = "csrf-token-for-tests"


@pytest.fixture
def oauth_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GITHUB_CLIENT_ID", "test-client-id")
    monkeypatch.setenv("GITHUB_CLIENT_SECRET", "test-client-secret")
    monkeypatch.setenv("WOL_SESSION_SECRET", SESSION_SECRET)
    monkeypatch.setenv("WOL_ADMINS", "jbk708, Sherlyn99")


@pytest.fixture
def site_dirs(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setenv("WOL_CONTENT_DIR", str(tmp_path / "content"))
    monkeypatch.setenv("WOL_DATA_DIR", str(tmp_path / "data"))
    (tmp_path / "content").mkdir()
    (tmp_path / "data").mkdir()
    return tmp_path


def session_cookie(login: str, csrf: str = CSRF_TOKEN) -> str:
    return session_serializer(read_oauth_config()).dumps({"login": login, "csrf": csrf})


def signed_in_client(login: str) -> TestClient:
    client = TestClient(app)
    client.cookies.set(SESSION_COOKIE, session_cookie(login))
    client.headers["X-CSRF-Token"] = CSRF_TOKEN
    return client
