"""Supervision du système (0052)."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from tests.test_phase7_professeur import _installer

DONNEES = {
    "comptes": {"eleves": 3, "parents": 1, "professeurs": 2, "directions": 1},
    "ecoles": [{
        "id": "44444444-0000-4000-8000-000000000052", "nom": "École", "ville": "Ville",
        "classes": 2, "professeurs": 2, "eleves": 3, "secret": "x",
    }],
    "semaines": [{"debut": "2026-12-21", "comptes": 4}],
    "ia": [{"jour": "2026-12-23", "demandes": 7}],
    "demandes": [{"ecole": "École", "ville": "Ville", "nb": 1, "depuis": "2026-12-20T10:00:00Z"}],
}


def test_supervision(client_admin: TestClient) -> None:
    fake = _installer(client_admin, rpc_overrides={"supervision_systeme": DONNEES})
    reponse = client_admin.get("/supervision")
    assert reponse.status_code == 200 and fake.rpc_calls[-1] == ("supervision_systeme", {})
    lu = reponse.json()
    assert lu["comptes"]["eleves"] == 3 and lu["ia"][0] == {"jour": "2026-12-23", "demandes": 7}
    # Un champ que la page n'attend pas ne sort pas de l'API.
    assert "secret" not in lu["ecoles"][0]


def test_refus(client_admin: TestClient) -> None:
    refus = UpstreamError("refus", details={"upstream_code": "PT403", "upstream_details": "supervision_reservee"})
    _installer(client_admin, rpc_overrides={"supervision_systeme": refus})
    reponse = client_admin.get("/supervision")
    assert reponse.status_code == 403 and "administrateur système" in reponse.text


def test_reponse_inattendue(client_admin: TestClient) -> None:
    _installer(client_admin, rpc_overrides={"supervision_systeme": None})
    assert client_admin.get("/supervision").status_code >= 500
