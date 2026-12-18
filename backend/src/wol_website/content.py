import os
from pathlib import Path

import yaml
from markdown_it import MarkdownIt
from markdown_it.token import Token
from mdit_py_plugins.anchors import anchors_plugin

REPO_DIR = Path(__file__).resolve().parents[3]
TOC_TAGS = {"h2", "h3"}


def content_dir() -> Path:
    return Path(os.environ.get("WOL_CONTENT_DIR", REPO_DIR / "content")).resolve()


def page_file(root: Path, path: str) -> Path | None:
    file = (root / f"{path}.md").resolve()
    if not file.is_relative_to(root) or not file.is_file():
        return None
    return file


def split_front_matter(text: str) -> tuple[dict, str]:
    if not text.startswith("---\n"):
        return {}, text
    header, _, body = text[4:].partition("\n---\n")
    return yaml.safe_load(header) or {}, body


def read_page_meta(root: Path, file: Path) -> dict:
    meta, _ = split_front_matter(file.read_text())
    return {
        "path": file.relative_to(root).with_suffix("").as_posix(),
        "title": meta.get("title", ""),
        "description": meta.get("description", ""),
        "order": meta.get("order", 0),
    }


def list_pages(root: Path) -> list[dict]:
    pages = [read_page_meta(root, file) for file in root.rglob("*.md")]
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
