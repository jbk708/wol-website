"""Release breakdown for the home page: counts per domain over the `genomes` table.

`load_release` in `genomes.py` builds the breakdown once, so `/api/release/breakdown` only returns
a stored dict. Every count is a `counts` dict: one key per domain, plus `total`.
"""

import duckdb

from wol_website.ingest import RANKS

TOP_PHYLA = 12

ASSEMBLY_LEVELS = ["Complete Genome", "Chromosome", "Scaffold", "Contig"]

# Every WoL3 genome so far has completeness >= 90 and contamination < 5 (the release's quality
# filter), so the bins split that range finely and keep one bin for values outside it.
COMPLETENESS_EDGES = [90, 95, 99]
CONTAMINATION_EDGES = [1, 2, 5]


def read_domains(con: duckdb.DuckDBPyConnection) -> list[str]:
    rows = con.execute(
        "select distinct domain from genomes where domain is not null order by domain"
    ).fetchall()
    return [row[0] for row in rows]


def build_counts(domains: list[str], rows: list[tuple]) -> dict[str, int]:
    """Turns `(domain, count)` rows into a counts dict. A `None` domain row is the total."""
    counts = dict.fromkeys([*domains, "total"], 0)
    for domain, count in rows:
        counts["total" if domain is None else domain] = count
    return counts


def read_rank_counts(con: duckdb.DuckDBPyConnection, domains: list[str]) -> dict:
    distinct = ", ".join(f'count(distinct "{rank}")' for rank in RANKS[1:])
    rows = con.execute(
        f"select grouping(domain) = 1 as is_total, domain, count(*), {distinct} from genomes"
        " group by grouping sets ((domain), ())"
    ).fetchall()
    by_domain = {
        None if is_total else domain: values
        for is_total, domain, *values in rows
        if is_total or domain is not None
    }

    def counts_at(index: int) -> dict[str, int]:
        return build_counts(
            domains, [(domain, values[index]) for domain, values in by_domain.items()]
        )

    return {
        "genome_counts": counts_at(0),
        "ranks": [
            {"rank": rank, "counts": counts_at(index)} for index, rank in enumerate(RANKS[1:], 1)
        ],
    }


def read_top_phyla(con: duckdb.DuckDBPyConnection, limit: int) -> dict:
    rows = con.execute(
        "select phylum, domain, count(*) as genome_count, count(distinct genus),"
        " count(distinct species) from genomes where phylum is not null"
        " group by phylum, domain order by genome_count desc, phylum"
    ).fetchall()
    names = ["name", "domain", "genome_count", "genus_count", "species_count"]
    top = [dict(zip(names, row, strict=True)) for row in rows[:limit]]
    other = {}
    for _, domain, genome_count, *_ in rows[limit:]:
        entry = other.setdefault(domain, {"domain": domain, "phylum_count": 0, "genome_count": 0})
        entry["phylum_count"] += 1
        entry["genome_count"] += genome_count
    return {"top_phyla": top, "other_phyla": sorted(other.values(), key=lambda e: e["domain"])}


def read_value_counts(
    con: duckdb.DuckDBPyConnection, domains: list[str], expression: str
) -> dict[object, dict[str, int]]:
    """Counts per value of a SQL expression on `genomes`, split by domain."""
    rows = con.execute(
        f"select {expression} as value, grouping(domain) = 1 as is_total, domain, count(*)"
        " from genomes group by grouping sets ((value, domain), (value))"
    ).fetchall()
    grouped: dict[object, list[tuple]] = {}
    for value, is_total, domain, count in rows:
        if is_total or domain is not None:
            grouped.setdefault(value, []).append((None if is_total else domain, count))
    return {value: build_counts(domains, pairs) for value, pairs in grouped.items()}


def read_category(
    con: duckdb.DuckDBPyConnection, domains: list[str], column: str, order: list[str]
) -> list[dict]:
    counts = read_value_counts(con, domains, f'"{column}"')
    known = [value for value in order if value in counts]
    rest = sorted(
        (value for value in counts if value not in order),
        key=lambda value: (value is None, -counts[value]["total"]),
    )
    return [{"value": value, "counts": counts[value]} for value in [*known, *rest]]


def read_bins(
    con: duckdb.DuckDBPyConnection, domains: list[str], column: str, edges: list[float]
) -> dict:
    cases = " ".join(f'when "{column}" < {edge} then {index}' for index, edge in enumerate(edges))
    counts = read_value_counts(
        con, domains, f'case when "{column}" is null then null {cases} else {len(edges)} end'
    )
    bounds = zip([None, *edges], [*edges, None], strict=True)
    empty = build_counts(domains, [])
    return {
        "bins": [
            {"min": low, "max": high, "counts": counts.get(index, empty)}
            for index, (low, high) in enumerate(bounds)
        ],
        "no_value": counts.get(None, empty),
    }


def read_breakdown(con: duckdb.DuckDBPyConnection, top_phyla: int = TOP_PHYLA) -> dict:
    domains = read_domains(con)
    return {
        "domains": domains,
        **read_rank_counts(con, domains),
        **read_top_phyla(con, top_phyla),
        "assembly_level": read_category(con, domains, "assembly_level", ASSEMBLY_LEVELS),
        "source": read_category(con, domains, "source", ["refseq", "genbank"]),
        "checkm2_completeness": read_bins(con, domains, "checkm2_completeness", COMPLETENESS_EDGES),
        "checkm2_contamination": read_bins(
            con, domains, "checkm2_contamination", CONTAMINATION_EDGES
        ),
        "in_wol2": read_value_counts(con, domains, "in_wol2").get(True, build_counts(domains, [])),
    }
