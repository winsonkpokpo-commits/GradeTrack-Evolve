"""Élèves à surveiller et quiz de classe (0049)."""
from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from app.routers.generation import get_client_ia
from app.services.ia import generer_quiz_classe
from tests.conftest import CLASSE_A
from tests.test_phase7_professeur import _installer

X = "55555555-0000-4000-8000-000000000049"
M = "44444444-0000-4000-8000-000000000049"
QUESTION = {"enonce": "1/2 + 1/2 ?", "choix": ["1", "2"], "bonne": 1, "explication": None}
QUIZ = {"matiere_id": M, "titre": "Fractions", "questions": [QUESTION]}
COURS = "Pour additionner deux fractions, on les met d'abord au même dénominateur, puis on additionne."
BRUT = {
    "questions": [
        {"type": "qcm", "enonce": "1/2 + 1/2 ?", "choix": ["2", "1", "1/4"], "reponse": "1", "explication": "Oui"},
        {"type": "qcm", "enonce": "1/2 + 1/2 ?", "choix": ["2", "1"], "reponse": "1"},
        {"type": "vrai_faux", "enonce": "1/2 vaut 0,5", "reponse": True},
        {"type": "reponse_courte", "enonce": "Combien ?", "reponses": ["1"]},
        {"type": "qcm", "enonce": "Hors liste", "choix": ["a", "b"], "reponse": "c"},
        "texte",
    ]
}


class _Ia:
    def __init__(self, reponse: str) -> None:
        self.reponse = reponse
        self.messages: list[str] = []

    def completer(self, systeme: str, utilisateur: str, *, max_tokens: int) -> str:
        self.messages.append(utilisateur)
        return self.reponse


def _avec_ia(client: TestClient, ia: _Ia | None) -> None:
    client.app.dependency_overrides[get_client_ia] = lambda: ia  # type: ignore[attr-defined]


def test_l_ia_ne_garde_que_les_questions_valides() -> None:
    questions = generer_quiz_classe(_Ia(json.dumps(BRUT)), COURS)
    assert [(q["choix"], q["bonne"]) for q in questions] == [(["2", "1", "1/4"], 2), (["Vrai", "Faux"], 1)]


def test_proposer(client_admin: TestClient) -> None:
    fake = _installer(client_admin, rpc_overrides={"reserver_ia_professeur": 9, "annuler_ia_professeur": None})
    ia = _Ia(json.dumps(BRUT))
    _avec_ia(client_admin, ia)
    url = f"/classes/{CLASSE_A}/quiz/proposition"
    corps = client_admin.post(url, json={"matiere_id": M, "cours": COURS}).json()
    assert corps["restantes"] == 9 and len(corps["questions"]) == 2
    # Seul le cours part à l'IA.
    assert ia.messages == [f"<<<COURS\n{COURS}\nCOURS>>>"]
    assert client_admin.post(url, json={"matiere_id": M, "cours": "court"}).status_code == 422
    # Rien d'exploitable : l'essai est rendu.
    _avec_ia(client_admin, _Ia("désolé"))
    assert client_admin.post(url, json={"matiere_id": M, "cours": COURS}).status_code == 503
    assert fake.rpc_calls[-1][0] == "annuler_ia_professeur"
    _avec_ia(client_admin, None)
    assert client_admin.post(url, json={"matiere_id": M, "cours": COURS}).status_code == 503


def test_quota_avant_l_ia(client_admin: TestClient) -> None:
    refus = UpstreamError("refus", details={"upstream_code": "PT429", "upstream_details": "ia_quota_reached"})
    _installer(client_admin, rpc_overrides={"reserver_ia_professeur": refus})
    ia = _Ia("{}")
    _avec_ia(client_admin, ia)
    reponse = client_admin.post(f"/classes/{CLASSE_A}/quiz/proposition", json={"matiere_id": M, "cours": COURS})
    assert reponse.status_code == 429 and "demain" in reponse.text and ia.messages == []


def test_professeur(client_admin: TestClient) -> None:
    resultat = {"id": X, "matiere_id": M, "matiere": "Maths", "titre": "Fractions", "publie_le": None, "modifiable": True,
                "questions": [QUESTION | {"id": X, "nb_reponses": 2, "repartition": [1, 1]}],
                "eleves": [{"eleve_id": X, "nom": "TEST", "prenom": "Ama", "bonnes": 1}]}
    resume = {"id": X, "matiere_id": M, "matiere": "Maths", "titre": "Fractions", "publie_le": None, "modifiable": True,
              "nb_questions": 1, "nb_eleves": 2, "nb_copies": 0, "reussite": None}
    fake = _installer(
        client_admin,
        rpc_overrides={"enregistrer_quiz_classe": X, "lister_quiz_classe": [resume], "lire_quiz_classe": resultat,
                       "publier_quiz_classe": None, "supprimer_quiz_classe": None},
    )
    assert client_admin.post(f"/classes/{CLASSE_A}/quiz", json=QUIZ).status_code == 201
    assert client_admin.put(f"/classes/{CLASSE_A}/quiz/{X}", json=QUIZ).json() == {"id": X}
    assert [p["p_quiz_id"] for _, p in fake.rpc_calls] == [None, X]
    assert client_admin.get(f"/classes/{CLASSE_A}/quiz").json() == [resume]
    assert client_admin.get(f"/quiz-classe/{X}").json()["questions"][0]["repartition"] == [1, 1]
    assert client_admin.post(f"/quiz-classe/{X}/envoi").status_code == 204
    assert client_admin.delete(f"/quiz-classe/{X}").status_code == 204


def test_eleve(client_admin: TestClient) -> None:
    copie = {"id": X, "matiere": "Maths", "titre": "Fractions", "bonnes": None,
             "questions": [{"id": X, "enonce": "?", "choix": ["1", "2"]}]}
    rendue = copie | {"bonnes": 1, "questions": [copie["questions"][0] | {"bonne": 1, "explication": None, "reponse": 1}]}
    mien = {"id": X, "matiere": "Maths", "titre": "Fractions", "publie_le": "2027-01-11T10:00:00Z", "nb_questions": 1,
            "bonnes": None}
    fake = _installer(
        client_admin,
        rpc_overrides={"mes_quiz_classe": [mien], "ouvrir_quiz_classe": copie, "rendre_quiz_classe": rendue},
    )
    assert client_admin.get("/mes-quiz").json() == [mien]
    assert client_admin.get(f"/mes-quiz/{X}").json()["questions"][0]["bonne"] is None
    corps = {"reponses": [{"question_id": X, "choix": 1}]}
    assert client_admin.post(f"/mes-quiz/{X}/copie", json=corps).json()["bonnes"] == 1
    assert fake.rpc_calls[-1][1] == {"p_quiz_id": X, "p_reponses": corps["reponses"]}


def test_a_surveiller(client_admin: TestClient) -> None:
    eleve = {"eleve_id": X, "nom": "TEST", "prenom": "Ama", "classe_id": CLASSE_A, "classe": "6e A", "urgent": True,
             "moyenne": 8.5, "baisses": [{"matiere": "Maths", "avant": 14.0, "apres": 9.0}],
             "faibles": [{"matiere": "SVT", "moyenne": 7.0}], "absences": 3, "non_justifiees": 2,
             "evaluations_manquees": 0, "notes": [{"jour": "2027-01-11", "matiere": "Maths", "valeur": 9.0}]}
    fake = _installer(client_admin, rpc_overrides={"eleves_a_surveiller": [eleve]})
    assert client_admin.get(f"/classes/{CLASSE_A}/a-surveiller").json() == [eleve]
    assert client_admin.get(f"/etablissements/{X}/a-surveiller").status_code == 200
    assert [(p["p_classe_id"], p["p_etablissement_id"]) for _, p in fake.rpc_calls] == [(CLASSE_A, None), (None, X)]


@pytest.mark.parametrize(
    ("code", "detail", "statut"), [("PT409", "quiz_deja_rendu", 409), ("PT404", "quiz_introuvable", 404)]
)
def test_refus_expliques(client_admin: TestClient, code: str, detail: str, statut: int) -> None:
    refus = UpstreamError("refus", details={"upstream_code": code, "upstream_details": detail})
    _installer(client_admin, rpc_overrides={"rendre_quiz_classe": refus})
    reponse = client_admin.post(f"/mes-quiz/{X}/copie", json={"reponses": []})
    assert reponse.status_code == statut and detail not in reponse.text
