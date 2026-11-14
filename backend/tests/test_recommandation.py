"""Tests de génération et d'isolation des recommandations."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.dependencies.auth import get_current_user_id, get_data_client
from tests.conftest import (
    ELEVE_A_ID,
    ELEVE_B_ID,
    ELEVES,
    MATIERES,
    MATIERE_MATHS_ID,
    UTILISATEURS,
    FakeSupabaseClient,
)


def _installer_base(
    client: TestClient,
    *,
    notes: list[dict[str, object]],
    recommandations: list[dict[str, object]] | None = None,
) -> FakeSupabaseClient:
    base = FakeSupabaseClient(
        {
            "eleve": [dict(ligne) for ligne in ELEVES],
            "utilisateur": [dict(ligne) for ligne in UTILISATEURS],
            "matiere": [dict(ligne) for ligne in MATIERES],
            "note": [dict(ligne) for ligne in notes],
            "recommandation_ia": [
                dict(ligne) for ligne in (recommandations or [])
            ],
        }
    )
    client.app.dependency_overrides[get_data_client] = lambda: base
    return base


def _note(
    eleve_id: str,
    valeur: float,
    coefficient: float = 1.0,
) -> dict[str, object]:
    return {
        "eleve_id": eleve_id,
        "matiere_id": MATIERE_MATHS_ID,
        "valeur": valeur,
        "coefficient": coefficient,
    }


def test_generation_ponderee_et_idempotente(client_eleve_a: TestClient) -> None:
    base = _installer_base(
        client_eleve_a,
        notes=[
            _note(ELEVE_A_ID, 8.0, coefficient=2.0),
            _note(ELEVE_A_ID, 12.0),
            _note(ELEVE_B_ID, 1.0),
        ],
    )

    premiere = client_eleve_a.post("/recommandations/generer")
    seconde = client_eleve_a.post("/recommandations/generer")

    assert premiere.status_code == 200
    recommandations = premiere.json()
    assert len(recommandations) == 2
    assert {ligne["eleve_id"] for ligne in recommandations} == {ELEVE_A_ID}
    assert any("9,3/20" in ligne["contenu"] for ligne in recommandations)
    assert seconde.status_code == 200
    assert seconde.json() == []
    assert len(base._tables["recommandation_ia"]) == 2


def test_generation_sans_note_ne_cree_pas_de_recommandation(
    client_eleve_a: TestClient,
) -> None:
    base = _installer_base(client_eleve_a, notes=[])

    response = client_eleve_a.post("/recommandations/generer")

    assert response.status_code == 200
    assert response.json() == []
    assert base._tables["recommandation_ia"] == []


def test_un_eleve_ne_peut_pas_lire_les_recommandations_d_un_autre(
    client_eleve_a: TestClient,
) -> None:
    base = _installer_base(
        client_eleve_a,
        notes=[_note(ELEVE_A_ID, 8.0)],
        recommandations=[
            {
                "id": "cccccccc-cccc-cccc-cccc-000000000001",
                "eleve_id": ELEVE_B_ID,
                "type": "conseil",
                "titre": "Privé",
                "contenu": "Conseil de l'élève B.",
                "priorite": "normale",
                "statut": "non_lue",
            }
        ],
    )

    response = client_eleve_a.get(
        "/recommandations",
        params={"eleve_id": ELEVE_B_ID},
    )

    assert response.status_code == 403
    assert len(base._tables["recommandation_ia"]) == 1


@pytest.mark.parametrize("role", ["parent", "professeur", "admin_etablissement"])
def test_parent_et_personnel_lies_ne_peuvent_pas_lire(
    client_eleve_a: TestClient,
    role: str,
) -> None:
    base = _installer_base(
        client_eleve_a,
        notes=[],
        recommandations=[
            {
                "id": "cccccccc-cccc-cccc-cccc-000000000005",
                "eleve_id": ELEVE_A_ID,
                "type": "conseil",
                "titre": "Privé",
                "contenu": "Conseil confidentiel.",
                "priorite": "normale",
                "statut": "non_lue",
            }
        ],
    )
    utilisateur_lie = "dddddddd-dddd-dddd-dddd-000000000001"
    base._tables["utilisateur"].append({"id": utilisateur_lie, "role": role})
    client_eleve_a.app.dependency_overrides[get_current_user_id] = (
        lambda: utilisateur_lie
    )

    response = client_eleve_a.get(
        "/recommandations",
        params={"eleve_id": ELEVE_A_ID},
    )

    assert response.status_code == 403


def test_un_eleve_liste_uniquement_ses_recommandations(
    client_eleve_a: TestClient,
) -> None:
    _installer_base(
        client_eleve_a,
        notes=[],
        recommandations=[
            {
                "id": "cccccccc-cccc-cccc-cccc-000000000002",
                "eleve_id": ELEVE_A_ID,
                "type": "conseil",
                "titre": "À moi",
                "contenu": "Mon conseil.",
                "priorite": "normale",
                "statut": "non_lue",
            },
            {
                "id": "cccccccc-cccc-cccc-cccc-000000000003",
                "eleve_id": ELEVE_B_ID,
                "type": "conseil",
                "titre": "À B",
                "contenu": "Conseil privé.",
                "priorite": "normale",
                "statut": "non_lue",
            },
        ],
    )

    response = client_eleve_a.get("/recommandations")

    assert response.status_code == 200
    assert [ligne["titre"] for ligne in response.json()] == ["À moi"]


def test_admin_doit_cibler_un_eleve_pour_lire(
    client_admin: TestClient,
) -> None:
    _installer_base(
        client_admin,
        notes=[],
        recommandations=[
            {
                "id": "cccccccc-cccc-cccc-cccc-000000000004",
                "eleve_id": ELEVE_A_ID,
                "type": "conseil",
                "titre": "Élève A",
                "contenu": "Recommandation privée.",
                "priorite": "normale",
                "statut": "non_lue",
            }
        ],
    )

    sans_cible = client_admin.get("/recommandations")
    avec_cible = client_admin.get(
        "/recommandations",
        params={"eleve_id": ELEVE_A_ID},
    )

    assert sans_cible.status_code == 422
    assert avec_cible.status_code == 200
    assert avec_cible.json()[0]["eleve_id"] == ELEVE_A_ID


def test_generation_sans_authentification_refusee(
    app_anonyme: TestClient,
) -> None:
    assert app_anonyme.post("/recommandations/generer").status_code == 401
