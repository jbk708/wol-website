import json
from pathlib import Path

import pytest
from conftest import signed_in_client
from fastapi.testclient import TestClient

from wol_website.app import app
from wol_website.ingest import create_release_dir

pytestmark = pytest.mark.usefixtures("oauth_env")

FIXTURE_RELEASE = Path(__file__).parent / "fixtures" / "wol3_test_ftp"
OLD_VERSION = "20260101T000000000000Z--jbk708"
HOME = "---\ntitle: Home\n---\n\n# Home\n\nHello.\n"

ADMIN_REQUESTS = {
    ("GET", "/api/admin/pages/{path}"): ("GET", "/api/admin/pages/home", None),
    ("PUT", "/api/admin/pages/{path}"): ("PUT", "/api/admin/pages/home", {"text": HOME}),
    ("POST", "/api/admin/preview"): ("POST", "/api/admin/preview", {"text": HOME}),
    ("GET", "/api/admin/history"): ("GET", "/api/admin/history?path=home", None),
    ("POST", "/api/admin/history/restore"): (
        "POST",
        "/api/admin/history/restore",
        {"path": "home", "version": OLD_VERSION},
    ),
    ("PUT", "/api/admin/announcement"): ("PUT", "/api/admin/announcement", {"text": "Hi"}),
    ("GET", "/api/admin/release"): ("GET", "/api/admin/release", None),
    ("PUT", "/api/admin/release"): ("PUT", "/api/admin/release", {"release": None}),
    ("GET", "/api/admin/release-status"): ("GET", "/api/admin/release-status", None),
}


@pytest.fixture
def content(site_dirs: Path) -> Path:
    root = site_dirs / "content"
    (root / "home.md").write_text(HOME)
    (root / "manuals").mkdir()
    (root / "manuals" / "alignment.md").write_text("---\ntitle: Align\norder: 1\n---\n\nAlign.\n")
    (root / ".history" / "home").mkdir(parents=True)
    (root / ".history" / "home" / f"{OLD_VERSION}.md").write_text(HOME)
    (site_dirs / "secret.md").write_text("---\ntitle: Secret\n---\n")
    return root


@pytest.fixture
def admin() -> TestClient:
    return signed_in_client("jbk708")


def send(client: TestClient, method: str, url: str, body: dict | None):
    return client.request(method, url, json=body)


def test_every_admin_route_is_in_the_authorization_table():
    routes = {
        (method.upper(), path)
        for path, operations in app.openapi()["paths"].items()
        if path.startswith("/api/admin")
        for method in operations
    }
    assert routes == set(ADMIN_REQUESTS)


@pytest.mark.usefixtures("content")
@pytest.mark.parametrize("request_args", ADMIN_REQUESTS.values(), ids=str)
def test_admin_routes_need_a_session(request_args):
    assert send(TestClient(app), *request_args).status_code == 401


@pytest.mark.usefixtures("content")
@pytest.mark.parametrize("request_args", ADMIN_REQUESTS.values(), ids=str)
def test_admin_routes_reject_non_admins(request_args):
    assert send(signed_in_client("someone-else"), *request_args).status_code == 403


@pytest.mark.usefixtures("content")
@pytest.mark.parametrize("request_args", ADMIN_REQUESTS.values(), ids=str)
def test_admin_routes_allow_admins(admin, request_args):
    assert send(admin, *request_args).status_code in {200, 204}


@pytest.mark.usefixtures("content")
@pytest.mark.parametrize(
    "request_args",
    [args for args in ADMIN_REQUESTS.values() if args[0] != "GET"],
    ids=str,
)
@pytest.mark.parametrize("token", [None, "wrong-token"])
def test_admin_writes_need_the_csrf_header(admin, request_args, token):
    del admin.headers["X-CSRF-Token"]
    headers = {"X-CSRF-Token": token} if token else {}
    method, url, body = request_args
    response = admin.request(method, url, json=body, headers=headers)
    assert response.status_code == 403
    assert "X-CSRF-Token" in response.json()["detail"]


def test_read_page_returns_the_raw_text(admin, content):
    assert admin.get("/api/admin/pages/home").json() == {"path": "home", "text": HOME}


@pytest.mark.parametrize(
    "path", ["..%2Fsecret", "manuals%2F..%2F..%2Fsecret", ".history%2Fhome", "Home", "home.md"]
)
def test_page_paths_cannot_leave_the_content_dir(admin, content, path):
    assert admin.get(f"/api/admin/pages/{path}").status_code == 404
    response = admin.put(f"/api/admin/pages/{path}", json={"text": HOME})
    assert response.status_code == 422
    assert not (content.parent / "secret.md").read_text().endswith("Hello.\n")


def test_save_creates_a_new_page(admin, content):
    text = "---\ntitle: New manual\norder: 3\n---\n\n# New\n"
    assert admin.put("/api/admin/pages/manuals/new-tool", json={"text": text}).status_code == 204
    assert (content / "manuals" / "new-tool.md").read_text() == text
    assert admin.get("/api/admin/history?path=manuals/new-tool").json() == {"versions": []}
    assert TestClient(app).get("/api/content/manuals/new-tool").json()["title"] == "New manual"


@pytest.mark.parametrize(
    ("text", "message"),
    [
        ("# No front matter\n", "Start the page with front matter"),
        ("---\ndescription: x\n---\n", "Add a title"),
        ("---\ntitle: ''\n---\n", "Add a title"),
        ("---\ntitle: [a\n---\n", "not valid YAML"),
        ("---\n- a list\n---\n", "Add a title"),
        ("---\ntitle: A\norder: first\n---\n", "whole number"),
        ("---\ntitle: A\ndescription: [x]\n---\n", "must be text"),
    ],
)
def test_save_checks_the_front_matter(admin, content, text, message):
    response = admin.put("/api/admin/pages/home", json={"text": text})
    assert response.status_code == 422
    assert message in response.json()["detail"]
    assert (content / "home.md").read_text() == HOME


def test_save_keeps_the_old_text_in_history_and_restore_brings_it_back(admin, content):
    new_text = HOME.replace("Hello.", "Changed.")
    assert admin.put("/api/admin/pages/home", json={"text": new_text}).status_code == 204
    assert (content / "home.md").read_text() == new_text

    versions = admin.get("/api/admin/history?path=home").json()["versions"]
    assert len(versions) == 2
    assert versions[1]["version"] == OLD_VERSION
    assert versions[0]["replaced_by"] == "jbk708"
    assert versions[0]["replaced_at"].endswith("+00:00")
    assert (content / ".history" / "home" / f"{versions[0]['version']}.md").read_text() == HOME

    response = admin.post(
        "/api/admin/history/restore", json={"path": "home", "version": versions[0]["version"]}
    )
    assert response.status_code == 204
    assert (content / "home.md").read_text() == HOME
    versions = admin.get("/api/admin/history?path=home").json()["versions"]
    assert len(versions) == 3
    assert (content / ".history" / "home" / f"{versions[0]['version']}.md").read_text() == new_text


def test_history_is_never_served_as_content(admin, content):
    admin.put("/api/admin/pages/home", json={"text": HOME.replace("Hello.", "Changed.")})
    version = admin.get("/api/admin/history?path=home").json()["versions"][0]["version"]
    public = TestClient(app)
    assert public.get(f"/api/content/.history/home/{version}").status_code == 404
    assert [page["path"] for page in public.get("/api/content").json()["pages"]] == [
        "home",
        "manuals/alignment",
    ]


@pytest.mark.parametrize(
    "body",
    [
        {"path": "home", "version": "../../secret"},
        {"path": "../secret", "version": OLD_VERSION},
        {"path": "home", "version": "20260101T000000000000Z--nobody"},
    ],
)
def test_restore_rejects_unknown_versions(admin, content, body):
    assert admin.post("/api/admin/history/restore", json=body).status_code == 404


def test_history_of_a_missing_page_is_404(admin, content):
    assert admin.get("/api/admin/history?path=nope").status_code == 404


def test_preview_uses_the_server_renderer(admin):
    text = "---\ntitle: T\n---\n\n## Part 1\n\n<script>alert(1)</script>\n"
    preview = admin.post("/api/admin/preview", json={"text": text}).json()
    assert preview["title"] == "T"
    assert '<h2 id="part-1">Part 1</h2>' in preview["html"]
    assert "<script" not in preview["html"]


def test_announcement_is_set_rendered_safely_and_cleared(admin, site_dirs):
    public = TestClient(app)
    assert public.get("/api/announcement").json() == {"text": "", "html": ""}
    text = "**Down** on Friday. See [status](/about). <script>x</script> [x](javascript:alert(1))"
    assert admin.put("/api/admin/announcement", json={"text": text}).status_code == 204
    announcement = public.get("/api/announcement").json()
    assert announcement["text"] == text
    assert announcement["html"].startswith("<strong>Down</strong> on Friday.")
    assert '<a href="/about">status</a>' in announcement["html"]
    assert "<script>" not in announcement["html"]
    assert 'href="javascript' not in announcement["html"]
    assert admin.put("/api/admin/announcement", json={"text": "  "}).status_code == 204
    assert public.get("/api/announcement").json() == {"text": "", "html": ""}


def test_announcement_has_a_length_limit(admin, site_dirs):
    assert admin.put("/api/admin/announcement", json={"text": "x" * 1001}).status_code == 422


def make_release(data: Path, name: str, date: str) -> None:
    create_release_dir(FIXTURE_RELEASE, f"https://ftp.example.org/wol3/{name}/", data / name)
    manifest_file = data / name / "manifest.json"
    manifest = json.loads(manifest_file.read_text())
    manifest_file.write_text(json.dumps(manifest | {"date": date}))


@pytest.fixture
def releases(site_dirs: Path) -> Path:
    data = site_dirs / "data"
    make_release(data, "wol3_rc4_ftp", "2026-01-01")
    make_release(data, "wol3_rc5_ftp", "2026-06-01")
    return data


def test_pin_changes_the_served_release_without_a_restart(admin, releases):
    public = TestClient(app)
    assert public.get("/api/release").json()["name"] == "wol3_rc5_ftp"
    assert public.get("/api/release").json()["pinned"] is False
    assert admin.get("/api/admin/release").json() == {
        "pinned": None,
        "live": "wol3_rc5_ftp",
        "releases": ["wol3_rc4_ftp", "wol3_rc5_ftp"],
    }

    assert admin.put("/api/admin/release", json={"release": "wol3_rc4_ftp"}).status_code == 204
    release = public.get("/api/release").json()
    assert release["name"] == "wol3_rc4_ftp"
    assert release["pinned"] is True
    assert (
        public.get("/api/genomes/G000005825")
        .json()["links"]["release_files"][0]["url"]
        .startswith("https://ftp.example.org/wol3/wol3_rc4_ftp/")
    )
    assert public.get("/api/taxonomy").status_code == 200
    assert json.loads((releases / "settings.json").read_text())["pinned_release"] == (
        "wol3_rc4_ftp"
    )

    assert admin.put("/api/admin/release", json={"release": None}).status_code == 204
    assert public.get("/api/release").json()["name"] == "wol3_rc5_ftp"


def test_a_new_release_is_served_without_a_restart(releases):
    public = TestClient(app)
    assert public.get("/api/release").json()["name"] == "wol3_rc5_ftp"
    make_release(releases, "wol3_rc6_ftp", "2026-09-01")
    assert public.get("/api/release").json()["name"] == "wol3_rc6_ftp"


def test_pin_rejects_an_unknown_release(admin, releases):
    response = admin.put("/api/admin/release", json={"release": "../wol3_rc4_ftp"})
    assert response.status_code == 422
    assert not (releases / "settings.json").exists()


def test_a_pin_to_a_deleted_release_serves_the_newest(admin, releases):
    admin.put("/api/admin/release", json={"release": "wol3_rc4_ftp"})
    (releases / "wol3_rc4_ftp" / "manifest.json").unlink()
    assert TestClient(app).get("/api/release").json()["name"] == "wol3_rc5_ftp"


def test_release_status_is_empty_before_the_first_check(admin, site_dirs):
    assert admin.get("/api/admin/release-status").json() == {
        "checked_at": None,
        "error": None,
        "releases": {},
    }


def test_release_status_returns_the_state_file(admin, site_dirs):
    state = {
        "checked_at": "2026-12-18T06:00:00+00:00",
        "error": None,
        "releases": {"wol3_rc4_ftp": {"error": "HTTPStatusError: 500", "failed_at": "x"}},
    }
    (site_dirs / "data" / "release_state.json").write_text(json.dumps(state))
    assert admin.get("/api/admin/release-status").json() == state
