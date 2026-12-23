"""Tableau de bord de l'établissement (0041)."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from tests.conftest import CLASSE_A
from tests.test_phase7_professeur import _installer

ETAB = "77777777-0000-4000-8000-000000000041"
URL = f"/etablissements/{ETAB}/tableau-de-bord"
CLASSE = {
    "classe_id": CLASSE_A, "nom": "6e A", "niveau": "6e", "serie": None, "effectif": 3,
    "a_rejoindre": 1, "demandes": None, "professeur_principal": None, "nb_professeurs": 0,
    "nb_matieres": 2, "matieres_sans_note": ["SVT"], "nb_notes": 4, "eleves_notes": 2,
    "sous_moyenne": 1, "moyenne": 12.5,
}
ANNEES = [
    {"libelle": "2025-2026", "statut": "close", "periodes": [{"nom": "Ancienne"}]},
    {"libelle": "2026-2027", "statut": "en_cours", "periodes": [{"nom": "T1"}, {"nom": "T2"}]},
]


def test_classes_et_periodes_de_l_annee_en_cours(client_admin: TestClient) -> None:
    fake = _installer(
        client_admin,
        rpc_overrides={"tableau_bord_etablissement": [CLASSE], "lister_annees_scolaires": ANNEES},
    )
    corps = client_admin.get(URL, params={"periode": 2}).json()
    assert corps["annee"] == "2026-2027"
    assert corps["periodes"] == [{"rang": 1, "nom": "T1"}, {"rang": 2, "nom": "T2"}]
    assert corps["classes"][0]["moyenne"] == 12.5 and corps["classes"][0]["demandes"] is None
    assert fake.rpc_calls[0][1] == {"p_etablissement_id": ETAB, "p_rang": 2}
    assert client_admin.get(URL, params={"periode": 4}).status_code == 422


def test_sans_annee_ouverte_et_refus(client_admin: TestClient) -> None:
    _installer(client_admin, rpc_overrides={"tableau_bord_etablissement": [CLASSE]})
    corps = client_admin.get(URL).json()
    assert corps["annee"] is None and corps["periodes"] == [] and len(corps["classes"]) == 1
    refus = UpstreamError(
        "refus",
        details={"upstream_code": "PT403", "upstream_details": "etablissement_non_gere"},
    )
    _installer(client_admin, rpc_overrides={"tableau_bord_etablissement": refus})
    assert client_admin.get(URL).status_code == 403
