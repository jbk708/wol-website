from http.cookies import SimpleCookie
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from conftest import CSRF_TOKEN, session_cookie
from fastapi.testclient import TestClient

from wol_website.app import app
from wol_website.auth import (
    GITHUB_TOKEN_URL,
    GITHUB_USER_URL,
    SESSION_COOKIE,
    STATE_COOKIE,
    github_client,
)

pytestmark = pytest.mark.usefixtures("oauth_env", "site_dirs")


def parse_cookies(response: httpx.Response) -> dict[str, dict]:
    cookies = {}
    for header in response.headers.get_list("set-cookie"):
        cookie = SimpleCookie(header)
        for name, morsel in cookie.items():
            attrs = {key: value for key, value in morsel.items() if value}
            cookies[name] = {"value": morsel.value, **attrs}
    return cookies


def fake_github(login: str, requests: list[httpx.Request]) -> httpx.Client:
    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if str(request.url) == GITHUB_TOKEN_URL:
            body = parse_qs(request.content.decode())
            if body["code"] != ["good-code"] or body["client_secret"] != ["test-client-secret"]:
                return httpx.Response(200, json={"error": "bad_verification_code"})
            return httpx.Response(200, json={"access_token": "gho_test", "token_type": "bearer"})
        if str(request.url) == GITHUB_USER_URL:
            assert request.headers["Authorization"] == "Bearer gho_test"
            return httpx.Response(200, json={"login": login, "id": 1})
        return httpx.Response(404)

    return httpx.Client(transport=httpx.MockTransport(handle))


@pytest.fixture
def github_requests():
    requests: list[httpx.Request] = []
    app.dependency_overrides[github_client] = lambda: fake_github("JBK708", requests)
    yield requests
    app.dependency_overrides.clear()


def start_login(client: TestClient) -> str:
    response = client.get("/api/auth/login", follow_redirects=False)
    assert response.status_code == 302
    location = urlparse(response.headers["location"])
    assert f"{location.scheme}://{location.netloc}{location.path}" == (
        "https://github.com/login/oauth/authorize"
    )
    query = parse_qs(location.query)
    assert query["client_id"] == ["test-client-id"]
    assert "scope" not in query
    return query["state"][0]


def test_login_sets_a_state_cookie_that_matches_the_redirect():
    client = TestClient(app)
    response = client.get("/api/auth/login", follow_redirects=False)
    state = parse_qs(urlparse(response.headers["location"]).query)["state"][0]
    cookie = parse_cookies(response)[STATE_COOKIE]
    assert cookie["value"] == state
    assert len(state) >= 40
    assert cookie["httponly"] is True
    assert cookie["secure"] is True
    assert cookie["samesite"] == "lax"
    assert cookie["path"] == "/api/auth"


def test_callback_signs_in_and_sets_a_safe_session_cookie(github_requests):
    client = TestClient(app, base_url="https://testserver")
    state = start_login(client)
    response = client.get(
        "/api/auth/callback", params={"code": "good-code", "state": state}, follow_redirects=False
    )
    assert response.status_code == 303
    assert response.headers["location"] == "/admin"
    cookie = parse_cookies(response)[SESSION_COOKIE]
    assert cookie["httponly"] is True
    assert cookie["secure"] is True
    assert cookie["samesite"] == "lax"
    assert cookie["path"] == "/"
    assert int(cookie["max-age"]) == 8 * 60 * 60
    assert "gho_test" not in response.headers.get("set-cookie", "")
    me = client.get("/api/auth/me").json()
    assert me["login"] == "JBK708"
    assert me["admin"] is True
    assert me["csrf_token"]
    assert [str(request.url) for request in github_requests] == [GITHUB_TOKEN_URL, GITHUB_USER_URL]


def test_secure_flag_can_be_turned_off_for_local_development(monkeypatch):
    monkeypatch.setenv("WOL_COOKIE_SECURE", "false")
    response = TestClient(app).get("/api/auth/login", follow_redirects=False)
    assert "secure" not in parse_cookies(response)[STATE_COOKIE]


def test_callback_rejects_a_state_mismatch(github_requests):
    client = TestClient(app, base_url="https://testserver")
    start_login(client)
    response = client.get(
        "/api/auth/callback",
        params={"code": "good-code", "state": "forged"},
        follow_redirects=False,
    )
    assert response.status_code == 400
    assert SESSION_COOKIE not in parse_cookies(response)
    assert github_requests == []


def test_callback_rejects_a_missing_state_cookie(github_requests):
    response = TestClient(app).get(
        "/api/auth/callback", params={"code": "good-code", "state": "x"}, follow_redirects=False
    )
    assert response.status_code == 400
    assert github_requests == []


def test_callback_rejects_a_bad_code(github_requests):
    client = TestClient(app, base_url="https://testserver")
    state = start_login(client)
    response = client.get(
        "/api/auth/callback", params={"code": "bad-code", "state": state}, follow_redirects=False
    )
    assert response.status_code == 400
    assert SESSION_COOKIE not in parse_cookies(response)


def test_me_without_a_session():
    response = TestClient(app).get("/api/auth/me")
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == {
        "login_enabled": True,
        "login": None,
        "admin": False,
        "csrf_token": None,
    }


def test_admin_names_compare_without_case():
    client = TestClient(app)
    client.cookies.set(SESSION_COOKIE, session_cookie("sherlyn99"))
    assert client.get("/api/auth/me").json()["admin"] is True


def test_non_admin_is_signed_in_but_not_admin():
    client = TestClient(app)
    client.cookies.set(SESSION_COOKIE, session_cookie("someone-else"))
    me = client.get("/api/auth/me").json()
    assert me["login"] == "someone-else"
    assert me["admin"] is False


def test_a_cookie_signed_with_another_secret_is_ignored(monkeypatch):
    cookie = session_cookie("jbk708")
    monkeypatch.setenv("WOL_SESSION_SECRET", "t" * 32)
    client = TestClient(app)
    client.cookies.set(SESSION_COOKIE, cookie)
    assert client.get("/api/auth/me").json()["login"] is None


def test_an_expired_session_is_ignored(monkeypatch):
    client = TestClient(app)
    client.cookies.set(SESSION_COOKIE, session_cookie("jbk708"))
    monkeypatch.setattr("wol_website.auth.SESSION_MAX_AGE", -1)
    assert client.get("/api/auth/me").json()["login"] is None


def test_logout_needs_the_csrf_header_and_clears_the_cookie():
    client = TestClient(app)
    client.cookies.set(SESSION_COOKIE, session_cookie("jbk708"))
    assert client.post("/api/auth/logout").status_code == 403
    response = client.post("/api/auth/logout", headers={"X-CSRF-Token": CSRF_TOKEN})
    assert response.status_code == 204
    cookie = parse_cookies(response)[SESSION_COOKIE]
    assert cookie["value"] == ""
    assert cookie["max-age"] == "0"


@pytest.mark.parametrize(
    "missing", ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "WOL_SESSION_SECRET"]
)
def test_login_is_off_without_oauth_settings(monkeypatch, missing):
    monkeypatch.delenv(missing)
    client = TestClient(app)
    response = client.get("/api/auth/login", follow_redirects=False)
    assert response.status_code == 503
    assert "Admin sign-in is off" in response.json()["detail"]
    assert client.get("/api/auth/me").json()["login_enabled"] is False
    assert client.get("/api/auth/callback", params={"state": "x"}).status_code == 503


def test_a_short_session_secret_turns_login_off(monkeypatch):
    monkeypatch.setenv("WOL_SESSION_SECRET", "short")
    assert TestClient(app).get("/api/auth/me").json()["login_enabled"] is False


def test_sessions_are_ignored_when_login_is_off(monkeypatch):
    cookie = session_cookie("jbk708")
    monkeypatch.delenv("GITHUB_CLIENT_SECRET")
    client = TestClient(app)
    client.cookies.set(SESSION_COOKIE, cookie)
    assert client.get("/api/admin/release").status_code == 401
