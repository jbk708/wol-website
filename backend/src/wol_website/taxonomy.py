"""Taxonomy browser API: counts per taxon over the genomes table loaded by `genomes.py`.

A taxon is a (rank, name) pair. A taxon page counts every genome with that name at that rank,
so its count matches `/api/genomes?{rank}={name}`.
"""

from typing import Literal

import duckdb
from fastapi import APIRouter, HTTPException

from wol_website.genomes import Cursor, fetch_dicts
from wol_website.ingest import RANKS

NEXT_RANK = dict(zip(RANKS, [*RANKS[1:], None], strict=True))

REPRESENTATIVE_COLUMNS = [
    "genome_id",
    "assembly_accession",
    "organism_name",
    "assembly_level",
    "genome_length",
    "checkm2_completeness",
    "checkm2_contamination",
    "checkm2_quality_score",
]
REPRESENTATIVE_LIMIT = 10

Rank = Literal[*RANKS]


def read_children(
    cursor: duckdb.DuckDBPyConnection, child_rank: str, where: str, params: dict
) -> list[dict]:
    grandchild_rank = NEXT_RANK[child_rank]
    child_count = f'count(distinct "{grandchild_rank}")' if grandchild_rank else "null"
    return fetch_dicts(
        cursor,
        f"select '{child_rank}' as rank, \"{child_rank}\" as name, count(*) as genome_count,"
        f" {child_count} as child_count from genomes where {where}"
        " group by name order by genome_count desc, name",
        params,
    )


def read_lineage_counts(cursor: duckdb.DuckDBPyConnection, rank: str, name: str) -> list[tuple]:
    # A few names (e.g. the genus Clostridium) sit under more than one parent. Rows are one
    # per parent lineage, most genomes first, so the caller can show the main lineage.
    parents = [f'"{parent}"' for parent in RANKS[: RANKS.index(rank)]]
    return cursor.execute(
        f"select {', '.join([*parents, 'count(*) as n'])} from genomes"
        f' where "{rank}" = $name group by all order by {", ".join(["n desc", *parents])}',
        {"name": name},
    ).fetchall()


def read_representatives(cursor: duckdb.DuckDBPyConnection, species: str) -> dict:
    count = cursor.execute(
        "select max(n_wol3_99ani_representatives) from genomes where species = $name",
        {"name": species},
    ).fetchone()[0]
    columns = ", ".join(f'"{column}"' for column in REPRESENTATIVE_COLUMNS)
    genomes = fetch_dicts(
        cursor,
        f"select {columns} from genomes where species = $name"
        " order by checkm2_quality_score desc nulls last, genome_id limit $limit",
        {"name": species, "limit": REPRESENTATIVE_LIMIT},
    )
    return {"n_wol3_99ani_representatives": count, "genomes": genomes}


router = APIRouter(prefix="/api/taxonomy")


@router.get("")
def read_domains(cursor: Cursor) -> dict:
    children = read_children(cursor, "domain", "true", {})
    return {
        "genome_count": sum(child["genome_count"] for child in children),
        "children": children,
    }


# `name:path` keeps names that contain an encoded "/" routable.
@router.get("/{rank}/{name:path}")
def read_taxon(cursor: Cursor, rank: Rank, name: str) -> dict:
    lineage_counts = read_lineage_counts(cursor, rank, name)
    genome_count = sum(row[-1] for row in lineage_counts)
    if genome_count == 0:
        raise HTTPException(404, f"unknown {rank} {name}")
    parents = zip(RANKS, lineage_counts[0][:-1], strict=False)
    taxon = {
        "rank": rank,
        "name": name,
        "lineage": [{"rank": parent_rank, "name": parent} for parent_rank, parent in parents],
        "genome_count": genome_count,
        "next_rank": NEXT_RANK[rank],
        "children": [],
        "unclassified_count": 0,
        "representatives": None,
    }
    if rank == "species":
        taxon["representatives"] = read_representatives(cursor, name)
        return taxon
    children = read_children(cursor, NEXT_RANK[rank], f'"{rank}" = $name', {"name": name})
    taxon["children"] = [child for child in children if child["name"] is not None]
    taxon["unclassified_count"] = sum(
        child["genome_count"] for child in children if child["name"] is None
    )
    return taxon
