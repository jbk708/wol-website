import os
import re
from datetime import UTC, datetime
from pathlib import Path

import yaml
from markdown_it import MarkdownIt
from markdown_it.token import Token
from mdit_py_plugins.anchors import anchors_plugin

from wol_website.files import write_text_atomic

REPO_DIR = Path(__file__).resolve().parents[3]
TOC_TAGS = {"h2", "h3"}

# Lowercase words joined by hyphens and slashes. Paths that match can never leave the content
# directory or reach a hidden directory such as HISTORY_DIR.
PAGE_PATH = re.compile(r"[a-z0-9][a-z0-9-]*(/[a-z0-9][a-z0-9-]*)*")
HISTORY_DIR = ".history"
VERSION_TIME_FORMAT = "%Y%m%dT%H%M%S%fZ"
VERSION_NAME = re.compile(r"(\d{8}T\d{12}Z)--([A-Za-z0-9-]+)")


def content_dir() -> Path:
    return Path(os.environ.get("WOL_CONTENT_DIR", REPO_DIR / "content")).resolve()


def is_page_path(path: str) -> bool:
    return PAGE_PATH.fullmatch(path) is not None


def page_file(root: Path, path: str) -> Path | None:
    if not is_page_path(path):
        return None
    file = (root / f"{path}.md").resolve()
    if not file.is_relative_to(root) or not file.is_file():
        return None
    return file


def split_front_matter(text: str) -> tuple[dict, str]:
    if not text.startswith("---\n"):
        return {}, text
    header, _, body = text[4:].partition("\n---\n")
    return yaml.safe_load(header) or {}, body


def check_front_matter(text: str) -> None:
    if not text.startswith("---\n"):
        raise ValueError("Start the page with front matter: a line '---', 'title: ...', and '---'.")
    try:
        meta, _ = split_front_matter(text)
    except yaml.YAMLError as error:
        raise ValueError(f"The front matter is not valid YAML: {error}") from error
    if not isinstance(meta, dict) or not isinstance(meta.get("title"), str) or not meta["title"]:
        raise ValueError("Add a title to the front matter, for example 'title: About WoL3'.")
    if not isinstance(meta.get("description", ""), str):
        raise ValueError("The description in the front matter must be text.")
    if type(meta.get("order", 0)) is not int:
        raise ValueError("The order in the front matter must be a whole number.")


def page_path(root: Path, file: Path) -> str:
    return file.relative_to(root).with_suffix("").as_posix()


def read_page_meta(root: Path, file: Path) -> dict:
    meta, _ = split_front_matter(file.read_text())
    return {
        "path": page_path(root, file),
        "title": meta.get("title", ""),
        "description": meta.get("description", ""),
        "order": meta.get("order", 0),
    }


def list_pages(root: Path) -> list[dict]:
    files = [file for file in root.rglob("*.md") if is_page_path(page_path(root, file))]
    pages = [read_page_meta(root, file) for file in files]
    return sorted(pages, key=lambda page: (page["order"], page["path"]))


def render_fence(self, tokens, idx, options, env) -> str:
    return f'<div class="code-block">{self.fence(tokens, idx, options, env)}</div>'


def build_parser() -> MarkdownIt:
    # html is on only so that comments and raw HTML become tokens we can drop;
    # with it off they would show up as escaped text.
    parser = MarkdownIt("commonmark", {"html": True}).enable("table")
    anchors_plugin(parser, min_level=1, max_level=6)
    parser.add_render_rule("fence", render_fence)
    return parser


PARSER = build_parser()


def drop_raw_html(tokens: list[Token]) -> list[Token]:
    kept = [token for token in tokens if token.type != "html_block"]
    for token in kept:
        if token.children:
            token.children = [child for child in token.children if child.type != "html_inline"]
    return kept


def inline_text(token: Token) -> str:
    return "".join(child.content for child in token.children or [])


def toc_entries(tokens: list[Token]) -> list[dict]:
    return [
        {"level": int(token.tag[1]), "id": token.attrGet("id"), "text": inline_text(tokens[i + 1])}
        for i, token in enumerate(tokens)
        if token.type == "heading_open" and token.tag in TOC_TAGS
    ]


def render_page(text: str) -> dict:
    meta, body = split_front_matter(text)
    tokens = drop_raw_html(PARSER.parse(body))
    return {
        "title": meta.get("title", ""),
        "description": meta.get("description", ""),
        "html": PARSER.renderer.render(tokens, PARSER.options, {}),
        "toc": toc_entries(tokens),
    }


ANNOUNCEMENT_PARSER = MarkdownIt("commonmark", {"html": False})


def render_announcement(text: str) -> str:
    return ANNOUNCEMENT_PARSER.renderInline(text)


def history_dir(root: Path, path: str) -> Path:
    return root / HISTORY_DIR / path


def save_page(root: Path, path: str, text: str, login: str, now: datetime) -> None:
    """Writes the page and keeps the text it replaces as a version named for `now` and `login`."""
    file = root / f"{path}.md"
    if file.is_file():
        version = f"{now.strftime(VERSION_TIME_FORMAT)}--{login}"
        write_text_atomic(history_dir(root, path) / f"{version}.md", file.read_text())
    write_text_atomic(file, text)


def list_versions(root: Path, path: str) -> list[dict]:
    folder = history_dir(root, path)
    names = sorted((file.stem for file in folder.glob("*.md")), reverse=True)
    matches = [match for name in names if (match := VERSION_NAME.fullmatch(name))]
    return [
        {
            "version": match[0],
            "replaced_at": datetime.strptime(match[1], VERSION_TIME_FORMAT)
            .replace(tzinfo=UTC)
            .isoformat(),
            "replaced_by": match[2],
        }
        for match in matches
    ]


def read_version(root: Path, path: str, version: str) -> str | None:
    if not is_page_path(path) or VERSION_NAME.fullmatch(version) is None:
        return None
    file = history_dir(root, path) / f"{version}.md"
    return file.read_text() if file.is_file() else None
