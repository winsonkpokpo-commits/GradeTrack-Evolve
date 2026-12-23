"""Évaluations et saisie des notes (0042)."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from tests.conftest import CLASSE_A
from tests.test_phase7_professeur import _installer

EVAL = "88888888-0000-4000-8000-000000000001"
MATIERE = "88888888-0000-4000-8000-000000000002"
PERIODE = "88888888-0000-4000-8000-000000000003"
INSCRIPTION = "88888888-0000-4000-8000-000000000004"
URL = f"/classes/{CLASSE_A}/evaluations"
CORPS = {"trimestre_id": PERIODE, "type": "devoir", "titre": "  ", "date_evaluation": "2026-10-01"}


def test_creer_puis_modifier(client_admin: TestClient) -> None:
    fake = _installer(client_admin, rpc_overrides={"enregistrer_evaluation": EVAL})
    reponse = client_admin.post(URL, json=CORPS | {"matiere_id": MATIERE})
    assert reponse.status_code == 201 and reponse.json() == {"id": EVAL}
    assert fake.rpc_calls[-1] == (
        "enregistrer_evaluation",
        {
            "p_classe_id": CLASSE_A, "p_evaluation_id": None, "p_matiere_id": MATIERE,
            "p_trimestre_id": PERIODE, "p_type": "devoir", "p_titre": "",
            "p_date": "2026-10-01", "p_bareme": 20,
        },
    )
    assert client_admin.put(f"{URL}/{EVAL}", json=CORPS | {"bareme": 10}).status_code == 204
    assert fake.rpc_calls[-1][1]["p_evaluation_id"] == EVAL
    assert fake.rpc_calls[-1][1]["p_matiere_id"] is None


@pytest.mark.parametrize("champ", [{"type": "examen"}, {"bareme": 0}, {"titre": "x" * 81}, {"date_evaluation": ""}])
def test_formulaire_invalide(client_admin: TestClient, champ: dict[str, object]) -> None:
    _installer(client_admin)
    assert client_admin.post(URL, json=CORPS | {"matiere_id": MATIERE} | champ).status_code == 422


def test_grille_saisie_publication_et_journal(client_admin: TestClient) -> None:
    fake = _installer(
        client_admin,
        rpc_overrides={
            "lister_evaluations": [{
                "id": EVAL, "matiere_id": MATIERE, "matiere_nom": "SVT", "trimestre_id": PERIODE,
                "trimestre_nom": "T1", "type": "devoir", "titre": "Devoir 1",
                "date_evaluation": "2026-10-01", "bareme": 20, "publiee_le": None,
                "effectif": 2, "saisies": 1, "absents": 0,
            }],
            "lister_notes_evaluation": [
                {"inscription_id": INSCRIPTION, "nom": "TEST", "prenom": "Awa", "statut": None, "valeur": None}
            ],
            "enregistrer_notes_evaluation": 1,
            "publier_evaluation": None,
            "supprimer_evaluation": None,
            "lister_journal_notes": [{
                "id": 1, "cree_le": "2026-10-02T08:00:00Z", "auteur": "Prof TEST", "action": "note",
                "evaluation": "SVT", "eleve": "Awa TEST", "avant": "7/20", "apres": "8/20",
            }],
        },
    )
    assert client_admin.get(URL).json()[0]["saisies"] == 1
    assert client_admin.get(f"{URL}/{EVAL}/notes").json()[0]["statut"] is None
    note = {"inscription_id": INSCRIPTION, "statut": "note", "valeur": 12.5}
    assert client_admin.put(f"{URL}/{EVAL}/notes", json={"notes": [note]}).status_code == 204
    assert fake.rpc_calls[-1][1] == {"p_evaluation_id": EVAL, "p_notes": [note]}
    assert client_admin.put(f"{URL}/{EVAL}/notes", json={"notes": [note | {"valeur": -1}]}).status_code == 422
    assert client_admin.put(f"{URL}/{EVAL}/publication", json={"publier": True, "absents": True}).status_code == 204
    assert fake.rpc_calls[-1][1] == {"p_evaluation_id": EVAL, "p_publier": True, "p_absents": True}
    assert client_admin.delete(f"{URL}/{EVAL}").status_code == 204
    assert client_admin.get(f"/classes/{CLASSE_A}/journal-notes").json()[0]["apres"] == "8/20"


def test_refus_expliques(client_admin: TestClient) -> None:
    refus = UpstreamError(
        "refus", details={"upstream_code": "PT409", "upstream_details": "saisie_incomplete"}
    )
    _installer(client_admin, rpc_overrides={"publier_evaluation": refus})
    reponse = client_admin.put(f"{URL}/{EVAL}/publication", json={"publier": True})
    assert reponse.status_code == 409 and "Il manque des notes" in reponse.json()["detail"]


def test_professeur_de_chaque_matiere(client_admin: TestClient) -> None:
    ligne = {"matiere_id": MATIERE, "matiere_nom": "SVT", "professeur_id": None, "professeur_nom": None, "a_moi": False}
    fake = _installer(
        client_admin,
        rpc_overrides={"lister_professeurs_matieres": [ligne], "attribuer_matieres": None},
    )
    url = f"/classes/{CLASSE_A}/professeurs-matieres"
    assert client_admin.get(url).json() == [ligne]
    attribution = {"matiere_id": MATIERE, "professeur_id": EVAL}
    assert client_admin.put(url, json={"attributions": [attribution]}).status_code == 204
    assert fake.rpc_calls[-1][1] == {"p_classe_id": CLASSE_A, "p_attributions": [attribution]}


@pytest.mark.parametrize("invite", [True, False])
def test_ajout_d_un_professeur_avec_ses_matieres(client_admin: TestClient, invite: bool) -> None:
    fake = _installer(
        client_admin,
        rpc_overrides={
            "ajouter_professeur_classe": [{
                "resultat": "invite" if invite else "affecte",
                "professeur_id": None if invite else PERIODE,
                "invitation_id": EVAL if invite else None,
            }],
            "choisir_matieres_invitation": None,
            "attribuer_matieres": None,
        },
    )
    corps = {"email": "prof@ecole.bj", "matieres": [MATIERE]}
    assert client_admin.post(f"/classes/{CLASSE_A}/professeurs", json=corps).status_code == 201
    assert fake.rpc_calls[-1] == (
        ("choisir_matieres_invitation", {"p_invitation_id": EVAL, "p_matieres": [MATIERE]})
        if invite
        else (
            "attribuer_matieres",
            {"p_classe_id": CLASSE_A, "p_attributions": [{"matiere_id": MATIERE, "professeur_id": PERIODE}]},
        )
    )
