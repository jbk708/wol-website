import json
import os
import re
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

BACKEND_DIR = Path(__file__).resolve().parents[2]

router = APIRouter(prefix="/api/releases")


def data_dir() -> Path:
    return Path(os.environ.get("WOL_DATA_DIR", BACKEND_DIR.parent / "data"))


def version_key(version: str) -> tuple[int, ...]:
    # "3.0.0-rc.10" -> (3, 0, 0, 10), so rc.10 sorts after rc.4; a plain string sort would not.
    return tuple(int(number) for number in re.findall(r"\d+", version))


def release_order(manifest: dict) -> tuple[str, tuple[int, ...]]:
    return manifest["date"], version_key(manifest["version"])


def list_releases(root: Path) -> list[str]:
    """Names of the releases that have data, oldest first: by manifest date, then version."""
    manifests = {
        path.parent.name: json.loads(path.read_text()) for path in root.glob("*/manifest.json")
    }
    return sorted(manifests, key=lambda name: (release_order(manifests[name]), name))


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
