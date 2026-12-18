import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from wol_website import releases_api
from wol_website.frontend_files import FrontendMiddleware
from wol_website.genomes import read_release

INDEX = "<!doctype html><div id=root></div>"


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("WOL_DATA_DIR", str(tmp_path / "no-data"))
    read_release.cache_clear()
    (tmp_path / "index.html").write_text(INDEX)
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "app.js").write_text("console.log(1)")
    app = FastAPI()
    app.include_router(releases_api.router)
    app.add_middleware(FrontendMiddleware, directory=tmp_path)

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return TestClient(app)


def test_root_serves_index(client):
    response = client.get("/")
    assert response.status_code == 200
    assert response.text == INDEX


def test_asset_is_served(client):
    response = client.get("/assets/app.js")
    assert response.status_code == 200
    assert response.text == "console.log(1)"


@pytest.mark.parametrize("path", ["/downloads", "/genomes/G000005825", "/apis"])
def test_client_route_falls_back_to_index(client, path):
    response = client.get(path)
    assert response.status_code == 200
    assert response.text == INDEX


def test_api_route_still_works(client):
    assert client.get("/api/health").json() == {"status": "ok"}


@pytest.mark.parametrize("path", ["/api", "/api/nope", "/api/releases/nope/files"])
def test_unknown_api_path_is_json_404(client, path):
    response = client.get(path)
    assert response.status_code == 404
    assert response.headers["content-type"] == "application/json"
