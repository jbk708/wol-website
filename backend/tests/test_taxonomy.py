from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from wol_website.app import app
from wol_website.genomes import load_release, read_release
from wol_website.ingest import create_release_dir

FIXTURE_RELEASE = Path(__file__).parent / "fixtures" / "wol3_test_ftp"
SOURCE_URL = "https://ftp.example.org/wol3/wol3_test_ftp/"


@pytest.fixture(scope="module")
def client(tmp_path_factory: pytest.TempPathFactory):
    release_dir = tmp_path_factory.mktemp("data") / "wol3_test_ftp"
    create_release_dir(FIXTURE_RELEASE, SOURCE_URL, release_dir)
    release = load_release(release_dir)
    app.dependency_overrides[read_release] = lambda: release
    yield TestClient(app)
    app.dependency_overrides.clear()


def read_taxon(client: TestClient, rank: str, name: str) -> dict:
    response = client.get(f"/api/taxonomy/{rank}/{name}")
    assert response.status_code == 200, response.text
    return response.json()


def test_root_lists_domains_largest_first(client: TestClient):
    root = client.get("/api/taxonomy").json()
    assert root["genome_count"] == 19
    assert root["children"] == [
        {"rank": "domain", "name": "Bacteria", "genome_count": 15, "child_count": 4},
        {"rank": "domain", "name": "Archaea", "genome_count": 4, "child_count": 3},
    ]


def test_domain_has_no_lineage_and_lists_phyla(client: TestClient):
    taxon = read_taxon(client, "domain", "Bacteria")
    assert taxon["lineage"] == []
    assert taxon["genome_count"] == 15
    assert taxon["next_rank"] == "phylum"
    assert taxon["children"][0] == {
        "rank": "phylum",
        "name": "Pseudomonadota",
        "genome_count": 7,
        "child_count": 2,
    }
    assert [child["name"] for child in taxon["children"]] == [
        "Pseudomonadota",
        "Bacillota",
        "Actinomycetota",
        "Bacteroidota",
    ]


def test_child_counts_sum_to_genome_count(client: TestClient):
    for rank, name in [("domain", "Bacteria"), ("phylum", "Nanobdellota"), ("genus", "JACPJP01")]:
        taxon = read_taxon(client, rank, name)
        children = sum(child["genome_count"] for child in taxon["children"])
        assert children + taxon["unclassified_count"] == taxon["genome_count"]


def test_counts_genomes_without_a_name_at_the_next_rank(client: TestClient):
    taxon = read_taxon(client, "class", "Nanobdellia")
    assert taxon["genome_count"] == 2
    assert taxon["unclassified_count"] == 1
    assert [child["name"] for child in taxon["children"]] == ["Woesearchaeales"]


def test_lineage_lists_parents_from_domain(client: TestClient):
    taxon = read_taxon(client, "genus", "Vibrio")
    assert taxon["lineage"] == [
        {"rank": "domain", "name": "Bacteria"},
        {"rank": "phylum", "name": "Pseudomonadota"},
        {"rank": "class", "name": "Gammaproteobacteria"},
        {"rank": "order", "name": "Enterobacterales"},
        {"rank": "family", "name": "Vibrionaceae"},
    ]
    assert taxon["children"] == [
        {"rank": "species", "name": "Vibrio cholerae", "genome_count": 1, "child_count": None}
    ]


def test_species_with_spaces_shows_representative_genomes(client: TestClient):
    taxon = read_taxon(client, "species", "Vibrio cholerae")
    assert taxon["name"] == "Vibrio cholerae"
    assert taxon["lineage"][-1] == {"rank": "genus", "name": "Vibrio"}
    assert taxon["next_rank"] is None
    assert taxon["children"] == []
    representatives = taxon["representatives"]
    assert representatives["n_wol3_99ani_representatives"] == 786
    assert representatives["genomes"][0]["genome_id"] == "G000006745"
    assert representatives["genomes"][0]["checkm2_quality_score"] == 99.25


def test_encoded_name_is_decoded(client: TestClient):
    response = client.get("/api/taxonomy/species/Vibrio%20cholerae")
    assert response.json()["genome_count"] == 1


def test_only_species_have_representatives(client: TestClient):
    assert read_taxon(client, "genus", "Vibrio")["representatives"] is None


def test_unknown_name_returns_404(client: TestClient):
    assert client.get("/api/taxonomy/genus/Nosuchgenus").status_code == 404
    assert client.get("/api/taxonomy/domain/Eukaryota").status_code == 404


def test_name_at_the_wrong_rank_returns_404(client: TestClient):
    assert client.get("/api/taxonomy/phylum/Vibrio").status_code == 404


def test_unknown_rank_returns_422(client: TestClient):
    assert client.get("/api/taxonomy/kingdom/Bacteria").status_code == 422


def test_name_with_a_slash_returns_404_not_405(client: TestClient):
    assert client.get("/api/taxonomy/genus/a%2Fb").status_code == 404
