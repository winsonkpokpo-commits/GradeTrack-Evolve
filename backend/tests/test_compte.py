"""Suppression de son propre compte (0034)."""
from __future__ import annotations

from typing import Any

from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from app.dependencies.auth import get_data_client
from tests.conftest import FakeSupabaseClient


class FakeCompteClient(FakeSupabaseClient):
    def __init__(self, erreur: str | None = None) -> None:
        super().__init__({})
        self.appels: list[tuple[str, dict[str, Any]]] = []
        self._erreur = erreur

    def rpc(self, function_name: str, payload: dict[str, Any]) -> Any:
        self.appels.append((function_name, payload))
        if self._erreur:
            raise UpstreamError("refus", details={"upstream_code": self._erreur})
        return None


def _brancher(client: TestClient, base: FakeCompteClient) -> TestClient:
    client.app.dependency_overrides[get_data_client] = lambda: base
    return client


def test_supprimer_mon_compte(client_eleve_a: TestClient) -> None:
    base = FakeCompteClient()

    reponse = _brancher(client_eleve_a, base).post("/compte/supprimer", json={"confirmation": " SUPPRIMER "})

    assert reponse.status_code == 204, reponse.text
    assert base.appels == [("supprimer_mon_compte", {"p_confirmation": "SUPPRIMER"})]


def test_confirmation_inexacte_sans_appel(client_eleve_a: TestClient) -> None:
    base = FakeCompteClient()
    client = _brancher(client_eleve_a, base)

    assert client.post("/compte/supprimer", json={"confirmation": "supprimer"}).status_code == 422
    assert client.post("/compte/supprimer", json={}).status_code == 422
    assert client.post("/compte/supprimer", json={"confirmation": "SUPPRIMER", "x": 1}).status_code == 422
    assert base.appels == []


def test_compte_professeur_ou_admin_refuse(client_admin: TestClient) -> None:
    reponse = _brancher(client_admin, FakeCompteClient(erreur="PT403")).post(
        "/compte/supprimer", json={"confirmation": "SUPPRIMER"}
    )

    assert reponse.status_code == 403
    assert "établissement" in reponse.json()["detail"]


def test_erreur_inattendue_remontee(client_eleve_a: TestClient) -> None:
    reponse = _brancher(client_eleve_a, FakeCompteClient(erreur="23503")).post(
        "/compte/supprimer", json={"confirmation": "SUPPRIMER"}
    )

    assert reponse.status_code == 502


def test_suppression_sans_jeton_interdite(app_anonyme: TestClient) -> None:
    assert app_anonyme.post("/compte/supprimer", json={"confirmation": "SUPPRIMER"}).status_code == 401
