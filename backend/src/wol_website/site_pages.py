"""Site URLs, page metadata and the schema.org Dataset record, shared by crawlers.py and
the index.html injection in frontend_files.py."""

import html
import json
import os
import re
from dataclasses import dataclass, replace
from urllib.parse import quote

from fastapi import HTTPException

from wol_website.content import content_dir, list_pages, page_file, render_page
from wol_website.genomes import (
    GENOME_ID_PATTERN,
    Release,
    build_select,
    fetch_dicts,
    read_release,
)
from wol_website.ingest import RANKS
from wol_website.releases_api import data_dir
from wol_website.taxonomy import read_lineage_counts

SITE_NAME = "Web of Life 3"
DEFAULT_SITE_URL = "https://weboflife3.org"

DISTRIBUTION_FILES = {
    "genomes/all.fna.xz": "application/x-xz",
    "proteins/all.faa.xz": "application/x-xz",
    "metadata/metadata.txt": "text/tab-separated-values",
    "taxonomy/taxonomy.txt": "text/tab-separated-values",
    "phylogeny/tree.nwk": "text/x-nh",
}

CITATIONS = [
    "https://doi.org/10.1038/s41587-023-01868-8",
    "https://doi.org/10.1038/s41467-019-13443-4",
]

KEYWORDS = [
    "metagenomics",
    "phylogenomics",
    "reference database",
    "bacteria",
    "archaea",
    "genomes",
    "taxonomy",
    "phylogenetic tree",
]

DOWNLOADS_DESCRIPTION = (
    "Download WoL3 files from the FTP site: genome and protein sequences, metadata, taxonomy,"
    " trees, functional annotations and prebuilt indexes."
)

GENOME_SUMMARY_COLUMNS = ["organism_name", "assembly_accession", "genome_length", *RANKS]

TITLE_TAG = re.compile(r"<title>.*?</title>", re.DOTALL)
ROOT_DIV = '<div id="root"></div>'


@dataclass(frozen=True)
class PageMeta:
    route: str
    title: str
    description: str
    body: str
    status: int = 200
    json_ld: dict | None = None
    initial_page: dict | None = None


def site_url() -> str:
    return os.environ.get("WOL_SITE_URL", DEFAULT_SITE_URL).rstrip("/")


def page_route(path: str) -> str:
    return "/" if path == "home" else "/" + path.removesuffix("/index")


def taxon_route(rank: str, name: str) -> str:
    # Same escaping as encodeURIComponent in the frontend's taxonPath.
    return f"/taxonomy/{rank}/{quote(name, safe="!'()*")}"


def try_read_release() -> Release | None:
    try:
        return read_release()
    except HTTPException:
        return None


def read_listing(release: Release) -> dict | None:
    path = data_dir() / release.name / "files.json"
    return json.loads(path.read_text()) if path.is_file() else None


def format_bytes(size: int) -> str:
    value = float(size)
    for unit in ["B", "KB", "MB", "GB", "TB"]:
        if value < 1000 or unit == "TB":
            break
        value /= 1000
    return f"{value:.1f} {unit}" if unit != "B" and value < 10 else f"{value:.0f} {unit}"


def dataset_description(release: Release) -> str:
    return (
        f"WoL3 is a reference phylogeny and genome database of"
        f" {release.manifest['genome_count']:,} bacterial and archaeal genomes for metagenomics."
        " All genomes share one taxonomy and sit in one phylogenetic tree."
    )


def build_dataset(release: Release, listing: dict | None) -> dict:
    manifest = release.manifest
    sizes = {entry["path"]: entry["size_bytes"] for entry in (listing or {}).get("entries", [])}
    distribution = []
    for path, encoding in DISTRIBUTION_FILES.items():
        download = {
            "@type": "DataDownload",
            "name": path,
            "contentUrl": manifest["source_url"] + path,
            "encodingFormat": encoding,
        }
        if path in sizes:
            download["contentSize"] = format_bytes(sizes[path])
        distribution.append(download)
    return {
        "@context": "https://schema.org",
        "@type": "Dataset",
        "name": "Web of Life 3 (WoL3)",
        "alternateName": "WoL3",
        "description": dataset_description(release),
        "version": manifest["version"],
        "dateModified": manifest["date"],
        "url": site_url() + "/",
        "sameAs": manifest["source_url"],
        "keywords": KEYWORDS,
        "isAccessibleForFree": True,
        "creator": {
            "@type": "Organization",
            "name": "Web of Life (WoL)",
            "url": "https://biocore.github.io/wol/",
        },
        "citation": CITATIONS,
        "distribution": distribution,
    }


def read_content_meta(route: str) -> PageMeta | None:
    root = content_dir()
    paths = {page_route(page["path"]): page["path"] for page in list_pages(root)}
    if route not in paths:
        return None
    page = render_page(page_file(root, paths[route]).read_text())
    return PageMeta(
        route=route,
        title=page["title"],
        description=page["description"],
        body=f'<main><article><div class="markdown">{page["html"]}</div></article></main>',
        initial_page={"path": paths[route], "page": page},
    )


def read_genome_meta(release: Release, genome_id: str) -> PageMeta:
    sql, params = build_select({"genome_id": genome_id}, GENOME_SUMMARY_COLUMNS, "genome_id", "asc")
    with release.con.cursor() as cursor:
        rows = fetch_dicts(cursor, sql, params)
    if not rows:
        return PageMeta(f"/genomes/{genome_id}", "Genome not found", "", "", status=404)
    genome = rows[0]
    lineage = [genome[rank] for rank in RANKS]
    lineage_text = "; ".join(name for name in lineage if name)
    description = (
        f"WoL3 genome {genome_id}: {genome['organism_name']}"
        f" (NCBI assembly {genome['assembly_accession']})."
        f" Length {genome['genome_length']:,} bp. Lineage: {lineage_text}."
    )
    species = lineage[-1]
    species_link = (
        f'<p>Species: <a href="{html.escape(taxon_route("species", species))}">'
        f"{html.escape(species)}</a></p>"
        if species
        else ""
    )
    return PageMeta(
        route=f"/genomes/{genome_id}",
        title=genome_id,
        description=description,
        body=f"<main><h1>{genome_id}</h1><p>{html.escape(description)}</p>{species_link}</main>",
    )


def read_taxon_meta(release: Release, rank: str, name: str) -> PageMeta:
    route = taxon_route(rank, name)
    with release.con.cursor() as cursor:
        lineage_counts = read_lineage_counts(cursor, rank, name)
    if not lineage_counts:
        return PageMeta(route, "Taxon not found", "", "", status=404)
    genome_count = sum(row[-1] for row in lineage_counts)
    parents = "; ".join(parent for parent in lineage_counts[0][:-1] if parent)
    description = f"The {rank} {name} has {genome_count:,} genomes in WoL3."
    if parents:
        description += f" Lineage: {parents}."
    return PageMeta(
        route=route,
        title=f"{name} ({rank})",
        description=description,
        body=f"<main><h1>{html.escape(name)}</h1><p>{html.escape(description)}</p></main>",
    )


def read_downloads_meta(release: Release) -> PageMeta:
    url = html.escape(release.manifest["source_url"])
    return PageMeta(
        route="/downloads",
        title="Downloads",
        description=DOWNLOADS_DESCRIPTION,
        body=(
            f'<main><h1>Downloads</h1><p>All WoL3 data files are on the FTP site: <a href="{url}">'
            f'{url}</a>. <a href="/llms.txt">/llms.txt</a> lists every file URL.</p></main>'
        ),
    )


def read_meta(path: str, release: Release | None) -> PageMeta | None:
    meta = read_content_meta(path)
    if release is None:
        return meta
    if path in ("/", "/downloads"):
        meta = meta or read_downloads_meta(release)
        return replace(meta, json_ld=build_dataset(release, read_listing(release)))
    parts = path.split("/")
    if len(parts) == 3 and parts[1] == "genomes" and re.fullmatch(GENOME_ID_PATTERN, parts[2]):
        return read_genome_meta(release, parts[2])
    if len(parts) == 4 and parts[1] == "taxonomy" and parts[2] in RANKS:
        return read_taxon_meta(release, parts[2], parts[3])
    return meta


def script_json(value: dict) -> str:
    # "<" escaped so text in the data can never close the <script> element.
    return json.dumps(value).replace("<", "\\u003c")


def build_head(meta: PageMeta) -> str:
    title = SITE_NAME if meta.title in ("", SITE_NAME) else f"{meta.title} - {SITE_NAME}"
    url = site_url() + meta.route
    tags = [
        f"<title>{html.escape(title)}</title>",
        f'<meta name="description" content="{html.escape(meta.description)}" />',
        f'<link rel="canonical" href="{html.escape(url)}" />',
        '<meta property="og:type" content="website" />',
        f'<meta property="og:site_name" content="{SITE_NAME}" />',
        f'<meta property="og:title" content="{html.escape(title)}" />',
        f'<meta property="og:description" content="{html.escape(meta.description)}" />',
        f'<meta property="og:url" content="{html.escape(url)}" />',
    ]
    if meta.json_ld:
        tags.append(f'<script type="application/ld+json">{script_json(meta.json_ld)}</script>')
    if meta.initial_page:
        tags.append(
            f'<script type="application/json" id="initial-page">'
            f"{script_json(meta.initial_page)}</script>"
        )
    return "\n    ".join(tags)


def inject(template: str, meta: PageMeta) -> str:
    with_head = TITLE_TAG.sub(lambda _: build_head(meta), template, count=1)
    return with_head.replace(ROOT_DIV, f'<div id="root">{meta.body}</div>', 1)


def render_index(template: str, path: str) -> tuple[str, int]:
    meta = read_meta(path, try_read_release())
    if meta is None:
        return template, 200
    return inject(template, meta), meta.status
