"""Build versioned Parquet tables from one WoL3 FTP release.

Usage: uv run python -m wol_website.ingest --release wol3_rc4_ftp --out ../data
"""

import argparse
import json
import shutil
import tempfile
import time
from datetime import UTC, datetime
from pathlib import Path

import duckdb
import httpx

DEFAULT_BASE_URL = "https://ftp.microbio.me/wol3/"

RELEASE_FILES = [
    "version.txt",
    "metadata/metadata.txt",
    "metadata/genome_length.txt",
    "metadata/genome_representatives_per_species.tsv",
    "taxonomy/taxonomy.txt",
]

RANKS = ["domain", "phylum", "class", "order", "family", "genus", "species"]

LINEAGE_PATTERN = "^" + "; ".join(f"{rank[0]}__([^;]*)" for rank in RANKS) + "$"

METADATA_TYPES = {
    "genome_id": "VARCHAR",
    "assembly_accession": "VARCHAR",
    "bioproject": "VARCHAR",
    "biosample": "VARCHAR",
    "wgs_master": "VARCHAR",
    "refseq_category": "VARCHAR",
    "taxid": "BIGINT",
    "species_taxid": "BIGINT",
    "organism_name": "VARCHAR",
    "infraspecific_name": "VARCHAR",
    "isolate": "VARCHAR",
    "version_status": "VARCHAR",
    "assembly_level": "VARCHAR",
    "release_type": "VARCHAR",
    "genome_rep": "VARCHAR",
    "seq_rel_date": "DATE",
    "asm_name": "VARCHAR",
    "asm_submitter": "VARCHAR",
    "gbrs_paired_asm": "VARCHAR",
    "paired_asm_comp": "VARCHAR",
    "ftp_path": "VARCHAR",
    "excluded_from_refseq": "VARCHAR",
    "relation_to_type_material": "VARCHAR",
    "asm_not_live_date": "VARCHAR",
    "assembly_type": "VARCHAR",
    "group": "VARCHAR",
    "genome_size_ungapped": "BIGINT",
    "gc_percent": "DOUBLE",
    "replicon_count": "BIGINT",
    "scaffold_count": "BIGINT",
    "contig_count": "BIGINT",
    "annotation_provider": "VARCHAR",
    "annotation_name": "VARCHAR",
    "annotation_date": "DATE",
    "total_gene_count": "BIGINT",
    "protein_coding_gene_count": "BIGINT",
    "non_coding_gene_count": "BIGINT",
    "pubmed_id": "VARCHAR",
    "checkm2-completeness": "DOUBLE",
    "checkm2-contamination": "DOUBLE",
    "checkm2-quality-score": "DOUBLE",
    "source": "VARCHAR",
    "ani_taxonomy_check_status": "VARCHAR",
    "fcs_fraction_contaminated": "DOUBLE",
    "marker_gene_cts": "BIGINT",
    "5S_counts": "BIGINT",
    "16S_counts": "BIGINT",
    "23S_counts": "BIGINT",
    "in_wol2": "BOOLEAN",
}


def download_file(client: httpx.Client, url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with client.stream("GET", url) as response:
        response.raise_for_status()
        with dest.open("wb") as f:
            for chunk in response.iter_bytes():
                f.write(chunk)


def download_release(client: httpx.Client, release_url: str, dest: Path) -> None:
    for name in RELEASE_FILES:
        download_file(client, release_url + name, dest / name)


def parse_version(text: str) -> dict[str, str]:
    pairs = (line.split(":", 1) for line in text.splitlines() if ":" in line)
    return {key.strip(): value.strip() for key, value in pairs}


def read_metadata(con: duckdb.DuckDBPyConnection, path: Path) -> duckdb.DuckDBPyRelation:
    raw = con.sql(
        "select * from read_csv($path, delim='\t', header=true, quote='\"', all_varchar=true)",
        params={"path": str(path)},
    )
    if raw.columns != list(METADATA_TYPES):
        raise ValueError(f"unexpected metadata columns: {raw.columns}")
    # Missing values are "na" or empty, and some cells carry trailing spaces ("na        ").
    casts = ", ".join(
        f"cast(nullif(nullif(trim(\"{name}\"), 'na'), '') as {type_}) as \"{name}\""
        for name, type_ in METADATA_TYPES.items()
    )
    return con.sql(f"select {casts} from raw")


def read_taxonomy(con: duckdb.DuckDBPyConnection, path: Path) -> duckdb.DuckDBPyRelation:
    rank_columns = ", ".join(f'nullif(ranks."{rank}", \'\') as "{rank}"' for rank in RANKS)
    return con.sql(
        f"select genome_id, lineage, {rank_columns} from ("
        f"  select *, regexp_extract(lineage, '{LINEAGE_PATTERN}', {RANKS!r}) as ranks"
        "   from read_csv($path, delim='\t', header=false, quote='',"
        "   columns={'genome_id': 'VARCHAR', 'lineage': 'VARCHAR'}))",
        params={"path": str(path)},
    )


def read_genome_lengths(con: duckdb.DuckDBPyConnection, path: Path) -> duckdb.DuckDBPyRelation:
    return con.sql(
        "select * from read_csv($path, delim='\t', header=false,"
        " columns={'genome_id': 'VARCHAR', 'genome_length': 'BIGINT'})",
        params={"path": str(path)},
    )


def read_representatives(con: duckdb.DuckDBPyConnection, path: Path) -> duckdb.DuckDBPyRelation:
    return con.sql(
        "select * from read_csv($path, delim='\t', header=true, quote='',"
        " columns={'species': 'VARCHAR', 'n_wol3_99ani_representatives': 'BIGINT'})",
        params={"path": str(path)},
    )


def join_genomes(
    con: duckdb.DuckDBPyConnection,
    metadata: duckdb.DuckDBPyRelation,
    lengths: duckdb.DuckDBPyRelation,
    taxonomy: duckdb.DuckDBPyRelation,
    representatives: duckdb.DuckDBPyRelation,
) -> duckdb.DuckDBPyRelation:
    return con.sql(
        "select m.*, l.genome_length, t.* exclude (genome_id), r.n_wol3_99ani_representatives"
        " from metadata m"
        " left join lengths l using (genome_id)"
        " left join taxonomy t using (genome_id)"
        " left join representatives r on r.species = t.species"
        " order by genome_id"
    )


def read_genomes(con: duckdb.DuckDBPyConnection, source: Path) -> duckdb.DuckDBPyRelation:
    return join_genomes(
        con,
        read_metadata(con, source / "metadata/metadata.txt"),
        read_genome_lengths(con, source / "metadata/genome_length.txt"),
        read_taxonomy(con, source / "taxonomy/taxonomy.txt"),
        read_representatives(con, source / "metadata/genome_representatives_per_species.tsv"),
    )


def read_rank_counts(con: duckdb.DuckDBPyConnection, parquet: Path) -> dict[str, int]:
    counts = ", ".join(f'count(distinct "{rank}")' for rank in RANKS)
    row = con.sql(f"select {counts} from read_parquet($path)", params={"path": str(parquet)})
    return dict(zip(RANKS, row.fetchall()[0], strict=True))


def check_genomes(con: duckdb.DuckDBPyConnection, parquet: Path, expected_count: int) -> None:
    count, missing_lineage, missing_length = con.sql(
        "select count(*), count(*) filter (domain is null),"
        " count(*) filter (genome_length is null) from read_parquet($path)",
        params={"path": str(parquet)},
    ).fetchall()[0]
    if count != expected_count:
        raise ValueError(f"version.txt says {expected_count} genomes, found {count}")
    if missing_lineage or missing_length:
        raise ValueError(
            f"{missing_lineage} genomes lack a valid lineage, {missing_length} lack a length"
        )


def create_manifest(
    version: dict[str, str],
    source_url: str,
    genome_count: int,
    rank_counts: dict[str, int],
    columns: list[tuple[str, str]],
    ingested_at: datetime,
) -> dict:
    return {
        "version": version["version"],
        "release": version["release"],
        "date": version["date"],
        "source_url": source_url,
        "genome_count": genome_count,
        "rank_counts": rank_counts,
        "columns": [{"name": name, "type": type_} for name, type_ in columns],
        "ingested_at": ingested_at.isoformat(timespec="seconds"),
    }


def create_release_dir(source: Path, source_url: str, dest: Path) -> None:
    version = parse_version((source / "version.txt").read_text())
    genome_count = int(version["genomes"])
    parquet = dest / "genomes.parquet"
    dest.mkdir()
    with duckdb.connect() as con:
        genomes = read_genomes(con, source)
        genomes.write_parquet(str(parquet), compression="zstd")
        check_genomes(con, parquet, genome_count)
        manifest = create_manifest(
            version,
            source_url,
            genome_count,
            read_rank_counts(con, parquet),
            [
                (name, str(type_))
                for name, type_ in zip(genomes.columns, genomes.types, strict=True)
            ],
            datetime.now(UTC),
        )
    (dest / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")


def replace_dir(staged: Path, target: Path, backup: Path) -> None:
    # A directory cannot be renamed over a non-empty one, so the old release moves
    # aside first. Readers may see no release dir for the moment between the renames.
    if target.exists():
        target.rename(backup)
    try:
        staged.rename(target)
    except OSError:
        if backup.exists():
            backup.rename(target)
        raise


def keep_file_listing(target: Path, staged: Path) -> None:
    # The file listing (ftp_listing.py) is built separately; carry it over so the swap
    # does not leave the release without one.
    if (target / "files.json").is_file():
        shutil.copy2(target / "files.json", staged / "files.json")


def ingest(client: httpx.Client, base_url: str, release: str, out: Path) -> Path:
    out.mkdir(parents=True, exist_ok=True)
    target = out / release
    release_url = f"{base_url.rstrip('/')}/{release}/"
    work = Path(tempfile.mkdtemp(prefix=f".{release}.", dir=out))
    try:
        download_release(client, release_url, work / "source")
        create_release_dir(work / "source", release_url, work / release)
        keep_file_listing(target, work / release)
        replace_dir(work / release, target, work / "previous")
    finally:
        shutil.rmtree(work)
    return target


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Parquet tables from a WoL3 FTP release.")
    parser.add_argument("--release", required=True, help="FTP release directory, e.g. wol3_rc4_ftp")
    parser.add_argument("--out", required=True, type=Path, help="data directory")
    parser.add_argument("--base-url", default=DEFAULT_BASE_URL)
    args = parser.parse_args()
    start = time.monotonic()
    with httpx.Client(timeout=60, follow_redirects=True) as client:
        target = ingest(client, args.base_url, args.release, args.out)
    print(f"wrote {target} in {time.monotonic() - start:.1f} s")


if __name__ == "__main__":
    main()
