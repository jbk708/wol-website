"""Release breakdown for the home page: genome and taxon counts over the `genomes` table.

`load_release` in `genomes.py` builds the breakdown once, so `/api/release/breakdown` only returns
a stored dict.
"""

import duckdb

from wol_website.ingest import RANKS

TOP_PHYLA = 12

ASSEMBLY_LEVELS = ["Complete Genome", "Chromosome", "Scaffold", "Contig"]

# Every WoL3 genome so far has completeness >= 90 and contamination < 5 (the release's quality
# filter), so the bins split that range finely and keep one bin for values outside it.
COMPLETENESS_EDGES = [90, 95, 99]
CONTAMINATION_EDGES = [1, 2, 5]


def read_rank_counts(con: duckdb.DuckDBPyConnection) -> dict:
    distinct = ", ".join(f'count(distinct "{rank}")' for rank in RANKS[1:])
    genome_count, *rank_counts = con.execute(f"select count(*), {distinct} from genomes").fetchone()
    return {
        "genome_count": genome_count,
        "ranks": [
            {"rank": rank, "count": count}
            for rank, count in zip(RANKS[1:], rank_counts, strict=True)
        ],
    }


def read_top_phyla(con: duckdb.DuckDBPyConnection, limit: int) -> dict:
    rows = con.execute(
        "select phylum, count(*) as genome_count, count(distinct genus),"
        " count(distinct species) from genomes where phylum is not null"
        " group by phylum order by genome_count desc, phylum"
    ).fetchall()
    names = ["name", "genome_count", "genus_count", "species_count"]
    rest = rows[limit:]
    return {
        "top_phyla": [dict(zip(names, row, strict=True)) for row in rows[:limit]],
        "other_phyla": {
            "phylum_count": len(rest),
            "genome_count": sum(row[1] for row in rest),
        },
    }


def read_value_counts(con: duckdb.DuckDBPyConnection, expression: str) -> dict[object, int]:
    rows = con.execute(
        f"select {expression} as value, count(*) from genomes group by value"
    ).fetchall()
    return dict(rows)


def read_category(con: duckdb.DuckDBPyConnection, column: str, order: list[str]) -> list[dict]:
    counts = read_value_counts(con, f'"{column}"')
    known = [value for value in order if value in counts]
    rest = sorted(
        (value for value in counts if value not in order),
        key=lambda value: (value is None, -counts[value]),
    )
    return [{"value": value, "count": counts[value]} for value in [*known, *rest]]


def read_bins(con: duckdb.DuckDBPyConnection, column: str, edges: list[float]) -> dict:
    cases = " ".join(f'when "{column}" < {edge} then {index}' for index, edge in enumerate(edges))
    counts = read_value_counts(
        con, f'case when "{column}" is null then null {cases} else {len(edges)} end'
    )
    bounds = zip([None, *edges], [*edges, None], strict=True)
    return {
        "bins": [
            {"min": low, "max": high, "count": counts.get(index, 0)}
            for index, (low, high) in enumerate(bounds)
        ],
        "no_value": counts.get(None, 0),
    }


def read_breakdown(con: duckdb.DuckDBPyConnection, top_phyla: int = TOP_PHYLA) -> dict:
    return {
        **read_rank_counts(con),
        **read_top_phyla(con, top_phyla),
        "assembly_level": read_category(con, "assembly_level", ASSEMBLY_LEVELS),
        "source": read_category(con, "source", ["refseq", "genbank"]),
        "checkm2_completeness": read_bins(con, "checkm2_completeness", COMPLETENESS_EDGES),
        "checkm2_contamination": read_bins(con, "checkm2_contamination", CONTAMINATION_EDGES),
    }
