"""Tests du router Trimestre — lecture seule, limité à sa classe (Phase 3.2).

Rappel du choix validé : ``trimestre`` est rattaché à une classe (pas
un référentiel global) → GET /trimestres renvoie uniquement les
trimestres de la classe de l'élève connecté.
"""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.dependencies.auth import get_data_client
from tests.conftest import (
    CLASSE_A,
    ELEVE_A_ID,
    ELEVES,
    TRIMESTRES,
    TRIMESTRE_A1_ID,
    TRIMESTRE_A2_ID,
    TRIMESTRE_B1_ID,
    FakeSupabaseClient,
)


def _client_db_isole(client: TestClient) -> FakeSupabaseClient:
    database = FakeSupabaseClient(
        {
            "eleve": [dict(ligne) for ligne in ELEVES],
            "trimestre": [dict(ligne) for ligne in TRIMESTRES],
        }
    )
    client.app.dependency_overrides[get_data_client] = lambda: database
    return database


def test_liste_des_trimestres_de_sa_classe(client_eleve_a: TestClient) -> None:
    response = client_eleve_a.get("/trimestres")

    assert response.status_code == 200
    corps = response.json()
    ids = [t["id"] for t in corps]
    assert set(ids) == {TRIMESTRE_A1_ID, TRIMESTRE_A2_ID}
    # Le trimestre d'une autre classe n'apparaît JAMAIS :
    assert TRIMESTRE_B1_ID not in ids


def test_structure_des_champs(client_eleve_a: TestClient) -> None:
    response = client_eleve_a.get("/trimestres")

    trimestre = response.json()[0]
    assert set(trimestre.keys()) == {"id", "classe_id", "nom", "date_debut", "date_fin"}
    assert trimestre["classe_id"] == CLASSE_A


def test_tri_chronologique(client_eleve_a: TestClient) -> None:
    response = client_eleve_a.get("/trimestres")

    dates = [t["date_debut"] for t in response.json()]
    assert dates == sorted(dates)


def test_eleve_b_ne_voit_que_sa_classe(client_eleve_b: TestClient) -> None:
    response = client_eleve_b.get("/trimestres")

    assert response.status_code == 200
    ids = [t["id"] for t in response.json()]
    assert ids == [TRIMESTRE_B1_ID]


def test_eleve_sans_classe_liste_vide(client_eleve_c: TestClient) -> None:
    """Un élève sans classe n'a aucun trimestre (pas d'erreur)."""
    response = client_eleve_c.get("/trimestres")

    assert response.status_code == 200
    assert response.json() == []


def test_trimestres_sans_jeton_401(app_anonyme: TestClient) -> None:
    response = app_anonyme.get("/trimestres")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"


def test_suppression_non_exposee(client_eleve_a: TestClient) -> None:
    """Les routes de modification et de suppression restent hors de l'API élève."""
    assert client_eleve_a.delete(f"/trimestres/{TRIMESTRE_A1_ID}").status_code == 404


def test_creation_de_periode_personnelle_appartient_a_l_eleve_connecte(
    client_eleve_a: TestClient,
) -> None:
    database = _client_db_isole(client_eleve_a)
    response = client_eleve_a.post(
        "/trimestres",
        json={
            "nom": "  Semestre personnel  ",
            "date_debut": "2026-01-01",
            "date_fin": "2026-06-30",
        },
    )

    assert response.status_code == 201
    assert response.json()["nom"] == "Semestre personnel"
    assert response.json()["classe_id"] is None
    ligne = database.select_one(
        "trimestre",
        filters={"id": response.json()["id"]},
    )
    assert ligne is not None
    assert ligne["eleve_id"] == ELEVE_A_ID
    assert response.json()["id"] in {
        periode["id"] for periode in client_eleve_a.get("/trimestres").json()
    }


def test_creation_rejette_doublon_personnel_sans_casse(
    client_eleve_a: TestClient,
) -> None:
    _client_db_isole(client_eleve_a)
    assert client_eleve_a.post("/trimestres", json={"nom": "Session"}).status_code == 201

    response = client_eleve_a.post("/trimestres", json={"nom": " session "})

    assert response.status_code == 409


def test_creation_rejette_dates_incoherentes(client_eleve_a: TestClient) -> None:
    _client_db_isole(client_eleve_a)
    response = client_eleve_a.post(
        "/trimestres",
        json={
            "nom": "Session",
            "date_debut": "2026-06-30",
            "date_fin": "2026-01-01",
        },
    )

    assert response.status_code == 422


def test_un_eleve_sans_classe_peut_creer_une_periode_personnelle(
    client_eleve_c: TestClient,
) -> None:
    _client_db_isole(client_eleve_c)
    response = client_eleve_c.post("/trimestres", json={"nom": "Année autonome"})

    assert response.status_code == 201
    assert client_eleve_c.get("/trimestres").json() == [response.json()]
