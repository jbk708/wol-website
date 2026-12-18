from fastapi.testclient import TestClient

from wol_website.app import app

client = TestClient(app, follow_redirects=False)


def test_www_host_redirects_to_site_url_with_path_and_query(monkeypatch):
    monkeypatch.setenv("WOL_SITE_URL", "https://weboflife3.org")
    response = client.get("/genomes?q=vibrio", headers={"host": "www.weboflife3.org"})
    assert response.status_code == 301
    assert response.headers["location"] == "https://weboflife3.org/genomes?q=vibrio"


def test_www_host_with_port_redirects(monkeypatch):
    monkeypatch.setenv("WOL_SITE_URL", "https://weboflife3.org")
    response = client.get("/api/health", headers={"host": "WWW.weboflife3.org:443"})
    assert response.status_code == 301
    assert response.headers["location"] == "https://weboflife3.org/api/health"


def test_canonical_and_local_hosts_are_served(monkeypatch):
    monkeypatch.setenv("WOL_SITE_URL", "https://weboflife3.org")
    for host in ["weboflife3.org", "127.0.0.1:8080", "localhost"]:
        assert client.get("/api/health", headers={"host": host}).status_code == 200
