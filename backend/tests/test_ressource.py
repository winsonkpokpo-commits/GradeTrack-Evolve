"""Tests du catalogue de ressources et de feedback élève."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.dependencies.auth import get_data_client
from tests.conftest import ELEVE_A_ID, ELEVE_B_ID, ELEVES, FakeSupabaseClient

RESSOURCE_MATHS_ID = "f1000000-0000-4000-8000-000000000001"
RESSOURCE_SCIENCES_ID = "f1000000-0000-4000-8000-000000000002"
FEEDBACK_A_ID = "f2000000-0000-4000-8000-000000000001"

RESSOURCES = [
    {
        "id": RESSOURCE_MATHS_ID,
        "titre": "Mathématiques",
        "url": "https://example.org/maths",
        "categorie": "Révisions",
        "description": "Exercices et révisions.",
        "matiere_id": None,
        "tags": ["mathématiques", "exercices"],
    },
    {
        "id": RESSOURCE_SCIENCES_ID,
        "titre": "Sciences",
        "url": "https://example.org/sciences",
        "categorie": "Découverte",
        "description": "Découvrir les sciences.",
        "matiere_id": None,
        "tags": ["sciences", "numérique"],
    },
]


def _client_db_isole(client: TestClient) -> FakeSupabaseClient:
    database = FakeSupabaseClient(
        {
            "eleve": [dict(ligne) for ligne in ELEVES],
            "ressource": [dict(ligne) for ligne in RESSOURCES],
            "feedback_ressource": [
                {
                    "id": FEEDBACK_A_ID,
                    "eleve_id": ELEVE_A_ID,
                    "ressource_id": RESSOURCE_MATHS_ID,
                    "utile": True,
                },
                {
                    "id": "f2000000-0000-4000-8000-000000000002",
                    "eleve_id": ELEVE_B_ID,
                    "ressource_id": RESSOURCE_SCIENCES_ID,
                    "utile": False,
                },
            ],
        }
    )
    client.app.dependency_overrides[get_data_client] = lambda: database
    return database


def test_catalogue_affiche_uniquement_le_feedback_de_l_eleve(
    client_eleve_a: TestClient,
) -> None:
    _client_db_isole(client_eleve_a)

    response = client_eleve_a.get("/ressources")

    assert response.status_code == 200
    lignes = {ligne["id"]: ligne for ligne in response.json()}
    assert lignes[RESSOURCE_MATHS_ID]["feedback_utile"] is True
    assert lignes[RESSOURCE_SCIENCES_ID]["feedback_utile"] is None
    assert lignes[RESSOURCE_MATHS_ID]["tags"] == ["mathématiques", "exercices"]


def test_catalogue_filtre_par_tag_et_recherche_sans_accent(
    client_eleve_a: TestClient,
) -> None:
    _client_db_isole(client_eleve_a)

    par_tag = client_eleve_a.get("/ressources", params={"tag": "NUMERIQUE"})
    par_recherche = client_eleve_a.get("/ressources", params={"q": "mathematiques"})

    assert [ligne["id"] for ligne in par_tag.json()] == [RESSOURCE_SCIENCES_ID]
    assert [ligne["id"] for ligne in par_recherche.json()] == [RESSOURCE_MATHS_ID]


def test_feedback_est_cree_et_modifie_pour_l_eleve_connecte(
    client_eleve_a: TestClient,
) -> None:
    database = _client_db_isole(client_eleve_a)

    cree = client_eleve_a.post(
        f"/ressources/{RESSOURCE_SCIENCES_ID}/feedback",
        json={"utile": True},
    )
    modifie = client_eleve_a.post(
        f"/ressources/{RESSOURCE_SCIENCES_ID}/feedback",
        json={"utile": False},
    )

    assert cree.status_code == 200
    assert modifie.status_code == 200
    assert modifie.json()["utile"] is False
    retours_a = database.select_many(
        "feedback_ressource",
        filters={"eleve_id": ELEVE_A_ID, "ressource_id": RESSOURCE_SCIENCES_ID},
    )
    assert len(retours_a) == 1
    assert retours_a[0]["utile"] is False


def test_feedback_d_une_ressource_absente_est_rejete(
    client_eleve_a: TestClient,
) -> None:
    _client_db_isole(client_eleve_a)

    response = client_eleve_a.post(
        "/ressources/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/feedback",
        json={"utile": True},
    )

    assert response.status_code == 404


def test_catalogue_sans_jeton_est_interdit(app_anonyme: TestClient) -> None:
    assert app_anonyme.get("/ressources").status_code == 401
