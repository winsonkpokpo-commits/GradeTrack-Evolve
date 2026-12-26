"""Entraide de la classe (0069)."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from tests.test_phase7_professeur import _installer

X = "55555555-0000-4000-8000-000000000069"
LE = "2027-01-11T10:00:00Z"
MESSAGE = {"id": X, "texte": "x", "le": LE, "auteur": "Ama TEST", "du_personnel": False, "de_moi": False, "etat": "visible"}
QUESTION = MESSAGE | {
    "classe_id": X, "matiere": "Maths", "peut_confirmer": False,
    "reponses": [MESSAGE | {"utile": True, "confirmee": False, "nouvelle": True}],
}
FIL = {"adulte": False, "classes": [{"id": X, "nom": "6e A", "ouverte": True, "matieres": [{"id": X, "nom": "Maths"}]}],
       "questions": [QUESTION]}


def test_lire(client_admin: TestClient) -> None:
    resume = {"ouverte": True, "nouvelles_reponses": 1, "attendent": 2, "a_verifier": {X: 1}}
    fake = _installer(client_admin, rpc_overrides={"lire_entraide": FIL, "resume_entraide": resume})
    assert client_admin.get("/entraide").json()["questions"][0]["reponses"][0]["utile"] is True
    assert fake.rpc_calls[-1] == ("lire_entraide", {"p_classe_id": None})
    client_admin.get(f"/entraide?classe_id={X}")
    assert fake.rpc_calls[-1] == ("lire_entraide", {"p_classe_id": X})
    assert client_admin.get("/entraide/resume").json() == resume


def test_agir(client_admin: TestClient) -> None:
    fake = _installer(client_admin, rpc_overrides={
        "demander_entraide": X, "repondre_entraide": X, "marquer_reponse_utile": None, "confirmer_reponse": None,
        "signaler_entraide": None, "retirer_entraide": None, "garder_entraide": None,
    })
    corps = {"classe_id": X, "matiere_id": X, "texte": "Pourquoi ?"}
    assert client_admin.post("/entraide/questions", json=corps).json() == {"id": X}
    assert fake.rpc_calls[-1] == ("demander_entraide", {"p_classe_id": X, "p_matiere_id": X, "p_texte": "Pourquoi ?"})
    assert client_admin.post("/entraide/questions", json=corps | {"texte": ""}).status_code == 422
    assert client_admin.post(f"/entraide/questions/{X}/reponses", json={"texte": "Parce que"}).status_code == 201
    assert client_admin.put(f"/entraide/messages/{X}/utile", json={"oui": True}).status_code == 204
    assert fake.rpc_calls[-1] == ("marquer_reponse_utile", {"p_reponse_id": X, "p_utile": True})
    assert client_admin.put(f"/entraide/messages/{X}/confirmation", json={"oui": False}).status_code == 204
    for action in ("signalement", "retrait", "maintien"):
        assert client_admin.post(f"/entraide/messages/{X}/{action}").status_code == 204


def test_refus(client_admin: TestClient) -> None:
    refus = UpstreamError("refus", details={"upstream_code": "PT429", "upstream_details": "entraide_questions_limite"})
    _installer(client_admin, rpc_overrides={"demander_entraide": refus})
    reponse = client_admin.post("/entraide/questions", json={"classe_id": X, "matiere_id": X, "texte": "x"})
    assert reponse.status_code == 429 and "demain" in reponse.text
