"""Séance de rattrapage (0065), avec une IA simulée."""
from __future__ import annotations

import json
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.services.rattrapage import SYSTEME_RATTRAPAGE, SYSTEME_REPONDRE, questions_a_reprendre
from tests.conftest import CLASSE_A
from tests.test_phase7_professeur import _installer
from tests.test_quiz_classe import M, X, _avec_ia

Q = [f"66666666-0000-4000-8000-00000000000{n}" for n in range(1, 5)]
URL = f"/classes/{CLASSE_A}/quiz/{X}/rattrapage/proposition"


def _question(n: int, repartition: list[int], nb: int = 10) -> dict[str, Any]:
    return {"id": Q[n], "enonce": f"Question {n} ?", "choix": ["juste", "piège", "autre"], "bonne": 1,
            "explication": None, "nb_reponses": nb, "repartition": repartition}


# Ratée, comprise, sans réponse, la plus ratée.
QUESTIONS = [_question(0, [6, 3, 1]), _question(1, [8, 1, 1]), _question(2, [0, 0, 0], 0), _question(3, [2, 1, 5])]
QUIZ = {"id": X, "matiere_id": M, "matiere": "Maths", "titre": "Fractions", "publie_le": "2027-01-11T10:00:00Z",
        "modifiable": True, "questions": QUESTIONS,
        "eleves": [{"eleve_id": X, "nom": "AGBO_SECRET", "prenom": "Ama", "bonnes": 1}]}


def _etape(numero: Any = 1, **plus: Any) -> dict[str, Any]:
    return {"numero": numero, "rappel": "L'idée", "exemple": "2 + 2 = 4", "enonce": "3 + 3 ?", "choix": ["5", "6", "9"],
            "reponse": "6", "explication": "Deux fois trois."} | plus


class _Ia:
    def __init__(self, etapes: Any, choix: Any = 2) -> None:
        self.etapes, self.choix = etapes, choix
        self.messages: list[str] = []

    def completer(self, systeme: str, utilisateur: str, *, max_tokens: int) -> str:
        self.messages.append(utilisateur)
        if systeme == SYSTEME_RATTRAPAGE:
            return self.etapes if isinstance(self.etapes, str) else json.dumps({"etapes": self.etapes})
        assert systeme == SYSTEME_REPONDRE
        return json.dumps({"reponses": [{"numero": 1, "choix": self.choix}, {"numero": 2, "choix": 1}]})


def _proposer(client: TestClient, ia: _Ia | None, quiz: dict[str, Any] = QUIZ) -> tuple[Any, Any]:
    fake = _installer(client, rpc_overrides={
        "lire_quiz_classe": quiz, "reserver_ia_professeur": 9, "annuler_ia_professeur": None})
    _avec_ia(client, ia)  # type: ignore[arg-type]
    return client.post(URL), fake


def test_les_plus_ratees_d_abord() -> None:
    assert [q["id"] for q in questions_a_reprendre(QUESTIONS)] == [Q[3], Q[0]]


def test_proposer(client_admin: TestClient) -> None:
    ia = _Ia([_etape(2), _etape(1, enonce="4 + 2 ?")])
    reponse, _ = _proposer(client_admin, ia)
    etapes = reponse.json()["etapes"]
    assert [(e["question_id"], e["bonne"], e["confirmee"]) for e in etapes] == [(Q[3], 2, True), (Q[0], 2, False)]
    # L'erreur la plus fréquente part, pas les noms ni les nombres d'élèves.
    assert "Erreur fréquente : autre" in ia.messages[0] and "SECRET" not in "".join(ia.messages)
    # La deuxième réponse se fait sans le corrigé.
    assert "Deux fois trois" not in ia.messages[1] and "2) 6" in ia.messages[1]


@pytest.mark.parametrize(
    "etapes",
    ["désolé", [], [_etape(9)], [_etape(reponse="7")], [_etape(choix=["6", "6 "])], [_etape(rappel=" ")], ["x"], [_etape("1")]],
)
def test_rien_d_exploitable_rend_l_essai(client_admin: TestClient, etapes: Any) -> None:
    reponse, fake = _proposer(client_admin, _Ia(etapes))
    assert reponse.status_code == 503 and fake.rpc_calls[-1][0] == "annuler_ia_professeur"


def test_classe_qui_a_compris_ne_coute_rien(client_admin: TestClient) -> None:
    ia = _Ia([])
    reponse, fake = _proposer(client_admin, ia, QUIZ | {"questions": [QUESTIONS[1]]})
    assert reponse.status_code == 422 and ia.messages == [] and [n for n, _ in fake.rpc_calls] == ["lire_quiz_classe"]
    reponse, fake = _proposer(client_admin, None)
    assert reponse.status_code == 503 and fake.rpc_calls == []


def _saisie(**plus: Any) -> dict[str, Any]:
    return {"question_id": Q[0], "rappel": "r", "exemple": "e", "enonce": "?", "choix": ["a", "b"], "bonne": 1,
            "explication": "x", "confirmee": None} | plus


def test_professeur(client_admin: TestClient) -> None:
    seance = {"etapes": [_saisie()], "publie_le": None, "modifiable": True,
              "eleves": [{"eleve_id": X, "nom": "TEST", "prenom": "Ama", "a_reprendre": 1, "bonnes": None, "total": None}]}
    fake = _installer(client_admin, rpc_overrides={
        "lire_rattrapage": None, "enregistrer_rattrapage": None, "publier_rattrapage": None, "supprimer_rattrapage": None})
    url = f"/quiz-classe/{X}/rattrapage"
    assert client_admin.get(url).json() is None
    fake.rpc_overrides["lire_rattrapage"] = seance
    assert client_admin.get(url).json()["eleves"][0]["a_reprendre"] == 1
    assert client_admin.put(url, json={"etapes": [_saisie()]}).status_code == 204
    assert fake.rpc_calls[-1][1] == {"p_quiz_id": X, "p_etapes": [_saisie()]}
    assert client_admin.put(url, json={"etapes": []}).status_code == 422
    assert client_admin.post(f"{url}/envoi").status_code == 204
    assert client_admin.delete(url).status_code == 204


def test_eleve(client_eleve_a: TestClient) -> None:
    mien = {"id": X, "matiere": "Maths", "titre": "Fractions", "nb_etapes": 1, "bonnes": None, "total": None}
    _installer(client_eleve_a, rpc_overrides={
        "mes_rattrapages": [mien], "rendre_rattrapage": {"bonnes": 1, "total": 1},
        "ouvrir_rattrapage": {"id": X, "matiere": "Maths", "titre": "Fractions", "etapes": [_saisie(confirmee=False)]}})
    assert client_eleve_a.get("/mes-rattrapages").json() == [mien]
    corps = client_eleve_a.get(f"/mes-rattrapages/{X}").json()
    # Le doute d'Eureka ne concerne que le professeur.
    assert corps["etapes"][0]["bonne"] == 1 and "confirmee" not in corps["etapes"][0]
    passage = {"reponses": [{"question_id": Q[0], "choix": 1}]}
    assert client_eleve_a.post(f"/mes-rattrapages/{X}/passage", json=passage).json() == {"bonnes": 1, "total": 1}
    assert client_eleve_a.post(f"/mes-rattrapages/{X}/passage", json={"reponses": []}).status_code == 422
