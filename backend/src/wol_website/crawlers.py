"""robots.txt, llms.txt, sitemaps, and content pages as raw markdown.

Bulk data lives on the FTP site; these files point crawlers and LLM agents there and keep
them off the expensive API endpoints.
"""

import re
from typing import Annotated
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import PlainTextResponse, Response

from wol_website.content import content_dir, list_pages, page_file, split_front_matter
from wol_website.ftp_listing import FTP_ROOT
from wol_website.genomes import Release, read_release
from wol_website.ingest import RANKS
from wol_website.site_pages import (
    format_bytes,
    page_route,
    read_listing,
    site_url,
    taxon_route,
)

SITEMAP_LIMIT = 50_000
CRAWLER_PATHS = ("/robots.txt", "/llms.txt", "/llms-full.txt", "/sitemap.xml")
SITEMAP_PREFIX = "/sitemaps/"
APP_ROUTES = ["/downloads", "/genomes", "/taxonomy"]
HTML_COMMENT = re.compile(r"<!--.*?-->\n?", re.DOTALL)

# The taxonomy, genome detail, release and content endpoints are cheap reads that the pages
# themselves call, so crawlers that run JavaScript may fetch them. Search, facets, suggest and
# export scan the whole table.
ROBOTS = """\
# Web of Life 3 (WoL3).
# Bulk data: do not crawl this site or its API for data. Download the files from the FTP site:
#   {ftp}
# A guide for LLM agents, with direct file URLs: {site}/llms.txt

User-agent: *
Allow: /api/content/
Allow: /api/release
Allow: /api/taxonomy
Allow: /api/genomes/G
Allow: /api/genomes/H
Disallow: /api/
Disallow: /genomes?
Disallow: /admin

Sitemap: {site}/sitemap.xml
"""

router = APIRouter()

ReleaseDep = Annotated[Release, Depends(read_release)]


def is_crawler_path(path: str) -> bool:
    return path in CRAWLER_PATHS or path.startswith(SITEMAP_PREFIX) or path.endswith(".md")


def read_markdown(path: str) -> str:
    file = page_file(content_dir(), path)
    if file is None:
        raise HTTPException(404, f"No content page {path}")
    _, body = split_front_matter(file.read_text())
    return HTML_COMMENT.sub("", body).strip() + "\n"


def build_llms_files(listing: dict | None, source_url: str) -> list[str]:
    if listing is None:
        return [f"- [FTP release]({source_url}): browse the directory index for file URLs."]
    lines = []
    for entry in listing["entries"]:
        url = listing["base_url"] + entry["path"]
        size = format_bytes(entry["size_bytes"])
        if entry["summarized"]:
            lines.append(f"- [{entry['path']}/]({url}/): {entry['file_count']:,} files, {size}")
        elif not entry["is_dir"]:
            lines.append(f"- [{entry['path']}]({url}): {size}")
    return lines


def build_llms_txt(release: Release, listing: dict | None, pages: list[dict]) -> str:
    manifest = release.manifest
    site = site_url()
    ftp = manifest["source_url"]
    counts = ", ".join(f"{count:,} {rank}" for rank, count in manifest["rank_counts"].items())
    manuals = [
        f"- [{page['title']}]({site}/{page['path']}.md): {page['description']}"
        for page in pages
        if page["path"].startswith("manuals/") and page["path"] != "manuals/index"
    ]
    return "\n".join(
        [
            "# Web of Life 3 (WoL3)",
            "",
            f"> WoL3 is a reference phylogeny and genome database of {manifest['genome_count']:,}"
            " bacterial and archaeal genomes for metagenomics. All genomes share one taxonomy"
            " and sit in one phylogenetic tree. Download bulk data from the FTP site, not from"
            " this website or its API.",
            "",
            f"Current release: version {manifest['version']} (release `{manifest['release']}`,"
            f" {manifest['date']}). Distinct taxon names per rank: {counts}.",
            "WoL3 is a release candidate. Files can still change before the stable release.",
            "",
            f"FTP release directory: {ftp}",
            f"Read {ftp}README.md first. {ftp}version.txt gives the version, date and genome"
            " count. The FTP site serves HTTPS and FTP. It does not serve rsync.",
            "",
            "## Genome IDs",
            "",
            "Every genome has a 10-character WoL genome ID: `G` and 9 digits, for example"
            " `G000005825`. The ID comes from the NCBI assembly accession (`GCF_000005825.2`"
            " becomes `G000005825`). Genomes not from NCBI will use `H` and 9 digits. Every FTP"
            " table and the tree tips use this ID, so all files join on it.",
            "",
            "## Download commands",
            "",
            "```",
            "# One file",
            f"wget {ftp}metadata/metadata.txt",
            "# One directory, resumable",
            f'lftp -c "mirror --continue {ftp}phylogeny/ phylogeny/"',
            "# One directory with wget",
            f"wget -r -np -nH --cut-dirs=2 -R 'index.html*' {ftp}taxonomy/",
            "```",
            "",
            "## Files",
            "",
            *build_llms_files(listing, ftp),
            "",
            "## Manuals",
            "",
            *manuals,
            "",
            "## Optional",
            "",
            f"- [About WoL3]({site}/about.md): how WoL3 was made and how to cite it",
            f"- [Home]({site}/home.md): release summary",
            f"- [Full text]({site}/llms-full.txt): this file and all site pages as markdown",
            f"- [JSON API]({site}/api/docs): OpenAPI docs. Use `/api/genomes/{{genome_id}}`,"
            " `/api/taxonomy/{rank}/{name}` and `/api/release` for single records. Do not page"
            " through `/api/genomes` or call `/api/genomes/export` to get all rows; download"
            " `metadata/metadata.txt` from the FTP instead.",
            "- [Earlier releases (WoL1, WoL2)](https://biocore.github.io/wol/)",
            "",
        ]
    )


def build_llms_full(llms_txt: str, pages: list[dict]) -> str:
    site = site_url()
    sections = [
        f"---\n\nSource: {site}{page_route(page['path'])}\n\n{read_markdown(page['path'])}"
        for page in pages
    ]
    return "\n".join([llms_txt, *sections])


def list_site_routes(release: Release) -> list[str]:
    rank_order = " ".join(f"when '{rank}' then {i}" for i, rank in enumerate(RANKS))
    with release.con.cursor() as cursor:
        taxa = cursor.execute(
            f"select rank, name from taxa order by case rank {rank_order} end, name"
        ).fetchall()
        genomes = cursor.execute("select genome_id from genomes order by genome_id").fetchall()
    return [
        *(page_route(page["path"]) for page in list_pages(content_dir())),
        *APP_ROUTES,
        *(taxon_route(rank, name) for rank, name in taxa),
        *(f"/genomes/{genome_id}" for (genome_id,) in genomes),
    ]


def xml_response(body: str) -> Response:
    return Response('<?xml version="1.0" encoding="UTF-8"?>\n' + body, media_type="application/xml")


@router.get("/robots.txt", response_class=PlainTextResponse)
def read_robots() -> str:
    return ROBOTS.format(site=site_url(), ftp=FTP_ROOT)


@router.get("/llms.txt", response_class=PlainTextResponse)
def read_llms_txt(release: ReleaseDep) -> str:
    return build_llms_txt(release, read_listing(release), list_pages(content_dir()))


@router.get("/llms-full.txt", response_class=PlainTextResponse)
def read_llms_full(release: ReleaseDep) -> str:
    pages = list_pages(content_dir())
    return build_llms_full(build_llms_txt(release, read_listing(release), pages), pages)


@router.get("/sitemap.xml")
def read_sitemap_index(release: ReleaseDep) -> Response:
    count = -(-len(list_site_routes(release)) // SITEMAP_LIMIT)
    site = site_url()
    entries = "".join(
        f"<sitemap><loc>{site}{SITEMAP_PREFIX}{n}.xml</loc></sitemap>\n"
        for n in range(1, count + 1)
    )
    return xml_response(
        f'<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{entries}'
        "</sitemapindex>\n"
    )


@router.get(SITEMAP_PREFIX + "{number}.xml")
def read_sitemap(release: ReleaseDep, number: int) -> Response:
    routes = list_site_routes(release)[(number - 1) * SITEMAP_LIMIT : number * SITEMAP_LIMIT]
    if number < 1 or not routes:
        raise HTTPException(404, f"No sitemap {number}")
    site = site_url()
    entries = "".join(f"<url><loc>{escape(site + route)}</loc></url>\n" for route in routes)
    return xml_response(
        f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{entries}</urlset>\n'
    )


@router.get("/{path:path}.md", response_class=PlainTextResponse)
def read_page_markdown(path: str) -> PlainTextResponse:
    return PlainTextResponse(read_markdown(path), media_type="text/markdown; charset=utf-8")
