"""Cahier de texte, documents et annonces (0048)."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from tests.conftest import CLASSE_A
from tests.test_phase7_professeur import _installer

X = "55555555-0000-4000-8000-000000000048"
M = "44444444-0000-4000-8000-000000000048"
SAISIE = {"matiere_id": M, "jour": "2027-01-11", "contenu": "Fractions", "travail": "Ex. 3", "a_rendre_le": "2027-01-13"}
SEANCE = SAISIE | {"id": X, "matiere": "Maths", "modifiable": True}
DOCUMENT = {"id": X, "matiere_id": M, "matiere": "Maths", "titre": "Fiche", "url": None, "contenu": "Le cours",
            "le": "2027-01-11T10:00:00Z"}
TRAVAIL = {"id": X, "matiere": "Maths", "travail": "Ex. 3", "a_rendre_le": "2027-01-13", "donne_le": "2027-01-11",
           "fait": False}


def test_professeur(client_admin: TestClient) -> None:
    fake = _installer(
        client_admin,
        rpc_overrides={
            "lire_cahier": {"matieres": [{"matiere_id": M, "nom": "Maths"}], "seances": [SEANCE],
                            "documents": [DOCUMENT | {"modifiable": True}]},
            "enregistrer_cahier": X, "supprimer_cahier": None, "ajouter_document_classe": X,
            "supprimer_document_classe": None,
        },
    )
    assert client_admin.get(f"/classes/{CLASSE_A}/cahier").json()["seances"] == [SEANCE]
    assert client_admin.put(f"/classes/{CLASSE_A}/cahier", json=SAISIE).json() == {"id": X}
    assert fake.rpc_calls[1][1] == {"p_classe_id": CLASSE_A} | {f"p_{k}": v for k, v in SAISIE.items()}
    corps = {"matiere_id": M, "titre": "Fiche", "url": "https://a.b"}
    assert client_admin.post(f"/classes/{CLASSE_A}/documents", json=corps).status_code == 201
    assert fake.rpc_calls[2][1]["p_contenu"] is None
    assert client_admin.delete(f"/cahier/{X}").status_code == 204
    assert client_admin.delete(f"/documents-classe/{X}").status_code == 204


def test_famille(client_admin: TestClient) -> None:
    fake = _installer(
        client_admin,
        rpc_overrides={"mon_cahier": {"travaux": [TRAVAIL], "seances": [], "documents": [DOCUMENT]},
                       "cocher_travail": None},
    )
    assert client_admin.get("/mon-cahier").json()["travaux"] == [TRAVAIL]
    assert client_admin.get("/mon-cahier", params={"eleve_id": X}).status_code == 200
    assert [p["p_eleve_id"] for _, p in fake.rpc_calls] == [None, X]
    assert client_admin.put(f"/mon-cahier/travaux/{X}", json={"fait": True}).status_code == 204
    assert fake.rpc_calls[2][1] == {"p_cahier_id": X, "p_fait": True}


def test_annonces(client_admin: TestClient) -> None:
    ecole = {"etablissement_id": X, "etablissement": "École", "peut_publier": True, "classes": [], "niveaux": ["6e"],
             "annonces": [{"id": X, "titre": "Réunion", "message": "Samedi", "classe": None, "niveau": None,
                           "le": "2027-01-11T10:00:00Z"}]}
    fake = _installer(
        client_admin, rpc_overrides={"lister_annonces": [ecole], "publier_annonce": X, "supprimer_annonce": None}
    )
    assert client_admin.get("/annonces").json() == [ecole]
    corps = {"niveau": "6e", "titre": "Réunion", "message": "Samedi"}
    assert client_admin.post(f"/etablissements/{X}/annonces", json=corps).status_code == 201
    assert fake.rpc_calls[1][1]["p_niveau"] == "6e" and fake.rpc_calls[1][1]["p_classe_id"] is None
    assert client_admin.delete(f"/annonces/{X}").status_code == 204


@pytest.mark.parametrize(
    ("code", "detail", "statut"),
    [("PT403", "cahier_non_autorise", 403), ("PT409", "annee_close", 409), ("PT422", "echeance_invalide", 422)],
)
def test_refus_expliques(client_admin: TestClient, code: str, detail: str, statut: int) -> None:
    refus = UpstreamError("refus", details={"upstream_code": code, "upstream_details": detail})
    _installer(client_admin, rpc_overrides={"enregistrer_cahier": refus})
    reponse = client_admin.put(f"/classes/{CLASSE_A}/cahier", json=SAISIE)
    assert reponse.status_code == statut and detail not in reponse.text
