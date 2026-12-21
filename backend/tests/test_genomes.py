import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from wol_website.app import app
from wol_website.genomes import (
    COLUMNS,
    MAX_PAGE_SIZE,
    find_latest_release,
    load_release,
    read_release,
)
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


def search(client: TestClient, **params) -> dict:
    response = client.get("/api/genomes", params=params)
    assert response.status_code == 200, response.text
    return response.json()


def ids(result: dict) -> list[str]:
    return [row["genome_id"] for row in result["rows"]]


def write_manifest(data_dir: Path, name: str, date: str, version: str = "3.0.0-rc.4") -> None:
    (data_dir / name).mkdir()
    (data_dir / name / "manifest.json").write_text(json.dumps({"date": date, "version": version}))


def test_find_latest_release_uses_manifest_date(tmp_path: Path):
    write_manifest(tmp_path, "wol3_rc9_ftp", "2026-01-01")
    write_manifest(tmp_path, "wol3_rc4_ftp", "2026-09-14")
    assert find_latest_release(tmp_path) == tmp_path / "wol3_rc4_ftp"


def test_find_latest_release_breaks_date_ties_by_version(tmp_path: Path):
    write_manifest(tmp_path, "wol3_rc10_ftp", "2026-09-14", "3.0.0-rc.10")
    write_manifest(tmp_path, "wol3_rc4_ftp", "2026-09-14", "3.0.0-rc.4")
    assert find_latest_release(tmp_path) == tmp_path / "wol3_rc10_ftp"


def test_find_latest_release_is_none_for_empty_dir(tmp_path: Path):
    assert find_latest_release(tmp_path) is None


def test_release_returns_manifest_without_columns(client: TestClient):
    release = client.get("/api/release").json()
    assert release["name"] == "wol3_test_ftp"
    assert release["version"] == "3.0.0-rc.4"
    assert release["genome_count"] == 19
    assert release["rank_counts"]["domain"] == 2
    assert release["domain_genome_counts"] == {"Archaea": 4, "Bacteria": 15}
    assert "columns" not in release


def test_search_without_filters_returns_first_page_of_all_genomes(client: TestClient):
    result = search(client)
    assert result["total"] == 19
    assert result["page"] == 1
    assert len(result["rows"]) == 19
    assert ids(result)[0] == "G000005825"
    assert list(result["rows"][0]) == COLUMNS


def test_search_uses_api_column_names(client: TestClient):
    row = search(client, q="G000005825")["rows"][0]
    assert row["checkm2_completeness"] == 99.99
    assert row["rrna_5s_count"] == 8
    assert "checkm2-completeness" not in row
    assert "search_text" not in row


@pytest.mark.parametrize(
    ("q", "expected"),
    [
        ("g000006605", ["G000006605"]),
        ("GCA_016184145", ["G016184145"]),
        ("corynebacterium JEIKEIUM", ["G000006605"]),
        ("Woesearchaeales", ["G016184145"]),
        ("  nanobdellota ", ["G016184145", "G017608175"]),
        ("no such genome", []),
    ],
)
def test_search_text_matches_ids_names_and_ranks(client: TestClient, q: str, expected: list):
    assert ids(search(client, q=q)) == expected


def test_search_text_treats_wildcards_literally(client: TestClient):
    assert search(client, q="%")["total"] == 0
    assert search(client, q="GCA_")["total"] == 2


def test_rank_filter_is_exact(client: TestClient):
    assert ids(search(client, order="Xanthomonadales")) == ["G000006725", "G000007145"]
    assert search(client, order="xanthomonadales")["total"] == 0
    assert search(client, phylum="Bacillota", genus="Clostridium")["total"] == 1


def test_range_filters_are_inclusive(client: TestClient):
    result = search(client, min_contig_count=38, max_contig_count=97)
    assert ids(result) == ["G016184145", "G017608175"]
    assert search(client, max_checkm2_contamination=0.03)["total"] == 3


def test_range_filter_excludes_null_values(client: TestClient):
    assert "G000020165" not in ids(search(client, min_checkm2_completeness=0))


def test_category_filter_accepts_several_values(client: TestClient):
    assert ids(search(client, source="genbank")) == ["G016184145", "G017608175"]
    assert search(client, source=["genbank", "refseq"])["total"] == 18
    assert search(client, refseq_category="reference genome")["total"] == 6


def test_boolean_filter(client: TestClient):
    assert ids(search(client, in_wol2=False)) == ["G016184145", "G017608175"]


def test_sort_descending_puts_nulls_last(client: TestClient):
    result = search(client, sort="checkm2_completeness", direction="desc")
    completeness = [row["checkm2_completeness"] for row in result["rows"]]
    assert completeness[:5] == [100.0] * 5
    assert completeness[-1] is None
    assert ids(result)[:2] == ["G000006745", "G000006845"]


def test_sort_by_rank_column(client: TestClient):
    result = search(client, sort="order", direction="asc", columns=["genome_id", "order"])
    assert result["rows"][0] == {"genome_id": "G000005825", "order": "Bacillales"}


def test_bad_sort_column_is_422(client: TestClient):
    assert client.get("/api/genomes", params={"sort": "search_text"}).status_code == 422
    assert client.get("/api/genomes", params={"sort": "1; drop table"}).status_code == 422
    assert client.get("/api/genomes", params={"direction": "up"}).status_code == 422


def test_columns_selects_and_orders_fields(client: TestClient):
    result = search(client, columns=["species", "genome_id"], page_size=1)
    assert result["rows"] == [
        {"species": "Alkalihalophilus pseudofirmus", "genome_id": "G000005825"}
    ]


def test_columns_can_select_the_99ani_count(client: TestClient):
    result = search(client, q="G000005825", columns=["genome_id", "n_wol3_99ani_representatives"])
    assert result["rows"] == [{"genome_id": "G000005825", "n_wol3_99ani_representatives": 7}]


def test_unknown_column_is_422(client: TestClient):
    assert client.get("/api/genomes", params={"columns": "nope"}).status_code == 422


def test_pagination_returns_later_pages(client: TestClient):
    first = search(client, page_size=5)
    last = search(client, page_size=5, page=4)
    assert first["total"] == last["total"] == 19
    assert len(first["rows"]) == 5
    assert len(last["rows"]) == 4
    assert search(client, page_size=5, page=5)["rows"] == []


@pytest.mark.parametrize(
    "params", [{"page": 0}, {"page_size": 0}, {"page_size": MAX_PAGE_SIZE + 1}]
)
def test_pagination_bounds_are_422(client: TestClient, params: dict):
    assert client.get("/api/genomes", params=params).status_code == 422


def test_detail_returns_record_lineage_and_links(client: TestClient):
    detail = client.get("/api/genomes/G000005825").json()
    assert detail["genome"]["organism_name"] == "Alkalihalophilus pseudofirmus OF4"
    assert detail["lineage"][0] == {"rank": "domain", "name": "Bacteria"}
    assert detail["lineage"][-1] == {"rank": "species", "name": "Alkalihalophilus pseudofirmus"}
    links = detail["links"]
    assert links["ncbi_assembly"] == "https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_000005825.2/"
    assert {"name": "taxonomy/taxonomy.txt", "url": SOURCE_URL + "taxonomy/taxonomy.txt"} in (
        links["release_files"]
    )


def test_detail_keeps_empty_ranks_as_null(client: TestClient):
    lineage = client.get("/api/genomes/G017608175").json()["lineage"]
    assert [rank["name"] for rank in lineage[3:]] == [None] * 4


def test_detail_unknown_id_is_404(client: TestClient):
    assert client.get("/api/genomes/G999999999").status_code == 404


@pytest.mark.parametrize("genome_id", ["G00000582", "X000005825", "g000005825", "G0000058250"])
def test_detail_malformed_id_is_422(client: TestClient, genome_id: str):
    assert client.get(f"/api/genomes/{genome_id}").status_code == 422


def test_export_tsv_has_header_and_filtered_rows(client: TestClient):
    response = client.get(
        "/api/genomes/export",
        params={"domain": "Archaea", "columns": ["genome_id", "species", "in_wol2"]},
    )
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/tab-separated-values")
    assert 'filename="genomes.tsv"' in response.headers["content-disposition"]
    assert response.text.splitlines() == [
        "genome_id\tspecies\tin_wol2",
        "G000007185\tMethanopyrus sp002201895\tTrue",
        "G000007225\tPyrobaculum aerophilum\tTrue",
        "G016184145\t\tFalse",
        "G017608175\t\tFalse",
    ]


def test_export_csv_quotes_values_with_commas(client: TestClient):
    response = client.get(
        "/api/genomes/export",
        params={"format": "csv", "q": "G000020165", "columns": ["genome_id", "organism_name"]},
    )
    assert response.headers["content-type"].startswith("text/csv")
    assert (
        response.text.splitlines()[1] == "G000020165,Clostridium botulinum B str. Eklund 17B (NRP)"
    )
    lines = client.get("/api/genomes/export", params={"format": "csv"}).text.splitlines()
    assert len(lines) == 20
    assert lines[0].split(",") == COLUMNS


def test_facets_count_categories_and_ranks(client: TestClient):
    facets = client.get("/api/genomes/facets").json()
    assert facets["source"] == [
        {"value": "refseq", "count": 16},
        {"value": "genbank", "count": 2},
    ]
    assert facets["in_wol2"] == [{"value": True, "count": 17}, {"value": False, "count": 2}]
    assert facets["domain"] == [
        {"value": "Bacteria", "count": 15},
        {"value": "Archaea", "count": 4},
    ]
    assert set(facets) == {
        "assembly_level",
        "source",
        "refseq_category",
        "in_wol2",
        "domain",
        "phylum",
        "class",
        "order",
        "family",
        "genus",
        "species",
    }


def test_facets_apply_other_filters_but_not_their_own(client: TestClient):
    facets = client.get("/api/genomes/facets", params={"domain": "Archaea"}).json()
    assert facets["domain"] == [
        {"value": "Bacteria", "count": 15},
        {"value": "Archaea", "count": 4},
    ]
    assert facets["source"] == [
        {"value": "genbank", "count": 2},
        {"value": "refseq", "count": 2},
    ]


def test_suggest_matches_taxon_names_by_prefix_first(client: TestClient):
    suggestions = client.get("/api/genomes/suggest", params={"q": "xanth"}).json()
    assert suggestions[0] == {
        "kind": "taxon",
        "value": "Xanthomonadaceae",
        "rank": "family",
        "genome_count": 2,
    }
    assert {s["value"] for s in suggestions} == {
        "Xanthomonadaceae",
        "Xanthomonadales",
        "Xanthomonas",
        "Xanthomonas campestris",
    }


def test_suggest_matches_genome_id_prefix(client: TestClient):
    suggestions = client.get("/api/genomes/suggest", params={"q": "g01"}).json()
    assert suggestions == [
        {"kind": "genome", "value": "G016184145", "rank": None, "genome_count": None},
        {"kind": "genome", "value": "G017608175", "rank": None, "genome_count": None},
    ]


def test_suggest_rank_limits_taxa_to_that_rank(client: TestClient):
    suggestions = client.get("/api/genomes/suggest", params={"q": "xanth", "rank": "genus"}).json()
    assert suggestions == [
        {"kind": "taxon", "value": "Xanthomonas", "rank": "genus", "genome_count": 1},
    ]


def test_suggest_rank_skips_genome_ids(client: TestClient):
    suggestions = client.get("/api/genomes/suggest", params={"q": "g01", "rank": "genus"}).json()
    assert all(s["kind"] == "taxon" for s in suggestions)


def test_suggest_unknown_rank_is_422(client: TestClient):
    response = client.get("/api/genomes/suggest", params={"q": "a", "rank": "kingdom"})
    assert response.status_code == 422


def test_suggest_returns_at_most_ten(client: TestClient):
    suggestions = client.get("/api/genomes/suggest", params={"q": "a"}).json()
    assert len(suggestions) == 10


def test_suggest_requires_text(client: TestClient):
    assert client.get("/api/genomes/suggest", params={"q": ""}).status_code == 422
