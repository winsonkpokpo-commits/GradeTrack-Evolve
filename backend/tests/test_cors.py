from fastapi.testclient import TestClient

from app.main import create_app


def test_cors_allows_production_and_vercel_preview_origins(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINES", "")
    client = TestClient(create_app())

    for origin in (
        "https://grade-track-evolve.vercel.app",
        "https://grade-track-evolve-bkwtm74he-winson3.vercel.app",
    ):
        response = client.options(
            "/health",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "authorization",
            },
        )

        assert response.status_code == 200
        assert response.headers["access-control-allow-origin"] == origin


def test_cors_rejects_unrelated_vercel_origins(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINES", "")
    client = TestClient(create_app())

    response = client.options(
        "/health",
        headers={
            "Origin": "https://unrelated-project.vercel.app",
            "Access-Control-Request-Method": "GET",
        },
    )

    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers
