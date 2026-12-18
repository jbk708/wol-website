"""Admin routes. The router-level `require_admin` guards every route added here."""

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from wol_website.auth import AdminLogin, require_admin
from wol_website.content import (
    check_front_matter,
    content_dir,
    is_page_path,
    list_versions,
    page_file,
    read_version,
    render_page,
    save_page,
)
from wol_website.genomes import find_live_release, read_pinned_release
from wol_website.release_check import read_state
from wol_website.releases_api import data_dir, list_releases
from wol_website.settings import update_setting

PAGE_PATH_HELP = "Use lowercase letters, digits, and hyphens, with '/' between folders."
MAX_PAGE_LENGTH = 200_000
MAX_ANNOUNCEMENT_LENGTH = 1_000


class PageText(BaseModel):
    text: str = Field(max_length=MAX_PAGE_LENGTH)


class RestoreRequest(BaseModel):
    path: str
    version: str


class AnnouncementText(BaseModel):
    text: str = Field(max_length=MAX_ANNOUNCEMENT_LENGTH)


class PinRequest(BaseModel):
    release: str | None


router = APIRouter(prefix="/api/admin", dependencies=[Depends(require_admin)])


def check_page_text(text: str) -> None:
    try:
        check_front_matter(text)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


@router.get("/pages/{path:path}")
def read_page_text(path: str) -> dict[str, str]:
    file = page_file(content_dir(), path)
    if file is None:
        raise HTTPException(404, f"No content page {path}")
    return {"path": path, "text": file.read_text()}


@router.put("/pages/{path:path}", status_code=204)
def update_page(path: str, page: PageText, login: AdminLogin) -> None:
    if not is_page_path(path):
        raise HTTPException(422, f"Bad page path {path!r}. {PAGE_PATH_HELP}")
    check_page_text(page.text)
    save_page(content_dir(), path, page.text, login, datetime.now(UTC))


@router.post("/preview")
def preview_page(page: PageText) -> dict:
    return render_page(page.text)


@router.get("/history")
def read_history(path: Annotated[str, Query()]) -> dict[str, list[dict]]:
    if page_file(content_dir(), path) is None:
        raise HTTPException(404, f"No content page {path}")
    return {"versions": list_versions(content_dir(), path)}


@router.post("/history/restore", status_code=204)
def restore_version(request: RestoreRequest, login: AdminLogin) -> None:
    root = content_dir()
    text = read_version(root, request.path, request.version)
    if text is None:
        raise HTTPException(404, f"No version {request.version} of {request.path}")
    save_page(root, request.path, text, login, datetime.now(UTC))


@router.put("/announcement", status_code=204)
def update_announcement(announcement: AnnouncementText) -> None:
    update_setting("announcement", announcement.text.strip())


@router.get("/release")
def read_release_settings() -> dict:
    root = data_dir()
    live = find_live_release(root)
    return {
        "pinned": read_pinned_release(),
        "live": live.name if live else None,
        "releases": list_releases(root),
    }


@router.get("/release-status")
def read_release_status() -> dict:
    return read_state(data_dir())


@router.put("/release", status_code=204)
def update_pinned_release(pin: PinRequest) -> None:
    if pin.release is not None and pin.release not in list_releases(data_dir()):
        raise HTTPException(422, f"Unknown release {pin.release}")
    update_setting("pinned_release", pin.release)
