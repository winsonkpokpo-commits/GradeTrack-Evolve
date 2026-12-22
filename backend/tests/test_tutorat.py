"""AI-4 : expliquer une erreur de quiz et s'entraîner sur ses points faibles."""
from __future__ import annotations

import json
from typing import Any

from fastapi.testclient import TestClient

from app.services import ia
from tests.conftest import ELEVE_A_ID, ELEVE_B_ID
from tests.test_demander import CARNET_A, CARNET_B, CARNET_VIDE, P1, P2, P3, _base, _brancher
from tests.test_generation import FausseIa

Q_OHM = "a4100000-0000-4000-8000-000000000001"
Q_SERIE = "a4100000-0000-4000-8000-000000000002"
Q_SANS_PASSAGE = "a4100000-0000-4000-8000-000000000003"
Q_B = "a4100000-0000-4000-8000-00000000000b"
F_FAIBLE = "f4100000-0000-4000-8000-000000000001"
F_SOLIDE = "f4100000-0000-4000-8000-000000000002"
P_B = "93100000-0000-4000-8000-0000000000bb"


def _avec_quiz(nb_caracteres: int = 120) -> Any:
    base = _base(nb_caracteres)
    base._tables["question_quiz"] = [
        {"id": Q_OHM, "carnet_id": CARNET_A, "eleve_id": ELEVE_A_ID, "type": "qcm",
         "enonce": "Quelle est la loi d'Ohm ?", "choix": ["U = R × I", "U = R / I"],
         "reponses_acceptees": ["U = R × I"], "explication": None, "passage_id": P1, "origine": "ia"},
        {"id": Q_SERIE, "carnet_id": CARNET_A, "eleve_id": ELEVE_A_ID, "type": "vrai_faux",
         "enonce": "En série, les résistances se divisent.", "choix": [],
         "reponses_acceptees": ["faux"], "explication": None, "passage_id": P3, "origine": "eleve"},
        {"id": Q_SANS_PASSAGE, "carnet_id": CARNET_A, "eleve_id": ELEVE_A_ID, "type": "reponse_courte",
         "enonce": "Unité de la tension ?", "choix": [], "reponses_acceptees": ["volt"],
         "explication": None, "passage_id": None, "origine": "eleve"},
        {"id": Q_B, "carnet_id": CARNET_B, "eleve_id": ELEVE_B_ID, "type": "vrai_faux",
         "enonce": "Question de B", "choix": [], "reponses_acceptees": ["vrai"],
         "explication": None, "passage_id": P_B, "origine": "eleve"},
    ]
    base._tables["fiche"] = [
        {"id": F_FAIBLE, "carnet_id": CARNET_A, "eleve_id": ELEVE_A_ID, "recto": "Unité de la tension",
         "verso": "Le volt", "nb_revisions": 3, "nb_reussites": 0, "passage_id": P2},
        {"id": F_SOLIDE, "carnet_id": CARNET_A, "eleve_id": ELEVE_A_ID, "recto": "Loi d'Ohm",
         "verso": "U = R × I", "nb_revisions": 4, "nb_reussites": 4, "passage_id": P1},
    ]
    return base


def _explication(texte: str, trouve: bool = True) -> FausseIa:
    return FausseIa(json.dumps({"trouve": trouve, "reponse": texte}, ensure_ascii=False))


def _questions_ia(*questions: dict[str, Any]) -> FausseIa:
    return FausseIa(json.dumps({"questions": list(questions)}, ensure_ascii=False))


# ------------------------------------------------------- Comprendre mon erreur


def test_l_erreur_est_expliquee_avec_le_passage_de_la_question_en_tete(client_eleve_a: TestClient) -> None:
    base = _avec_quiz(nb_caracteres=ia.TEXTE_MAX + 1)
    fausse = _explication("La loi d'Ohm s'écrit U = R × I [P1]. Tu as inversé R et I.")
    client = _brancher(client_eleve_a, base, fausse)

    reponse = client.post(
        f"/carnets/{CARNET_A}/questions/{Q_OHM}/expliquer", json={"reponse_donnee": "U = R / I"}
    )

    assert reponse.status_code == 200, reponse.text
    corps = reponse.json()
    assert corps["trouve"] is True
    assert corps["reponse"] == "La loi d'Ohm s'écrit U = R × I [1]. Tu as inversé R et I."
    assert [(c["numero"], c["passage_id"]) for c in corps["citations"]] == [(1, P1)]
    assert corps["utilisations_restantes"] == 19
    message = fausse.messages[0]
    # Le passage lié à la question arrive en premier, même s'il n'est pas le mieux classé.
    assert message.index("[P1]\nLa loi d'Ohm") < message.index("[P2]\nEn série")
    assert "QUESTION\nQuelle est la loi d'Ohm ?\nQUESTION" in message
    assert "- U = R / I" in message
    assert "REPONSE_ELEVE\nU = R / I\nREPONSE_ELEVE" in message
    assert "BONNE_REPONSE\nU = R × I\nBONNE_REPONSE" in message
    assert "Texte de B" not in message


def test_une_question_sans_reponse_est_signalee(client_eleve_a: TestClient) -> None:
    base = _avec_quiz()
    fausse = _explication("Les résistances en série s'additionnent [P3].")
    client = _brancher(client_eleve_a, base, fausse)

    reponse = client.post(f"/carnets/{CARNET_A}/questions/{Q_SERIE}/expliquer", json={})

    assert reponse.status_code == 200, reponse.text
    assert "REPONSE_ELEVE\n(pas de réponse)\nREPONSE_ELEVE" in fausse.messages[0]


def test_la_question_d_un_autre_eleve_est_introuvable(client_eleve_a: TestClient) -> None:
    base = _avec_quiz()
    fausse = _explication("…")
    client = _brancher(client_eleve_a, base, fausse)

    assert client.post(f"/carnets/{CARNET_B}/questions/{Q_B}/expliquer", json={}).status_code == 404
    assert client.post(f"/carnets/{CARNET_A}/questions/{Q_B}/expliquer", json={}).status_code == 404
    assert fausse.messages == []
    assert base.utilisees == 0


def test_sans_cours_pas_d_appel_ni_de_quota(client_eleve_a: TestClient) -> None:
    base = _avec_quiz()
    base._tables["question_quiz"].append(
        {"id": "a4100000-0000-4000-8000-0000000000ee", "carnet_id": CARNET_VIDE, "eleve_id": ELEVE_A_ID,
         "type": "vrai_faux", "enonce": "Sans cours", "choix": [], "reponses_acceptees": ["vrai"],
         "explication": None, "passage_id": None, "origine": "eleve"}
    )
    fausse = _explication("…")
    client = _brancher(client_eleve_a, base, fausse)

    corps = client.post(
        f"/carnets/{CARNET_VIDE}/questions/a4100000-0000-4000-8000-0000000000ee/expliquer", json={}
    ).json()

    assert corps["trouve"] is False
    assert "passage du cours" in corps["reponse"]
    assert fausse.messages == []
    assert base.utilisees == 0


def test_une_explication_inexploitable_rend_le_quota(client_eleve_a: TestClient) -> None:
    base = _avec_quiz()
    client = _brancher(client_eleve_a, base, FausseIa("pas du JSON"))

    reponse = client.post(f"/carnets/{CARNET_A}/questions/{Q_OHM}/expliquer", json={"reponse_donnee": "x"})

    assert reponse.status_code == 503
    assert base.utilisees == 0


def test_l_ia_non_configuree_refuse_l_explication(client_eleve_a: TestClient) -> None:
    client = _brancher(client_eleve_a, _avec_quiz(), None)

    reponse = client.post(f"/carnets/{CARNET_A}/questions/{Q_OHM}/expliquer", json={})

    assert reponse.status_code == 503


# --------------------------------------------------------- Entraînement ciblé


def test_l_entrainement_sur_les_erreurs_cree_de_nouvelles_questions(client_eleve_a: TestClient) -> None:
    base = _avec_quiz(nb_caracteres=ia.TEXTE_MAX + 1)
    fausse = _questions_ia(
        {"type": "vrai_faux", "enonce": "U = R × I est la loi d'Ohm.", "reponse": "vrai",
         "explication": "C'est la formule du cours.", "passage": 1},
        # Doublon d'une question existante : écarté.
        {"type": "qcm", "enonce": "Quelle est la loi d'Ohm ?", "choix": ["a", "b"], "reponse": "a", "passage": 1},
        {"type": "reponse_courte", "enonce": "Que deviennent deux résistances en série ?",
         "reponses": ["elles s'additionnent"], "passage": 2},
        # Invalide (bonne réponse hors des choix) : écarté.
        {"type": "qcm", "enonce": "Choix faux", "choix": ["x", "y"], "reponse": "z", "passage": 1},
    )
    client = _brancher(client_eleve_a, base, fausse)

    reponse = client.post(f"/carnets/{CARNET_A}/entrainement", json={"question_ids": [Q_OHM, Q_SERIE]})

    assert reponse.status_code == 201, reponse.text
    corps = reponse.json()
    assert corps["utilisations_restantes"] == 19
    assert [q["enonce"] for q in corps["questions"]] == [
        "U = R × I est la loi d'Ohm.",
        "Que deviennent deux résistances en série ?",
    ]
    # Posées sans leurs réponses.
    assert all("reponses_acceptees" not in q for q in corps["questions"])
    creees = [q for q in base._tables["question_quiz"] if q["enonce"] == "U = R × I est la loi d'Ohm."]
    assert creees[0]["origine"] == "ia"
    assert creees[0]["eleve_id"] == ELEVE_A_ID
    assert creees[0]["passage_id"] == P1
    message = fausse.messages[0]
    # Les passages des questions ratées sont envoyés en tête, avec les notions.
    assert message.index("[P1]\nLa loi d'Ohm") < message.index("[P2]\nEn série")
    assert "- Quelle est la loi d'Ohm ? → U = R × I" in message
    assert "- En série, les résistances se divisent. → faux" in message
    assert "Texte de B" not in message


def test_l_entrainement_sans_question_utilise_les_points_faibles(client_eleve_a: TestClient) -> None:
    base = _avec_quiz()
    fausse = _questions_ia(
        {"type": "reponse_courte", "enonce": "En quelle unité mesure-t-on une tension ?",
         "reponses": ["volt", "en volts"], "passage": 1},
    )
    client = _brancher(client_eleve_a, base, fausse)

    reponse = client.post(f"/carnets/{CARNET_A}/entrainement", json={})

    assert reponse.status_code == 201, reponse.text
    message = fausse.messages[0]
    assert "- Unité de la tension → Le volt" in message
    # La fiche réussie n'est pas un point faible.
    assert "Loi d'Ohm → U = R × I" not in message
    # Le passage de la fiche faible passe en tête.
    assert message.index("[P1]\nLa tension") < message.index("[P2]\nLa loi d'Ohm")


def test_l_entrainement_refuse_une_question_d_un_autre_carnet(client_eleve_a: TestClient) -> None:
    base = _avec_quiz()
    fausse = _questions_ia()
    client = _brancher(client_eleve_a, base, fausse)

    reponse = client.post(f"/carnets/{CARNET_A}/entrainement", json={"question_ids": [Q_B]})

    assert reponse.status_code == 422
    assert fausse.messages == []
    assert base.utilisees == 0


def test_sans_point_faible_pas_d_entrainement(client_eleve_a: TestClient) -> None:
    base = _avec_quiz()
    base._tables["fiche"] = [f for f in base._tables["fiche"] if f["id"] == F_SOLIDE]
    fausse = _questions_ia()
    client = _brancher(client_eleve_a, base, fausse)

    reponse = client.post(f"/carnets/{CARNET_A}/entrainement", json={})

    assert reponse.status_code == 422
    assert "Aucun point faible" in reponse.json()["detail"]
    assert fausse.messages == []
    assert base.utilisees == 0


def test_un_entrainement_sans_question_nouvelle_rend_le_quota(client_eleve_a: TestClient) -> None:
    base = _avec_quiz()
    fausse = _questions_ia(
        {"type": "vrai_faux", "enonce": "  quelle est la LOI d'ohm ?", "reponse": "vrai", "passage": 1},
    )
    client = _brancher(client_eleve_a, base, fausse)

    reponse = client.post(f"/carnets/{CARNET_A}/entrainement", json={"question_ids": [Q_OHM]})

    assert reponse.status_code == 503
    assert base.utilisees == 0
    assert len(base._tables["question_quiz"]) == 4


def test_un_passage_d_un_autre_carnet_n_est_jamais_envoye(client_eleve_a: TestClient) -> None:
    base = _avec_quiz(nb_caracteres=ia.TEXTE_MAX + 1)
    # Question de A qui pointerait vers un passage de B (donnée incohérente).
    base._tables["question_quiz"][0]["passage_id"] = P_B
    fausse = _explication("La loi d'Ohm [P1].")
    client = _brancher(client_eleve_a, base, fausse)

    client.post(f"/carnets/{CARNET_A}/questions/{Q_OHM}/expliquer", json={})

    assert "Texte de B" not in fausse.messages[0]
