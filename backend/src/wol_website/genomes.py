"""Genome search API over the live release: the release an admin pinned, else the newest one.

Column names follow docs/api.md: `API_NAMES` renames the metadata columns that are awkward in
URLs and JSON, and every endpoint uses the renamed form.
"""

import csv
import io
import json
import re
import threading
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated, Any, Literal

import duckdb
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi import Path as PathParam
from fastapi.responses import StreamingResponse
from pydantic import create_model

from wol_website.breakdown import read_breakdown
from wol_website.ingest import METADATA_TYPES, RANKS
from wol_website.releases_api import data_dir, list_releases
from wol_website.settings import read_settings

API_NAMES = {
    "checkm2-completeness": "checkm2_completeness",
    "checkm2-contamination": "checkm2_contamination",
    "checkm2-quality-score": "checkm2_quality_score",
    "5S_counts": "rrna_5s_count",
    "16S_counts": "rrna_16s_count",
    "23S_counts": "rrna_23s_count",
}

PARQUET_COLUMNS = [
    *METADATA_TYPES,
    "genome_length",
    "lineage",
    *RANKS,
    "n_wol3_99ani_representatives",
]

COLUMNS = [API_NAMES.get(name, name) for name in PARQUET_COLUMNS]

SEARCH_COLUMNS = ["genome_id", "assembly_accession", "organism_name", *RANKS]

CATEGORY_COLUMNS = ["assembly_level", "source", "refseq_category"]

RANGE_COLUMNS = [
    "checkm2_completeness",
    "checkm2_contamination",
    "checkm2_quality_score",
    "fcs_fraction_contaminated",
    "genome_length",
    "genome_size_ungapped",
    "gc_percent",
    "contig_count",
    "scaffold_count",
    "replicon_count",
    "total_gene_count",
    "protein_coding_gene_count",
    "marker_gene_cts",
    "rrna_5s_count",
    "rrna_16s_count",
    "rrna_23s_count",
]

FACET_COLUMNS = [*CATEGORY_COLUMNS, "in_wol2", *RANKS]

RELEASE_LINK_FILES = [
    "metadata/metadata.txt",
    "metadata/genome_length.txt",
    "metadata/genome_representatives_per_species.tsv",
    "taxonomy/taxonomy.txt",
]

GENOME_ID_PATTERN = r"^[GH]\d{9}$"
NCBI_ASSEMBLY_URL = "https://www.ncbi.nlm.nih.gov/datasets/genome/{accession}/"
MAX_PAGE_SIZE = 500
TOP_RANK_VALUES = 20
SUGGEST_LIMIT = 10

Column = Literal[*COLUMNS]
Rank = Literal[*RANKS]

GenomeFilters = create_model(
    "GenomeFilters",
    q=(str | None, None),
    **{rank: (str | None, None) for rank in RANKS},
    **{name: (list[str] | None, None) for name in CATEGORY_COLUMNS},
    in_wol2=(bool | None, None),
    **{f"min_{name}": (float | None, None) for name in RANGE_COLUMNS},
    **{f"max_{name}": (float | None, None) for name in RANGE_COLUMNS},
)
FiltersQuery = Annotated[GenomeFilters, Query()]


@dataclass(frozen=True)
class Release:
    name: str
    manifest: dict
    con: duckdb.DuckDBPyConnection
    breakdown: dict


def find_latest_release(root: Path) -> Path | None:
    releases = list_releases(root)
    return root / releases[-1] if releases else None


def read_pinned_release() -> str | None:
    return read_settings().get("pinned_release")


def find_live_release(root: Path) -> Path | None:
    pinned = read_pinned_release()
    # A pin to a release whose data is gone falls back to the newest release, so the site stays up.
    if pinned in list_releases(root):
        return root / pinned
    return find_latest_release(root)


def load_release(release_dir: Path) -> Release:
    # Each request reads through its own cursor on this one in-memory database: cursors are
    # safe to use from uvicorn's worker threads, a single shared connection is not.
    con = duckdb.connect()
    renamed = ", ".join(f'"{name}" as "{API_NAMES.get(name, name)}"' for name in PARQUET_COLUMNS)
    search_text = ", ".join(f'"{name}"' for name in SEARCH_COLUMNS)
    con.execute(
        f"create table genomes as select {renamed},"
        f" lower(concat_ws(chr(10), {search_text})) as search_text"
        " from read_parquet($path) order by genome_id",
        {"path": str(release_dir / "genomes.parquet")},
    )
    taxa = " union all ".join(
        f"select '{rank}' as rank, \"{rank}\" as name, count(*) as genome_count"
        f' from genomes where "{rank}" is not null group by "{rank}"'
        for rank in RANKS
    )
    con.execute(f"create table taxa as {taxa}")
    manifest = json.loads((release_dir / "manifest.json").read_text())
    return Release(release_dir.name, manifest, con, read_breakdown(con))


class ReleaseCache:
    """Keeps the live release loaded until the live release changes.

    The key is the live release directory plus its manifest's mtime. A new pin, a new release, or
    a re-ingest (which swaps in a new directory) all change the key, so the next request loads the
    new data. Any process can cause this by writing files; nothing has to call into this one.
    """

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.key: tuple[Path, int] | None = None
        self.release: Release | None = None

    def read(self, release_dir: Path) -> Release:
        key = (release_dir, (release_dir / "manifest.json").stat().st_mtime_ns)
        with self.lock:
            if key != self.key:
                self.release = load_release(release_dir)
                self.key = key
            return self.release


RELEASE_CACHE = ReleaseCache()


def read_release() -> Release:
    root = data_dir()
    release_dir = find_live_release(root)
    if release_dir is None:
        raise HTTPException(503, f"no release data in {root}")
    return RELEASE_CACHE.read(release_dir)


def get_cursor(release: Annotated[Release, Depends(read_release)]) -> Iterator:
    cursor = release.con.cursor()
    try:
        yield cursor
    finally:
        cursor.close()


Cursor = Annotated[duckdb.DuckDBPyConnection, Depends(get_cursor)]


def build_where(filters: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    clauses = []
    params = {}
    for name, value in filters.items():
        if value is None:
            continue
        param = f"p_{name}"
        if name == "q":
            clauses.append(f"contains(search_text, ${param})")
            value = value.strip().lower()
        elif name.startswith("min_"):
            clauses.append(f'"{name.removeprefix("min_")}" >= ${param}')
        elif name.startswith("max_"):
            clauses.append(f'"{name.removeprefix("max_")}" <= ${param}')
        elif isinstance(value, list):
            clauses.append(f'list_contains(${param}, "{name}")')
        else:
            clauses.append(f'"{name}" = ${param}')
        params[param] = value
    return " and ".join(clauses) or "true", params


def build_select(
    filters: dict[str, Any], columns: list[str], sort: str, direction: str
) -> tuple[str, dict[str, Any]]:
    where, params = build_where(filters)
    selected = ", ".join(f'"{name}"' for name in columns)
    return (
        f'select {selected} from genomes where {where} order by "{sort}" {direction} nulls last,'
        " genome_id",
        params,
    )


def fetch_dicts(cursor: duckdb.DuckDBPyConnection, sql: str, params: dict) -> list[dict]:
    result = cursor.execute(sql, params)
    names = [column[0] for column in result.description]
    return [dict(zip(names, row, strict=True)) for row in result.fetchall()]


def read_count(cursor: duckdb.DuckDBPyConnection, filters: dict[str, Any]) -> int:
    where, params = build_where(filters)
    return cursor.execute(f"select count(*) from genomes where {where}", params).fetchone()[0]


def build_facet_select(name: str, filters: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    where, params = build_where({key: value for key, value in filters.items() if key != name})
    limit = TOP_RANK_VALUES if name in RANKS else "all"
    return (
        "(select coalesce(list({'value': value, 'count': count} order by count desc, value), [])"
        f' from (select "{name}" as value, count(*) as count from filtered'
        f' where {where} and "{name}" is not null group by 1'
        f" order by count desc, value limit {limit}))",
        params,
    )


def build_facets_sql(filters: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    # The text and range filters are applied once in `filtered`. Each facet then applies the
    # other facet filters but not its own, so a sidebar can offer every value of a facet.
    facet_filters = {key: value for key, value in filters.items() if key in FACET_COLUMNS}
    where, params = build_where(
        {key: value for key, value in filters.items() if key not in FACET_COLUMNS}
    )
    selects = []
    for name in FACET_COLUMNS:
        select, facet_params = build_facet_select(name, facet_filters)
        selects.append(f'{select} as "{name}"')
        params |= facet_params
    columns = ", ".join(f'"{name}"' for name in FACET_COLUMNS)
    return (
        f"with filtered as materialized (select {columns} from genomes where {where})"
        f" select {', '.join(selects)}",
        params,
    )


def is_genome_id_prefix(text: str) -> bool:
    return re.fullmatch(r"[GH]\d{1,9}", text.upper()) is not None


def stream_rows(cursor: duckdb.DuckDBPyConnection, sql: str, params: dict, delimiter: str):
    buffer = io.StringIO()
    writer = csv.writer(buffer, delimiter=delimiter, lineterminator="\n")
    try:
        result = cursor.execute(sql, params)
        writer.writerow(column[0] for column in result.description)
        while rows := result.fetchmany(10_000):
            writer.writerows(rows)
            yield buffer.getvalue()
            buffer.seek(0)
            buffer.truncate()
        yield buffer.getvalue()
    finally:
        cursor.close()


router = APIRouter(prefix="/api")


@router.get("/release")
def read_release_manifest(release: Annotated[Release, Depends(read_release)]) -> dict:
    manifest = {key: value for key, value in release.manifest.items() if key != "columns"}
    with release.con.cursor() as cursor:
        domains = cursor.execute(
            "select name, genome_count from taxa where rank = 'domain' order by name"
        ).fetchall()
    return {
        "name": release.name,
        "pinned": read_pinned_release() == release.name,
        **manifest,
        "domain_genome_counts": dict(domains),
    }


@router.get("/release/breakdown")
def read_release_breakdown(release: Annotated[Release, Depends(read_release)]) -> dict:
    return release.breakdown


@router.get("/genomes")
def search_genomes(
    cursor: Cursor,
    filters: FiltersQuery,
    sort: Column = "genome_id",
    direction: Literal["asc", "desc"] = "asc",
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = 50,
    columns: Annotated[list[Column] | None, Query()] = None,
) -> dict:
    filter_values = filters.model_dump()
    sql, params = build_select(filter_values, columns or COLUMNS, sort, direction)
    rows = fetch_dicts(
        cursor,
        f"{sql} limit $limit offset $offset",
        {**params, "limit": page_size, "offset": (page - 1) * page_size},
    )
    return {
        "total": read_count(cursor, filter_values),
        "page": page,
        "page_size": page_size,
        "rows": rows,
    }


@router.get("/genomes/export")
def export_genomes(
    release: Annotated[Release, Depends(read_release)],
    filters: FiltersQuery,
    format: Literal["tsv", "csv"] = "tsv",
    sort: Column = "genome_id",
    direction: Literal["asc", "desc"] = "asc",
    columns: Annotated[list[Column] | None, Query()] = None,
) -> StreamingResponse:
    # No row cap: the whole table is ~196k rows and rows are streamed in batches, so memory
    # stays flat. The stream owns its cursor because it outlives the request handler.
    sql, params = build_select(filters.model_dump(), columns or COLUMNS, sort, direction)
    delimiter = "\t" if format == "tsv" else ","
    return StreamingResponse(
        stream_rows(release.con.cursor(), sql, params, delimiter),
        media_type="text/tab-separated-values" if format == "tsv" else "text/csv",
        headers={"Content-Disposition": f'attachment; filename="genomes.{format}"'},
    )


@router.get("/genomes/facets")
def read_facets(cursor: Cursor, filters: FiltersQuery) -> dict[str, list[dict]]:
    sql, params = build_facets_sql(filters.model_dump())
    return fetch_dicts(cursor, sql, params)[0]


@router.get("/genomes/suggest")
def suggest(
    cursor: Cursor, q: Annotated[str, Query(min_length=1)], rank: Rank | None = None
) -> list[dict]:
    text = q.strip()
    genomes = []
    if rank is None and is_genome_id_prefix(text):
        genomes = fetch_dicts(
            cursor,
            "select 'genome' as kind, genome_id as value, null as rank, null as genome_count"
            " from genomes where starts_with(genome_id, $prefix) order by genome_id limit $limit",
            {"prefix": text.upper(), "limit": SUGGEST_LIMIT},
        )
    taxa = fetch_dicts(
        cursor,
        "select 'taxon' as kind, name as value, rank, genome_count from taxa"
        " where contains(lower(name), $text) and ($rank is null or rank = $rank)"
        " order by starts_with(lower(name), $text) desc, genome_count desc, name limit $limit",
        {"text": text.lower(), "rank": rank, "limit": SUGGEST_LIMIT - len(genomes)},
    )
    return genomes + taxa


@router.get("/genomes/{genome_id}")
def read_genome(
    cursor: Cursor,
    release: Annotated[Release, Depends(read_release)],
    genome_id: Annotated[str, PathParam(pattern=GENOME_ID_PATTERN)],
) -> dict:
    sql, params = build_select({"genome_id": genome_id}, COLUMNS, "genome_id", "asc")
    rows = fetch_dicts(cursor, sql, params)
    if not rows:
        raise HTTPException(404, f"unknown genome {genome_id}")
    genome = rows[0]
    source_url = release.manifest["source_url"]
    return {
        "genome": genome,
        "lineage": [{"rank": rank, "name": genome[rank]} for rank in RANKS],
        "links": {
            "ncbi_assembly": NCBI_ASSEMBLY_URL.format(accession=genome["assembly_accession"]),
            "release_files": [
                {"name": name, "url": source_url + name} for name in RELEASE_LINK_FILES
            ],
        },
    }
