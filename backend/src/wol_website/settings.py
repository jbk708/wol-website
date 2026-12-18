"""Settings that admins change while the site runs, kept in `<WOL_DATA_DIR>/settings.json`."""

import json
import threading
from pathlib import Path

from wol_website.files import write_text_atomic
from wol_website.releases_api import data_dir

UPDATE_LOCK = threading.Lock()


def settings_file() -> Path:
    return data_dir() / "settings.json"


def read_settings() -> dict:
    file = settings_file()
    return json.loads(file.read_text()) if file.is_file() else {}


def update_setting(key: str, value: object) -> None:
    # The lock stops two admin requests from each writing back a copy without the other's change.
    with UPDATE_LOCK:
        settings = read_settings() | {key: value}
        write_text_atomic(settings_file(), json.dumps(settings, indent=2) + "\n")
