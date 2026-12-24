"""Cours partagés par le professeur (0056), avec une IA simulée."""
from __future__ import annotations

import json

from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from app.routers.generation import get_client_ia
from app.services.ia import IaIndisponibleError
from tests.conftest import CLASSE_A
from tests.test_phase7_professeur import _installer

X = "55555555-0000-4000-8000-000000000056"
M = "44444444-0000-4000-8000-000000000056"
URL = f"/documents-classe/{X}/cours"
DOCUMENT = {"document_id": X, "classe_id": CLASSE_A, "matiere_id": M, "matiere": "Maths", "titre": "Fractions",
            "contenu": "Une fraction est un partage.\n\n" + "Le dénominateur compte les parts. " * 40,
            "modifiable": True, "publie_le": None, "cours": None}
GUIDE = {"resume": "Un partage.", "points": [{"texte": "Le dénominateur compte les parts.", "passage": 1}],
         "termes": [{"terme": "Fraction", "definition": "Un partage"}], "questions": ["Pourquoi ?"]}
ETUDE = {"fiches": [{"recto": "Fraction ?", "verso": "Un partage", "passage": 1}],
         "questions": [{"type": "vrai_faux", "enonce": "1/2 vaut 0,5", "reponse": "vrai", "passage": 1}]}
COURS = {"resume": "Corrigé", "points": [{"texte": "P", "passage": 1}], "termes": [], "questions": [],
         "fiches": [{"recto": "R", "verso": "V", "passage": None}], "quiz": []}


class _Ia:
    """Répond selon la consigne : guide ou fiches et quiz."""

    def __init__(self, guide: object = GUIDE, etude: object = ETUDE) -> None:
        self.guide, self.etude = guide, etude
        self.messages: list[str] = []

    def completer(self, systeme: str, utilisateur: str, *, max_tokens: int) -> str:
        self.messages.append(utilisateur)
        reponse = self.guide if '"resume"' in systeme else self.etude
        if isinstance(reponse, Exception):
            raise reponse
        return json.dumps(reponse)


def _brancher(client: TestClient, ia: _Ia | None, **rpc: object):  # type: ignore[no-untyped-def]
    client.app.dependency_overrides[get_client_ia] = lambda: ia  # type: ignore[attr-defined]
    return _installer(client, rpc_overrides={"lire_cours_classe": DOCUMENT, "reserver_ia_professeur": 9,
                                             "annuler_ia_professeur": None, "enregistrer_cours_classe": None} | rpc)


def test_prepare_une_fois_pour_la_classe(client_admin: TestClient) -> None:
    ia = _Ia()
    fake = _brancher(client_admin, ia)
    reponse = client_admin.post(URL)
    assert reponse.status_code == 201, reponse.text
    corps = reponse.json()
    assert corps["publie_le"] is None and corps["cours"]["resume"] == "Un partage."
    assert corps["cours"]["points"][0]["passage"] == 1 and corps["cours"]["termes"][0]["passage"] is None
    assert corps["cours"]["fiches"] == [{"recto": "Fraction ?", "verso": "Un partage", "passage": 1}]
    assert corps["cours"]["quiz"][0]["reponses_acceptees"] == ["vrai"]
    assert [nom for nom, _ in fake.rpc_calls] == ["lire_cours_classe", "reserver_ia_professeur", "enregistrer_cours_classe"]
    envoi = fake.rpc_calls[-1][1]
    assert envoi["p_cours"] == corps["cours"] and len(envoi["p_passages"]) >= 1
    # Seuls le titre et le texte du cours partent à l'IA.
    assert len(ia.messages) == 2 and all(X not in m and CLASSE_A not in m for m in ia.messages)


def test_un_echec_rend_l_essai(client_admin: TestClient) -> None:
    panne = IaIndisponibleError("panne")
    for ia, rpc in (
        (_Ia(guide=panne), {}),
        (_Ia(guide={}), {}),
        (_Ia(), {"enregistrer_cours_classe": UpstreamError("x", details={"upstream_code": "PT422", "upstream_details": "cours_invalide"})}),
    ):
        fake = _brancher(client_admin, ia, **rpc)
        assert client_admin.post(URL).status_code in {422, 503}
        assert fake.rpc_calls[-1][0] == "annuler_ia_professeur"
    # Sans fiches ni quiz, le résumé est gardé.
    fake = _brancher(client_admin, _Ia(etude=panne))
    corps = client_admin.post(URL).json()
    assert corps["cours"]["fiches"] == [] and corps["cours"]["resume"]
    assert fake.rpc_calls[-1][0] == "enregistrer_cours_classe"


def test_refus_avant_l_ia(client_admin: TestClient) -> None:
    refus = UpstreamError("x", details={"upstream_code": "PT429", "upstream_details": "ia_quota_reached"})
    for rpc, statut in (({"reserver_ia_professeur": refus}, 429), ({"lire_cours_classe": DOCUMENT | {"contenu": None}}, 422)):
        ia = _Ia()
        _brancher(client_admin, ia, **rpc)
        assert client_admin.post(URL).status_code == statut
        assert ia.messages == []
    _brancher(client_admin, None)
    assert client_admin.post(URL).status_code == 503


def test_corriger_envoyer_copier(client_admin: TestClient) -> None:
    fake = _brancher(client_admin, None, publier_cours_classe=None, recuperer_cours_classe=X)
    assert client_admin.get(URL).json()["cours"] is None
    assert client_admin.put(URL, json=COURS).status_code == 204
    assert fake.rpc_calls[-1][1] == {"p_document_id": X, "p_cours": COURS, "p_passages": None}
    assert client_admin.put(URL, json=COURS | {"resume": " "}).status_code == 422
    assert client_admin.put(URL, json=COURS | {"fiches": [{"recto": "", "verso": "V"}]}).status_code == 422
    assert client_admin.post(f"{URL}/envoi").status_code == 204
    assert client_admin.post(f"/documents-classe/{X}/carnet").json() == {"carnet_id": X}
    plein = UpstreamError("x", details={"upstream_code": "PT413", "upstream_details": "source_limit_reached"})
    _brancher(client_admin, None, recuperer_cours_classe=plein)
    reponse = client_admin.post(f"/documents-classe/{X}/carnet")
    assert reponse.status_code == 413 and "50 sources" in reponse.text


def test_texte_d_un_pdf(client_admin: TestClient, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    envoi = {"fichier": ("cours.pdf", b"%PDF-1.4", "application/pdf")}
    monkeypatch.setattr("app.routers.carnet.extraire_texte_pdf", lambda _: "Le cours")
    assert client_admin.post("/cours/texte-pdf", files=envoi).json() == {"texte": "Le cours", "coupe": False}
    monkeypatch.setattr("app.routers.carnet.extraire_texte_pdf", lambda _: "a" * 20_001)
    corps = client_admin.post("/cours/texte-pdf", files=envoi).json()
    assert corps["coupe"] is True and len(corps["texte"]) == 20_000
    monkeypatch.setattr("app.routers.carnet.extraire_texte_pdf", lambda _: "")
    assert client_admin.post("/cours/texte-pdf", files=envoi).status_code == 422
