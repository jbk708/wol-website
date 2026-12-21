from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from wol_website.app import app
from wol_website.breakdown import read_breakdown
from wol_website.genomes import Release, load_release, read_release
from wol_website.ingest import create_release_dir

FIXTURE_RELEASE = Path(__file__).parent / "fixtures" / "wol3_test_ftp"
SOURCE_URL = "https://ftp.example.org/wol3/wol3_test_ftp/"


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


def test_breakdown_counts_genomes_and_taxa(breakdown: dict):
    assert breakdown["genome_count"] == 19
    ranks = {row["rank"]: row["count"] for row in breakdown["ranks"]}
    assert list(ranks) == ["phylum", "class", "order", "family", "genus", "species"]
    assert ranks["phylum"] == 7
    assert ranks["genus"] == 18
    assert ranks["species"] == 17


def test_breakdown_lists_phyla_by_genome_count(breakdown: dict):
    assert breakdown["top_phyla"][:2] == [
        {"name": "Pseudomonadota", "genome_count": 7, "genus_count": 7, "species_count": 7},
        {"name": "Bacillota", "genome_count": 5, "genus_count": 5, "species_count": 5},
    ]
    assert len(breakdown["top_phyla"]) == 7
    assert breakdown["other_phyla"] == {"phylum_count": 0, "genome_count": 0}


def test_breakdown_folds_phyla_past_the_limit_into_other(release: Release):
    breakdown = read_breakdown(release.con, top_phyla=2)
    assert [phylum["name"] for phylum in breakdown["top_phyla"]] == ["Pseudomonadota", "Bacillota"]
    assert breakdown["other_phyla"] == {"phylum_count": 5, "genome_count": 7}


def test_breakdown_counts_assembly_levels_in_assembly_order(breakdown: dict):
    assert breakdown["assembly_level"] == [
        {"value": "Complete Genome", "count": 16},
        {"value": "Contig", "count": 3},
    ]


def test_breakdown_counts_sources_with_missing_source_last(breakdown: dict):
    assert breakdown["source"] == [
        {"value": "refseq", "count": 16},
        {"value": "genbank", "count": 2},
        {"value": None, "count": 1},
    ]


def test_breakdown_bins_checkm2_completeness(breakdown: dict):
    assert breakdown["checkm2_completeness"] == {
        "bins": [
            {"min": None, "max": 90, "count": 0},
            {"min": 90, "max": 95, "count": 0},
            {"min": 95, "max": 99, "count": 2},
            {"min": 99, "max": None, "count": 16},
        ],
        "no_value": 1,
    }


def test_breakdown_bins_checkm2_contamination(breakdown: dict):
    assert breakdown["checkm2_contamination"] == {
        "bins": [
            {"min": None, "max": 1, "count": 15},
            {"min": 1, "max": 2, "count": 2},
            {"min": 2, "max": 5, "count": 1},
            {"min": 5, "max": None, "count": 0},
        ],
        "no_value": 1,
    }
