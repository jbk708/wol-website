"""Admin sign-in with the GitHub OAuth web flow, and the admin check for admin routes.

The session is a signed cookie that holds the GitHub login and a CSRF token; the server keeps no
session state. The login is checked against WOL_ADMINS on every request, so removing a name
takes effect at once. Changing WOL_SESSION_SECRET signs everyone out.

CSRF: every admin request that changes data must send the session's token in the X-CSRF-Token
header. A cross-site form cannot set a header, and a cross-site script cannot read the token
(no CORS), so a forged request fails even in a browser that ignores SameSite.
"""

import os
import secrets
from collections.abc import Iterator
from dataclasses import dataclass
from hmac import compare_digest
from typing import Annotated
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from itsdangerous import BadSignature, URLSafeTimedSerializer

SESSION_COOKIE = "wol_session"
STATE_COOKIE = "wol_oauth_state"
SESSION_MAX_AGE = 8 * 60 * 60
STATE_MAX_AGE = 10 * 60
CSRF_HEADER = "X-CSRF-Token"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
MIN_SECRET_LENGTH = 32

GITHUB_AUTHORIZE_URL = "https://github.com/login/oauth/authorize"
GITHUB_TOKEN_URL = "https://github.com/login/oauth/access_token"
GITHUB_USER_URL = "https://api.github.com/user"

LOGIN_DISABLED = (
    "Admin sign-in is off on this server. To turn it on, set GITHUB_CLIENT_ID,"
    f" GITHUB_CLIENT_SECRET, and WOL_SESSION_SECRET (at least {MIN_SECRET_LENGTH} characters)."
)


@dataclass(frozen=True)
class OAuthConfig:
    client_id: str
    client_secret: str
    session_secret: str


def read_oauth_config() -> OAuthConfig | None:
    config = OAuthConfig(
        os.environ.get("GITHUB_CLIENT_ID", ""),
        os.environ.get("GITHUB_CLIENT_SECRET", ""),
        os.environ.get("WOL_SESSION_SECRET", ""),
    )
    if not config.client_id or not config.client_secret:
        return None
    if len(config.session_secret) < MIN_SECRET_LENGTH:
        return None
    return config


def read_admins() -> set[str]:
    names = os.environ.get("WOL_ADMINS", "").split(",")
    return {name.strip().lower() for name in names if name.strip()}


def is_admin(login: str) -> bool:
    return login.lower() in read_admins()


def is_cookie_secure() -> bool:
    return os.environ.get("WOL_COOKIE_SECURE", "true") != "false"


def session_serializer(config: OAuthConfig) -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(config.session_secret, salt="wol-session")


def same_text(a: str, b: str) -> bool:
    return compare_digest(a.encode(), b.encode())


def set_cookie(response: Response, name: str, value: str, max_age: int, path: str) -> None:
    response.set_cookie(
        name,
        value,
        max_age=max_age,
        path=path,
        httponly=True,
        secure=is_cookie_secure(),
        samesite="lax",
    )


def read_session(request: Request) -> dict | None:
    config = read_oauth_config()
    cookie = request.cookies.get(SESSION_COOKIE)
    if config is None or cookie is None:
        return None
    try:
        return session_serializer(config).loads(cookie, max_age=SESSION_MAX_AGE)
    except BadSignature:
        return None


Session = Annotated[dict | None, Depends(read_session)]


def check_csrf(request: Request, session: dict) -> None:
    if request.method in SAFE_METHODS:
        return
    if not same_text(request.headers.get(CSRF_HEADER, ""), session["csrf"]):
        raise HTTPException(403, f"Missing or wrong {CSRF_HEADER} header.")


def require_admin(request: Request, session: Session) -> str:
    if session is None:
        raise HTTPException(401, "Sign in to use the admin pages.")
    if not is_admin(session["login"]):
        raise HTTPException(403, f"The GitHub user {session['login']} is not an admin.")
    check_csrf(request, session)
    return session["login"]


AdminLogin = Annotated[str, Depends(require_admin)]


def github_client() -> Iterator[httpx.Client]:
    with httpx.Client(timeout=10) as client:
        yield client


def fetch_github_login(client: httpx.Client, config: OAuthConfig, code: str) -> str:
    # The access token is used once to read the login and then dropped; it is never stored.
    token_response = client.post(
        GITHUB_TOKEN_URL,
        data={"client_id": config.client_id, "client_secret": config.client_secret, "code": code},
        headers={"Accept": "application/json"},
    )
    token_response.raise_for_status()
    access_token = token_response.json().get("access_token")
    if not access_token:
        raise HTTPException(400, "GitHub sign-in failed. Start again from the admin page.")
    user_response = client.get(
        GITHUB_USER_URL,
        headers={
            "Authorization": f"Bearer {access_token}",
            "Accept": "application/vnd.github+json",
        },
    )
    user_response.raise_for_status()
    return user_response.json()["login"]


def require_oauth_config() -> OAuthConfig:
    config = read_oauth_config()
    if config is None:
        raise HTTPException(503, LOGIN_DISABLED)
    return config


Config = Annotated[OAuthConfig, Depends(require_oauth_config)]

router = APIRouter(prefix="/api/auth")


@router.get("/login")
def login(config: Config) -> RedirectResponse:
    state = secrets.token_urlsafe(32)
    # No scope: the public profile, which holds the login, needs none.
    query = urlencode({"client_id": config.client_id, "state": state, "allow_signup": "false"})
    response = RedirectResponse(f"{GITHUB_AUTHORIZE_URL}?{query}", status_code=302)
    set_cookie(response, STATE_COOKIE, state, STATE_MAX_AGE, path="/api/auth")
    return response


@router.get("/callback")
def callback(
    request: Request,
    config: Config,
    github: Annotated[httpx.Client, Depends(github_client)],
    code: str = "",
    state: str = "",
) -> RedirectResponse:
    expected_state = request.cookies.get(STATE_COOKIE, "")
    if not expected_state or not same_text(state, expected_state):
        raise HTTPException(400, "Sign-in failed: the state does not match. Start again.")
    login = fetch_github_login(github, config, code)
    session = {"login": login, "csrf": secrets.token_urlsafe(32)}
    response = RedirectResponse("/admin", status_code=303)
    response.delete_cookie(STATE_COOKIE, path="/api/auth")
    set_cookie(
        response,
        SESSION_COOKIE,
        session_serializer(config).dumps(session),
        SESSION_MAX_AGE,
        path="/",
    )
    return response


@router.post("/logout", status_code=204)
def logout(request: Request, session: Session, response: Response) -> None:
    if session is not None:
        check_csrf(request, session)
    response.delete_cookie(SESSION_COOKIE, path="/")


@router.get("/me")
def read_me(session: Session, response: Response) -> dict:
    response.headers["Cache-Control"] = "no-store"
    login = session["login"] if session else None
    return {
        "login_enabled": read_oauth_config() is not None,
        "login": login,
        "admin": login is not None and is_admin(login),
        "csrf_token": session["csrf"] if session else None,
    }
