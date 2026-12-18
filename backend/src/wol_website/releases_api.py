import os
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

BACKEND_DIR = Path(__file__).resolve().parents[2]

router = APIRouter(prefix="/api/releases")


def data_dir() -> Path:
    return Path(os.environ.get("WOL_DATA_DIR", BACKEND_DIR.parent / "data"))


def list_releases(root: Path) -> list[str]:
    if not root.is_dir():
        return []
    return sorted(p.name for p in root.iterdir() if p.is_dir())


@router.get("")
def read_releases() -> dict[str, list[str]]:
    return {"releases": list_releases(data_dir())}


@router.get("/{release}/files")
def read_release_files(release: str) -> FileResponse:
    root = data_dir()
    files_json = root / release / "files.json"
    # Checking the name against the directory list blocks paths like "..".
    if release not in list_releases(root) or not files_json.is_file():
        raise HTTPException(status_code=404, detail=f"No file listing for release {release}")
    return FileResponse(files_json, media_type="application/json")
