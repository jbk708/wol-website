from fastapi import APIRouter

from wol_website.content import render_announcement
from wol_website.settings import read_settings

router = APIRouter(prefix="/api/announcement")


@router.get("")
def read_announcement() -> dict[str, str]:
    text = read_settings().get("announcement", "")
    return {"text": text, "html": render_announcement(text)}
