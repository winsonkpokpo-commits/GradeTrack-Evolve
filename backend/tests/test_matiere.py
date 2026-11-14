"""Tests du router Matiere — catalogue partagé et matières personnelles."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.dependencies.auth import get_data_client
from tests.conftest import (
    ELEVES,
    ELEVE_A_ID,
    MATIERES,
    FakeSupabaseClient,
)


def _client_db_isole(client: TestClient) -> FakeSupabaseClient:
    """Remplace les tables partagées du fixture par des copies isolées."""
    database = FakeSupabaseClient(
        {
            "matiere": [dict(ligne) for ligne in MATIERES],
            "eleve": [dict(ligne) for ligne in ELEVES],
        }
    )
    client.app.dependency_overrides[get_data_client] = lambda: database
    return database


def test_liste_complete_du_referentiel(client_eleve_a: TestClient) -> None:
    response = client_eleve_a.get("/matieres")

    assert response.status_code == 200
    corps = response.json()
    assert isinstance(corps, list)
    assert len(corps) == len(MATIERES)

    noms = [m["nom"] for m in corps]
    assert "Mathématiques" in noms
    assert "Français" in noms
    # Tri par nom attendu (order=nom.asc côté router).
    assert noms == sorted(noms)


def test_structure_des_champs_de_matiere(client_eleve_a: TestClient) -> None:
    response = client_eleve_a.get("/matieres")

    matiere = next(m for m in response.json() if m["code"] == "MATH")
    assert set(matiere.keys()) == {"id", "nom", "code", "description"}
    assert matiere["nom"] == "Mathématiques"
    assert matiere["description"] is None


def test_le_referentiel_est_identique_pour_tout_utilisateur_authentifie(
    client_eleve_b: TestClient,
) -> None:
    response = client_eleve_b.get("/matieres")

    assert response.status_code == 200
    assert len(response.json()) == len(MATIERES)


def test_liste_matieres_sans_jeton_401(app_anonyme: TestClient) -> None:
    """Lecture publique côté RLS, mais l'API exige un utilisateur authentifié."""
    response = app_anonyme.get("/matieres")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"


def test_creation_matiere_personnelle_appartient_a_l_eleve_connecte(
    client_eleve_a: TestClient,
) -> None:
    database = _client_db_isole(client_eleve_a)
    response = client_eleve_a.post(
        "/matieres",
        json={"nom": "  Informatique  ", "description": "Programmation"},
    )

    assert response.status_code == 201
    assert response.json()["nom"] == "Informatique"
    ligne = database.select_one(
        "matiere",
        filters={"id": response.json()["id"]},
    )
    assert ligne is not None
    assert ligne["eleve_id"] == ELEVE_A_ID
    assert ligne["description"] == "Programmation"

    ids_visibles = {matiere["id"] for matiere in client_eleve_a.get("/matieres").json()}
    assert response.json()["id"] in ids_visibles


def test_creation_matiere_ne_peut_pas_usurper_un_autre_proprietaire(
    client_eleve_a: TestClient,
) -> None:
    database = _client_db_isole(client_eleve_a)
    response = client_eleve_a.post(
        "/matieres",
        json={
            "nom": "Robotique",
            "eleve_id": "77777777-7777-7777-7777-00000000000b",
        },
    )

    assert response.status_code == 422
    assert database.select_many("matiere", filters={"nom": "Robotique"}) == []


def test_creation_matiere_personnelle_rejette_doublon_sans_casse(
    client_eleve_a: TestClient,
) -> None:
    _client_db_isole(client_eleve_a)
    assert client_eleve_a.post("/matieres", json={"nom": "Chimie"}).status_code == 201

    response = client_eleve_a.post("/matieres", json={"nom": " chimie "})

    assert response.status_code == 409
    assert "existe déjà" in response.json()["detail"]


def test_creation_matiere_personnelle_rejette_un_nom_vide(
    client_eleve_a: TestClient,
) -> None:
    _client_db_isole(client_eleve_a)

    assert client_eleve_a.post("/matieres", json={"nom": "   "}).status_code == 422
