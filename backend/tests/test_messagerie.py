"""Messagerie professeur-parent (0050)."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from tests.test_phase7_professeur import _installer

X = "55555555-0000-4000-8000-000000000050"
Y = "44444444-0000-4000-8000-000000000050"
LE = "2027-01-11T10:00:00Z"
CONVERSATION = {
    "id": None, "eleve_id": X, "eleve_nom": "TEST", "eleve_prenom": "Ama", "classe": "6e A", "je_suis_professeur": False,
    "interlocuteur_id": Y, "nom": "PROF", "prenom": None, "lien": "mere", "matieres": ["Maths"], "ouverte": True,
    "non_lus": 0, "dernier": None,
}
SIGNALEMENT = {
    "id": X, "etablissement": "École", "texte": "x", "le": LE, "du_professeur": True, "signale_le": LE, "traite_le": None,
    "eleve": None, "parent": "A", "professeur": "B", "avant": [{"texte": "y", "du_professeur": False}],
}


def test_echanger(client_admin: TestClient) -> None:
    fake = _installer(client_admin, rpc_overrides={
        "mes_conversations": [CONVERSATION], "messages_non_lus": 2, "envoyer_message": X, "signaler_message": None,
        "lire_conversation": [{"id": X, "texte": "Bonjour", "le": LE, "de_moi": True, "signale": False}],
    })
    assert client_admin.get("/conversations").json()[0]["matieres"] == ["Maths"]
    # « non-lus » n'est pas pris pour un identifiant.
    assert client_admin.get("/conversations/non-lus").json() == {"non_lus": 2}
    assert client_admin.get(f"/conversations/{X}").json()[0]["texte"] == "Bonjour"
    corps = {"eleve_id": X, "interlocuteur_id": Y, "texte": "Bonjour"}
    assert client_admin.post("/messages", json=corps).json() == {"conversation_id": X}
    assert fake.rpc_calls[-1] == ("envoyer_message", {"p_eleve_id": X, "p_interlocuteur_id": Y, "p_texte": "Bonjour"})
    assert client_admin.post("/messages", json=corps | {"texte": ""}).status_code == 422
    assert client_admin.post(f"/messages/{X}/signalement").status_code == 204


def test_direction(client_admin: TestClient) -> None:
    _installer(client_admin, rpc_overrides={"lister_signalements": [SIGNALEMENT], "traiter_signalement": None})
    assert client_admin.get("/signalements").json()[0]["avant"][0]["texte"] == "y"
    assert client_admin.post(f"/signalements/{X}/traitement").status_code == 204


def test_refus(client_admin: TestClient) -> None:
    for code, jeton, texte in (("PT403", "echange_non_autorise", "plus écrire"), ("PT429", "messages_limite", "demain")):
        refus = UpstreamError("refus", details={"upstream_code": code, "upstream_details": jeton})
        _installer(client_admin, rpc_overrides={"envoyer_message": refus})
        reponse = client_admin.post("/messages", json={"eleve_id": X, "interlocuteur_id": Y, "texte": "x"})
        assert reponse.status_code == int(code[2:]) and texte in reponse.text


def test_connexion_exigee(client_anonyme: TestClient) -> None:
    assert client_anonyme.get("/conversations").status_code == 401
