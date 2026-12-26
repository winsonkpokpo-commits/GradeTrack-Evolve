"""Examens notés par l'élève."""
from __future__ import annotations

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from app.dependencies.auth import get_data_client
from app.services.maitrise import date_benin
from tests.conftest import ELEVE_B_ID, ELEVES, FakeSupabaseClient

MATIERE = "aaaaaaaa-6200-4000-8000-000000000001"


@pytest.fixture()
def base() -> FakeSupabaseClient:
    return FakeSupabaseClient({
        "eleve": [dict(e) for e in ELEVES], "matiere": [{"id": MATIERE, "nom": "SVT"}],
        "examen_eleve": [{"id": "aaaaaaaa-6200-4000-8000-0000000000b0", "eleve_id": ELEVE_B_ID, "titre": "De B",
                          "date_examen": (date_benin() + timedelta(days=3)).isoformat(), "matiere_id": None}],
    })


def _jour(ecart: int) -> str:
    return (date_benin() + timedelta(days=ecart)).isoformat()


def test_noter_lister_et_retirer(client_eleve_a: TestClient, base: FakeSupabaseClient) -> None:
    client_eleve_a.app.dependency_overrides[get_data_client] = lambda: base
    blanc = client_eleve_a.post("/examens", json={"titre": " Examen blanc ", "date_examen": _jour(20)})
    assert blanc.status_code == 201 and blanc.json()["titre"] == "Examen blanc"
    assert client_eleve_a.post(
        "/examens", json={"titre": "Devoir", "date_examen": _jour(0), "matiere_id": MATIERE}).status_code == 201
    liste = client_eleve_a.get("/examens").json()
    assert [(e["titre"], e["matiere_nom"]) for e in liste] == [("Devoir", "SVT"), ("Examen blanc", None)]
    # L'examen d'un autre ne s'efface pas.
    client_eleve_a.delete(f"/examens/{base._tables['examen_eleve'][0]['id']}")
    assert client_eleve_a.delete(f"/examens/{liste[0]['id']}").status_code == 204
    assert [e["titre"] for e in base._tables["examen_eleve"]] == ["De B", "Examen blanc"]


def test_refuse_une_date_passee_ou_un_doublon(
    client_eleve_a: TestClient, base: FakeSupabaseClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    client_eleve_a.app.dependency_overrides[get_data_client] = lambda: base
    for jour in (_jour(-1), _jour(800)):
        assert client_eleve_a.post("/examens", json={"titre": "X", "date_examen": jour}).status_code == 422

    def refuser(code: str, detail: str | None):
        def inserer(*_: object) -> None:
            raise UpstreamError("refus", details={"upstream_code": code, "upstream_details": detail})
        return inserer

    for code, detail, statut in (("23505", None, 409), ("PT413", "examen_limit_reached", 413)):
        monkeypatch.setattr(base, "insert_one", refuser(code, detail))
        assert client_eleve_a.post("/examens", json={"titre": "X", "date_examen": _jour(1)}).status_code == statut


def test_demande_une_connexion(client_anonyme: TestClient) -> None:
    assert client_anonyme.get("/examens").status_code == 401
