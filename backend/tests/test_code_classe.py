"""Code de classe, demandes d'entrée et professeur principal (0037)."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from tests.conftest import CLASSE_A
from tests.test_phase7_professeur import PROF_ID, _installer

DEMANDE = "88888888-0000-4000-8000-000000000001"


def _refus(code: str, detail: str) -> UpstreamError:
    return UpstreamError(
        "refus",
        details={"status_code": int(code[2:]), "upstream_code": code, "upstream_details": detail},
    )


def test_eleve_voit_la_classe_puis_demande(client_eleve_a: TestClient) -> None:
    fake = _installer(
        client_eleve_a,
        rpc_overrides={
            "apercu_code_classe": [
                {"etablissement_nom": "CEG Test", "ville": "Cotonou", "classe_nom": "2nde C",
                 "niveau": "2nde", "annee_scolaire": None}
            ],
            "demander_entree_classe": DEMANDE,
            "lister_mes_demandes_classe": [
                {"id": DEMANDE, "etablissement_nom": "CEG Test", "classe_nom": "2nde C",
                 "statut": "en_attente", "created_at": "2026-12-22T10:00:00Z"}
            ],
        },
    )
    apercu = client_eleve_a.post("/classes/code/apercu", json={"code": " ABCD-2345 "})
    assert apercu.status_code == 200 and apercu.json()["classe_nom"] == "2nde C"
    creee = client_eleve_a.post("/classes/demandes", json={"code": "ABCD-2345"})
    assert creee.status_code == 201 and creee.json() == {"id": DEMANDE}
    # « /classes/demandes » ne doit pas être pris pour « /classes/{classe_id} ».
    liste = client_eleve_a.get("/classes/demandes")
    assert liste.status_code == 200 and liste.json()[0]["statut"] == "en_attente"
    assert client_eleve_a.post(f"/classes/demandes/{DEMANDE}/annuler").status_code == 204
    assert fake.rpc_calls[0] == ("apercu_code_classe", {"p_code": "ABCD-2345"})


@pytest.mark.parametrize(
    ("code", "detail", "extrait"),
    [
        ("PT404", "code_inconnu", "aucune classe"),
        ("PT409", "deja_demande", "déjà une demande"),
        ("PT403", "email_non_verifie", "adresse e-mail"),
    ],
)
def test_refus_expliques(client_eleve_a: TestClient, code: str, detail: str, extrait: str) -> None:
    _installer(client_eleve_a, rpc_overrides={"demander_entree_classe": _refus(code, detail)})
    reponse = client_eleve_a.post("/classes/demandes", json={"code": "ABCD2345"})
    assert reponse.status_code == int(code[2:])
    assert extrait in reponse.json()["detail"]


def test_personnel_gere_le_code_et_les_demandes(client_admin: TestClient) -> None:
    fake = _installer(
        client_admin,
        rpc_overrides={
            "lire_code_classe": [{"code": None, "peut_valider": True}],
            "renouveler_code_classe": "ABCD2345",
            "lister_demandes_liste": [{"demande_id": DEMANDE, "sur_liste": True}],
            "lister_demandes_classe": [
                {"id": DEMANDE, "nom": "Test", "prenom": "Awa", "email": "awa@example.test",
                 "created_at": "2026-12-22T10:00:00Z"}
            ],
        },
    )
    assert client_admin.get(f"/classes/{CLASSE_A}/code").json() == {"code": None, "peut_valider": True}
    assert client_admin.post(f"/classes/{CLASSE_A}/code").json()["code"] == "ABCD2345"
    assert client_admin.get(f"/classes/{CLASSE_A}/demandes").json()[0]["sur_liste"] is True
    decision = client_admin.post(f"/classes/demandes/{DEMANDE}/decision", json={"accepter": True})
    assert decision.status_code == 204
    assert fake.rpc_calls[-1] == ("traiter_demande_classe", {"p_demande_id": DEMANDE, "p_accepter": True})
    assert client_admin.delete(f"/classes/{CLASSE_A}/code").status_code == 204


def test_designer_puis_retirer_le_principal(client_admin: TestClient) -> None:
    fake = _installer(
        client_admin,
        rpc_overrides={
            "lister_professeurs_classe": [
                {"professeur_id": PROF_ID, "nom": "Test", "prenom": "Koffi", "specialite": None,
                 "est_principal": False}
            ]
        },
    )
    assert client_admin.get(f"/classes/{CLASSE_A}/professeurs").json()[0]["est_principal"] is False
    url = f"/classes/{CLASSE_A}/professeur-principal"
    assert client_admin.put(url, json={"professeur_id": PROF_ID}).status_code == 204
    assert client_admin.put(url, json={"professeur_id": None}).status_code == 204
    assert fake.rpc_calls[-1][1]["p_professeur_id"] is None


def test_professeur_non_principal_refuse(client_admin: TestClient) -> None:
    _installer(client_admin, rpc_overrides={"lister_demandes_classe": _refus("PT403", "validation_reservee")})
    reponse = client_admin.get(f"/classes/{CLASSE_A}/demandes")
    assert reponse.status_code == 403 and "professeur principal" in reponse.json()["detail"]
