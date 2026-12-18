from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from wol_website.app import app
from wol_website.breakdown import read_breakdown
from wol_website.genomes import Release, load_release, read_release
from wol_website.ingest import create_release_dir

FIXTURE_RELEASE = Path(__file__).parent / "fixtures" / "wol3_test_ftp"
SOURCE_URL = "https://ftp.example.org/wol3/wol3_test_ftp/"


def counts(archaea: int, bacteria: int) -> dict[str, int]:
    return {"Archaea": archaea, "Bacteria": bacteria, "total": archaea + bacteria}


@pytest.fixture(scope="module")
def release(tmp_path_factory: pytest.TempPathFactory) -> Release:
    release_dir = tmp_path_factory.mktemp("data") / "wol3_test_ftp"
    create_release_dir(FIXTURE_RELEASE, SOURCE_URL, release_dir)
    return load_release(release_dir)


@pytest.fixture(scope="module")
def breakdown(release: Release) -> dict:
    app.dependency_overrides[read_release] = lambda: release
    yield TestClient(app).get("/api/release/breakdown").json()
    app.dependency_overrides.clear()


def test_breakdown_counts_genomes_and_taxa_per_domain(breakdown: dict):
    assert breakdown["domains"] == ["Archaea", "Bacteria"]
    assert breakdown["genome_counts"] == counts(4, 15)
    ranks = {row["rank"]: row["counts"] for row in breakdown["ranks"]}
    assert list(ranks) == ["phylum", "class", "order", "family", "genus", "species"]
    assert ranks["phylum"] == counts(3, 4)
    assert ranks["genus"] == counts(3, 15)
    assert ranks["species"] == counts(2, 15)


def test_breakdown_lists_phyla_by_genome_count(breakdown: dict):
    assert breakdown["top_phyla"][:2] == [
        {
            "name": "Pseudomonadota",
            "domain": "Bacteria",
            "genome_count": 7,
            "genus_count": 7,
            "species_count": 7,
        },
        {
            "name": "Bacillota",
            "domain": "Bacteria",
            "genome_count": 5,
            "genus_count": 5,
            "species_count": 5,
        },
    ]
    assert len(breakdown["top_phyla"]) == 7
    assert breakdown["other_phyla"] == []


def test_breakdown_folds_phyla_past_the_limit_into_other_per_domain(release: Release):
    breakdown = read_breakdown(release.con, top_phyla=2)
    assert [phylum["name"] for phylum in breakdown["top_phyla"]] == ["Pseudomonadota", "Bacillota"]
    assert breakdown["other_phyla"] == [
        {"domain": "Archaea", "phylum_count": 3, "genome_count": 4},
        {"domain": "Bacteria", "phylum_count": 2, "genome_count": 3},
    ]


def test_breakdown_counts_assembly_levels_in_assembly_order(breakdown: dict):
    assert breakdown["assembly_level"] == [
        {"value": "Complete Genome", "counts": counts(2, 14)},
        {"value": "Contig", "counts": counts(2, 1)},
    ]


def test_breakdown_counts_sources_with_missing_source_last(breakdown: dict):
    assert breakdown["source"] == [
        {"value": "refseq", "counts": counts(2, 14)},
        {"value": "genbank", "counts": counts(2, 0)},
        {"value": None, "counts": counts(0, 1)},
    ]


def test_breakdown_bins_checkm2_completeness(breakdown: dict):
    assert breakdown["checkm2_completeness"] == {
        "bins": [
            {"min": None, "max": 90, "counts": counts(0, 0)},
            {"min": 90, "max": 95, "counts": counts(0, 0)},
            {"min": 95, "max": 99, "counts": counts(2, 0)},
            {"min": 99, "max": None, "counts": counts(2, 14)},
        ],
        "no_value": counts(0, 1),
    }


def test_breakdown_bins_checkm2_contamination(breakdown: dict):
    assert breakdown["checkm2_contamination"] == {
        "bins": [
            {"min": None, "max": 1, "counts": counts(3, 12)},
            {"min": 1, "max": 2, "counts": counts(0, 2)},
            {"min": 2, "max": 5, "counts": counts(1, 0)},
            {"min": 5, "max": None, "counts": counts(0, 0)},
        ],
        "no_value": counts(0, 1),
    }


def test_breakdown_counts_genomes_in_wol2(breakdown: dict):
    assert breakdown["in_wol2"] == counts(2, 15)
