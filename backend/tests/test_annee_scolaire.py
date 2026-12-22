"""Années scolaires et passage de classe (0038)."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from tests.conftest import CLASSE_A
from tests.test_phase7_professeur import _installer

ETAB = "99999999-0000-4000-8000-000000000001"
ANNEE = "99999999-0000-4000-8000-000000000002"
INSCRIPTION = "99999999-0000-4000-8000-000000000003"
URL = f"/etablissements/{ETAB}/annees"
PERIODES = [
    {"nom": "1er semestre", "date_debut": "2027-09-13", "date_fin": "2028-02-04"},
    {"nom": "2e semestre", "date_debut": "2028-02-07", "date_fin": "2028-06-30"},
]


def test_lister_ouvrir_et_modifier(client_admin: TestClient) -> None:
    fake = _installer(
        client_admin,
        rpc_overrides={
            "lister_annees_scolaires": [
                {"id": ANNEE, "libelle": "2027-2028", "statut": "en_cours", "nombre_classes": 4,
                 "periodes": PERIODES}
            ],
            "ouvrir_annee_scolaire": 4,
        },
    )
    assert client_admin.get(URL).json()[0]["periodes"] == PERIODES
    ouverte = client_admin.post(URL, json={"libelle": "2027-2028", "periodes": PERIODES})
    assert ouverte.status_code == 201 and ouverte.json() == {"classes_rattachees": 4}
    reponse = client_admin.put(f"{URL}/{ANNEE}/periodes", json={"periodes": PERIODES})
    assert reponse.status_code == 204
    assert fake.rpc_calls[-1] == ("modifier_periodes_annee", {"p_annee_id": ANNEE, "p_periodes": PERIODES})


def test_passage_transmet_chaque_eleve(client_admin: TestClient) -> None:
    fake = _installer(
        client_admin,
        rpc_overrides={
            "lister_eleves_passage": [
                {"inscription_id": INSCRIPTION, "classe_id": CLASSE_A, "nom": "Test", "prenom": "Awa",
                 "email": "awa@example.test"}
            ],
            "passer_annee_scolaire": [
                {"classes_reconduites": 4, "eleves_inscrits": 1, "eleves_sans_classe": 0}
            ],
        },
    )
    assert client_admin.get(f"{URL}/passage").json()[0]["prenom"] == "Awa"
    destinations = [{"inscription_id": INSCRIPTION, "classe_id": None}]
    reponse = client_admin.post(
        f"{URL}/passage",
        json={"libelle": "2027-2028", "periodes": PERIODES, "destinations": destinations},
    )
    assert reponse.status_code == 200 and reponse.json()["classes_reconduites"] == 4
    assert fake.rpc_calls[-1][1]["p_destinations"] == destinations


def test_refus_et_validation(client_admin: TestClient) -> None:
    refus = UpstreamError(
        "refus",
        details={"status_code": 409, "upstream_code": "PT409", "upstream_details": "effectif_change"},
    )
    _installer(client_admin, rpc_overrides={"passer_annee_scolaire": refus})
    corps = {"libelle": "2027-2028", "periodes": PERIODES, "destinations": []}
    reponse = client_admin.post(f"{URL}/passage", json=corps)
    assert reponse.status_code == 409 and "Rien n'a été modifié" in reponse.json()["detail"]
    assert client_admin.post(URL, json={"libelle": "2027", "periodes": PERIODES}).status_code == 422
    assert client_admin.post(URL, json={"libelle": "2027-2028", "periodes": PERIODES[:1]}).status_code == 422
