from fastapi.testclient import TestClient

from wol_website.app import app

client = TestClient(app)


def test_health_reports_ok():
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_unknown_api_route_is_404():
    assert client.get("/api/nope").status_code == 404
