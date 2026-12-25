"""Niveau de travail (0059) : une règle, un test ; et seul le nom du niveau part à l'IA."""
from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.services.niveau import decider
from tests.conftest import ELEVE_A_ID, ELEVE_B_ID
from tests.test_generation import CARNET_A, CARNET_B, REPONSE_IA, FakeQuotaClient, _brancher, _url
from tests.test_generation import base as base  # noqa: F401  (fixture)

MATIERE = "a5900000-0000-4000-8000-000000000001"


def _notes(*valeurs: float) -> list[dict[str, Any]]:
    return [
        {"valeur": v, "coefficient": 1, "date_evaluation": f"2026-10-{i + 1:02d}"} for i, v in enumerate(valeurs)
    ]


def _quiz(*scores: tuple[int, int]) -> list[dict[str, Any]]:
    return [
        {"nb_correctes": c, "nb_questions": n, "created_at": f"2026-11-{i + 1:02d}"} for i, (c, n) in enumerate(scores)
    ]


@pytest.mark.parametrize(
    ("notes", "quiz", "niveau", "raison"),
    [
        ([], [], "consolider", "Pas encore de note"),
        ([], [(2, 6)], "bases", "2 sur 6"),
        ([], [(4, 6)], "consolider", "4 sur 6"),
        ([], [(6, 6)], "approfondir", "6 sur 6"),
        # Un quiz de deux questions ne décide de rien.
        ([], [(0, 2)], "consolider", "Pas encore de note"),
        ([9.99], [], "bases", "moyenne"),
        ([10], [], "consolider", "moyenne"),
        ([13.99], [], "consolider", "moyenne"),
        ([14], [], "approfondir", "moyenne"),
        # Chute d'au moins 3 points : un niveau plus bas.
        ([18, 18, 15], [], "consolider", "15"),
        ([13, 13, 10], [], "bases", "10"),
        ([18, 18, 15.5], [], "approfondir", "moyenne"),
        # Bonne moyenne, mais ce cours n'est pas su.
        ([19], [(2, 6)], "bases", "2 sur 6"),
        ([19], [(2, 6), (3, 6)], "approfondir", "moyenne"),
        # Moyenne faible : il faut deux quiz réussis pour monter.
        ([6], [(6, 6)], "bases", "moyenne"),
        ([6], [(5, 6), (6, 6)], "consolider", "deux derniers quiz"),
        ([6], [(6, 6), (6, 6), (4, 6)], "bases", "moyenne"),
    ],
)
def test_chaque_situation_a_son_niveau(
    notes: list[float], quiz: list[tuple[int, int]], niveau: str, raison: str
) -> None:
    decision = decider(_notes(*notes), _quiz(*quiz))
    assert decision.niveau == niveau
    assert raison in decision.raison


class IaEspion:
    def __init__(self) -> None:
        self.envois: list[str] = []

    def completer(self, systeme: str, utilisateur: str, *, max_tokens: int) -> str:
        self.envois.append(systeme + "\n" + utilisateur)
        return REPONSE_IA


def _avec_note(base: FakeQuotaClient, valeur: float) -> None:
    base._tables["carnet"][0]["matiere_id"] = MATIERE
    base._tables["tentative_quiz"] = []
    base._tables["note"] = [
        {"eleve_id": ELEVE_A_ID, "matiere_id": MATIERE, "valeur": valeur, "coefficient": 1,
         "date_evaluation": "2026-10-01"},
        # Ni une autre matière, ni un autre élève ne comptent.
        {"eleve_id": ELEVE_A_ID, "matiere_id": "autre", "valeur": 11, "coefficient": 9, "date_evaluation": "2026-10-01"},
        {"eleve_id": ELEVE_B_ID, "matiere_id": MATIERE, "valeur": 11, "coefficient": 9, "date_evaluation": "2026-10-01"},
    ]


@pytest.mark.parametrize(("note", "attendu"), [(6.37, "revoir les bases"), (19.37, "approfondir")])
def test_le_meme_cours_donne_des_consignes_differentes_sans_envoyer_la_note(
    client_eleve_a: TestClient, base: FakeQuotaClient, note: float, attendu: str  # noqa: F811
) -> None:
    _avec_note(base, note)
    espion = IaEspion()
    client = _brancher(client_eleve_a, base, espion)  # type: ignore[arg-type]

    assert client.post(_url()).status_code == 201
    assert f"Niveau de travail de l'élève : {attendu}" in espion.envois[0]
    assert "37" not in espion.envois[0]


def test_l_eleve_choisit_puis_rend_le_choix(client_eleve_a: TestClient, base: FakeQuotaClient) -> None:  # noqa: F811
    _avec_note(base, 6)
    client = _brancher(client_eleve_a, base, None)
    url = f"/carnets/{CARNET_A}/niveau"

    assert client.get(url).json() == {
        "niveau": "bases", "choisi": False, "conseil": "bases", "raison": "Votre moyenne dans cette matière : 6."
    }
    choisi = client.put(url, json={"niveau": "approfondir"}).json()
    assert (choisi["niveau"], choisi["choisi"], choisi["conseil"]) == ("approfondir", True, "bases")
    assert client.get(url).json()["niveau"] == "approfondir"
    assert client.put(url, json={"niveau": None}).json()["niveau"] == "bases"
    assert client.put(url, json={"niveau": "expert"}).status_code == 422
    assert client.put(f"/carnets/{CARNET_B}/niveau", json={"niveau": "bases"}).status_code == 404
