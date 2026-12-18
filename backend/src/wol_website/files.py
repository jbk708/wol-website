import os
import tempfile
from pathlib import Path


def write_text_atomic(file: Path, text: str) -> None:
    # The temp file sits next to the target so os.replace stays on one filesystem and is atomic.
    file.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        "w", dir=file.parent, prefix=f".{file.name}.", suffix=".tmp", delete=False
    ) as tmp:
        try:
            tmp.write(text)
            tmp.flush()
            os.fsync(tmp.fileno())
        except BaseException:
            os.unlink(tmp.name)
            raise
    # NamedTemporaryFile creates the file as 0600; use the normal mode for a data file.
    os.chmod(tmp.name, 0o644)
    os.replace(tmp.name, file)
