from pathlib import Path

import pytest

from wol_website.files import write_text_atomic


def test_write_text_atomic_creates_parents_and_replaces(tmp_path: Path):
    file = tmp_path / "a" / "b.md"
    write_text_atomic(file, "one")
    write_text_atomic(file, "two")
    assert file.read_text() == "two"
    assert file.stat().st_mode & 0o777 == 0o644
    assert [path.name for path in file.parent.iterdir()] == ["b.md"]


def test_write_text_atomic_keeps_the_old_file_when_writing_fails(tmp_path: Path):
    file = tmp_path / "b.md"
    file.write_text("old")
    with pytest.raises(UnicodeEncodeError):
        write_text_atomic(file, "\udc80")
    assert file.read_text() == "old"
    assert [path.name for path in tmp_path.iterdir()] == ["b.md"]
