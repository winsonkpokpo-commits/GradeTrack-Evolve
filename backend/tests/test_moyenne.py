"""Moyennes officielles d'une classe (0044)."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from tests.conftest import CLASSE_A
from tests.test_phase7_professeur import _installer

URL = f"/classes/{CLASSE_A}/moyennes"
MATIERE = "44444444-0000-4000-8000-000000000044"
MOYENNES = {
    "calendrier": "trimestre",
    "periodes": [{"rang": 1, "trimestre_id": MATIERE, "nom": "T1", "date_debut": "2026-09-14", "date_fin": None}],
    "matieres": [{"matiere_id": MATIERE, "nom": "Maths", "coefficient": 4, "moyenne": 11.25, "min": 6,
                  "max": 14, "nb_eleves": 2, "nb_sous_moyenne": 1}],
    "eleves": [{"eleve_id": MATIERE, "nom": "TEST", "prenom": None, "moyenne": 11.3333333, "rang": 1,
                "ex_aequo": False, "etat": "provisoire", "matieres": [
                    {"matiere_id": MATIERE, "interrogations": 14, "devoirs": [11], "composition": 9,
                     "moyenne": 11.3333333, "rang": 1, "ex_aequo": True, "etat": "complete"}]}],
    "anomalies": [{"rang": 1, "matiere_id": MATIERE, "matiere": "SVT", "manque": ["interrogation"],
                   "eleves_sans_saisie": 0}],
    "notes_isolees": 2,
}


def test_moyennes_d_une_periode(client_admin: TestClient) -> None:
    fake = _installer(client_admin, rpc_overrides={"moyennes_classe": MOYENNES})
    corps = client_admin.get(URL, params={"periode": 1}).json()
    assert corps["eleves"][0]["etat"] == "provisoire"
    assert corps["eleves"][0]["matieres"][0]["devoirs"] == [11]
    assert corps["anomalies"][0]["manque"] == ["interrogation"]
    assert fake.rpc_calls[0][1] == {"p_classe_id": CLASSE_A, "p_rang": 1}
    assert client_admin.get(URL, params={"periode": 4}).status_code == 422


def test_annee_et_refus(client_admin: TestClient) -> None:
    fake = _installer(client_admin, rpc_overrides={"moyennes_classe": MOYENNES})
    assert client_admin.get(URL).status_code == 200
    assert fake.rpc_calls[0][1]["p_rang"] is None
    refus = UpstreamError(
        "refus", details={"upstream_code": "PT403", "upstream_details": "classe_non_geree"}
    )
    _installer(client_admin, rpc_overrides={"moyennes_classe": refus})
    reponse = client_admin.get(URL)
    assert reponse.status_code == 403 and "moyennes" in reponse.text
