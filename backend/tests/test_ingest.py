import json
from datetime import UTC, datetime
from pathlib import Path

import duckdb
import httpx
import pytest

from wol_website.ingest import (
    METADATA_TYPES,
    RANKS,
    create_manifest,
    ingest,
    parse_version,
    read_taxonomy,
)

FIXTURES = Path(__file__).parent / "fixtures"
BASE_URL = "https://ftp.example.org/wol3/"
RELEASE = "wol3_test_ftp"


def fixture_client(responses: dict[str, httpx.Response] | None = None) -> httpx.Client:
    def handler(request: httpx.Request) -> httpx.Response:
        relative = request.url.path.removeprefix(f"/wol3/{RELEASE}/")
        if responses and relative in responses:
            return responses[relative]
        path = FIXTURES / RELEASE / relative
        if not path.is_file():
            return httpx.Response(404)
        return httpx.Response(200, content=path.read_bytes())

    return httpx.Client(transport=httpx.MockTransport(handler))


@pytest.fixture(scope="module")
def release_dir(tmp_path_factory: pytest.TempPathFactory) -> Path:
    out = tmp_path_factory.mktemp("data")
    with fixture_client() as client:
        return ingest(client, BASE_URL, RELEASE, out)


def read_genome(release_dir: Path, genome_id: str) -> dict:
    rows = duckdb.sql(
        "select * from read_parquet($path) where genome_id = $id",
        params={"path": str(release_dir / "genomes.parquet"), "id": genome_id},
    ).to_dicts()
    assert len(rows) == 1
    return rows[0]


def test_parse_version_reads_key_value_lines():
    text = "version: 3.0.0-rc.4\nrelease: wol3_rc4\ndate: 2026-09-14\ngenomes: 196062\n"
    assert parse_version(text) == {
        "version": "3.0.0-rc.4",
        "release": "wol3_rc4",
        "date": "2026-09-14",
        "genomes": "196062",
    }


def test_read_taxonomy_splits_lineage_into_ranks(tmp_path: Path):
    path = tmp_path / "taxonomy.txt"
    path.write_text(
        "G000005825\td__Bacteria; p__Bacillota; c__Bacilli; o__Bacillales;"
        " f__Bacillaceae; g__Alkalihalophilus; s__Alkalihalophilus pseudofirmus\n"
        "G017608175\td__Archaea; p__Nanobdellota; c__Nanobdellia; o__; f__; g__; s__\n"
    )
    rows = read_taxonomy(duckdb.connect(), path).order("genome_id").to_dicts()
    assert [rows[0][rank] for rank in RANKS] == [
        "Bacteria",
        "Bacillota",
        "Bacilli",
        "Bacillales",
        "Bacillaceae",
        "Alkalihalophilus",
        "Alkalihalophilus pseudofirmus",
    ]
    assert [rows[1][rank] for rank in RANKS] == [
        "Archaea",
        "Nanobdellota",
        "Nanobdellia",
        None,
        None,
        None,
        None,
    ]


def test_read_taxonomy_leaves_ranks_null_for_malformed_lineage(tmp_path: Path):
    path = tmp_path / "taxonomy.txt"
    path.write_text("G000005825\tBacteria;Bacillota\n")
    row = read_taxonomy(duckdb.connect(), path).to_dicts()[0]
    assert [row[rank] for rank in RANKS] == [None] * 7


def test_ingest_writes_one_row_per_genome(release_dir: Path):
    count = duckdb.sql(
        "select count(*), count(distinct genome_id) from read_parquet($path)",
        params={"path": str(release_dir / "genomes.parquet")},
    ).fetchall()[0]
    assert count == (19, 19)


def test_ingest_joins_all_files_for_a_known_genome(release_dir: Path):
    genome = read_genome(release_dir, "G000005825")
    assert genome["assembly_accession"] == "GCF_000005825.2"
    assert genome["organism_name"] == "Alkalihalophilus pseudofirmus OF4"
    assert genome["seq_rel_date"].isoformat() == "2010-12-15"
    assert genome["total_gene_count"] == 4318
    assert genome["checkm2-completeness"] == 99.99
    assert genome["in_wol2"] is True
    assert genome["asm_not_live_date"] is None
    assert genome["genome_length"] == 4249288
    assert genome["genus"] == "Alkalihalophilus"
    assert genome["species"] == "Alkalihalophilus pseudofirmus"
    assert genome["n_wol3_99ani_representatives"] == 7


def test_ingest_keeps_genomes_ported_from_wol2(release_dir: Path):
    genome = read_genome(release_dir, "G000020165")
    assert genome["source"] is None
    assert genome["checkm2-completeness"] is None
    assert genome["seq_rel_date"].isoformat() == "2008-05-07"
    assert genome["species"] == "Clostridium cagae"


def test_ingest_leaves_representatives_null_for_unlisted_species(release_dir: Path):
    assert read_genome(release_dir, "G000006925")["n_wol3_99ani_representatives"] is None
    assert read_genome(release_dir, "G016184145")["n_wol3_99ani_representatives"] is None


def test_manifest_describes_the_release(release_dir: Path):
    manifest = json.loads((release_dir / "manifest.json").read_text())
    assert manifest["version"] == "3.0.0-rc.4"
    assert manifest["release"] == "wol3_rc4"
    assert manifest["date"] == "2026-09-14"
    assert manifest["source_url"] == f"{BASE_URL}{RELEASE}/"
    assert manifest["genome_count"] == 19
    assert manifest["rank_counts"] == {
        "domain": 2,
        "phylum": 7,
        "class": 10,
        "order": 14,
        "family": 15,
        "genus": 18,
        "species": 17,
    }
    names = [column["name"] for column in manifest["columns"]]
    assert names == [
        *METADATA_TYPES,
        "genome_length",
        "lineage",
        *RANKS,
        "n_wol3_99ani_representatives",
    ]
    assert datetime.fromisoformat(manifest["ingested_at"]).tzinfo == UTC


def test_create_manifest_lists_column_types():
    manifest = create_manifest(
        {"version": "1", "release": "r", "date": "d", "genomes": "2"},
        "https://ftp.example.org/wol3/r/",
        2,
        {"domain": 1},
        [("genome_id", "VARCHAR")],
        datetime(2026, 1, 2, tzinfo=UTC),
    )
    assert manifest["columns"] == [{"name": "genome_id", "type": "VARCHAR"}]
    assert manifest["ingested_at"] == "2026-01-02T00:00:00+00:00"


def test_ingest_replaces_an_existing_release(tmp_path: Path):
    stale = tmp_path / RELEASE
    stale.mkdir()
    (stale / "stale.txt").write_text("old")
    with fixture_client() as client:
        ingest(client, BASE_URL, RELEASE, tmp_path)
    assert sorted(p.name for p in stale.iterdir()) == ["genomes.parquet", "manifest.json"]
    assert [p.name for p in tmp_path.iterdir()] == [RELEASE]


def test_ingest_keeps_the_file_listing_of_the_release(tmp_path: Path):
    (tmp_path / RELEASE).mkdir()
    (tmp_path / RELEASE / "files.json").write_text('{"entries": []}')
    with fixture_client() as client:
        ingest(client, BASE_URL, RELEASE, tmp_path)
    assert (tmp_path / RELEASE / "files.json").read_text() == '{"entries": []}'


@pytest.mark.parametrize("broken_file", ["version.txt", "taxonomy/taxonomy.txt"])
def test_failed_download_leaves_existing_release_unchanged(tmp_path: Path, broken_file: str):
    live = tmp_path / RELEASE
    live.mkdir()
    (live / "genomes.parquet").write_text("live data")
    client = fixture_client({broken_file: httpx.Response(500)})
    with client, pytest.raises(httpx.HTTPStatusError):
        ingest(client, BASE_URL, RELEASE, tmp_path)
    assert [p.name for p in tmp_path.iterdir()] == [RELEASE]
    assert [p.name for p in live.iterdir()] == ["genomes.parquet"]
    assert (live / "genomes.parquet").read_text() == "live data"


def test_failed_build_leaves_existing_release_unchanged(tmp_path: Path):
    live = tmp_path / RELEASE
    live.mkdir()
    (live / "genomes.parquet").write_text("live data")
    version = (FIXTURES / RELEASE / "version.txt").read_text().replace("genomes: 19", "genomes: 20")
    client = fixture_client({"version.txt": httpx.Response(200, text=version)})
    with client, pytest.raises(ValueError, match="says 20 genomes, found 19"):
        ingest(client, BASE_URL, RELEASE, tmp_path)
    assert [p.name for p in tmp_path.iterdir()] == [RELEASE]
    assert (live / "genomes.parquet").read_text() == "live data"


def test_ingest_rejects_a_malformed_lineage(tmp_path: Path):
    taxonomy = (FIXTURES / RELEASE / "taxonomy/taxonomy.txt").read_text()
    broken = taxonomy.replace("d__Bacteria; p__Bacillota", "Bacteria;Bacillota", 1)
    client = fixture_client({"taxonomy/taxonomy.txt": httpx.Response(200, text=broken)})
    with client, pytest.raises(ValueError, match="1 genomes lack a valid lineage"):
        ingest(client, BASE_URL, RELEASE, tmp_path)
    assert list(tmp_path.iterdir()) == []
