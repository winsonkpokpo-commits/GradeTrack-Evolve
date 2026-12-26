"""En anglais, Eureka écrit l'épreuve en anglais."""
from __future__ import annotations

import json
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.services import langue_vivante as service
from tests.conftest import CLASSE_A, MATIERES
from tests.test_phase7_professeur import _installer
from tests.test_quiz_classe import BRUT, COURS, _avec_ia
from tests.test_rattrapage import QUIZ
from tests.test_rattrapage import URL as URL_RATTRAPAGE

M = "66666666-6666-6666-6666-0000000000a1"


class _Ia:
    """Retient les consignes reçues ; ``reponse`` revient à chaque appel."""

    def __init__(self, reponse: Any) -> None:
        self.reponse = json.dumps(reponse)
        self.systemes: list[str] = []

    def completer(self, systeme: str, utilisateur: str, *, max_tokens: int) -> str:
        self.systemes.append(systeme)
        return self.reponse


def _installer_matiere(client: TestClient, ia: _Ia, matiere: dict[str, Any]) -> None:
    _installer(client, {"matiere": [*map(dict, MATIERES), {"id": M} | matiere]}, rpc_overrides={
        "reserver_ia_professeur": 9, "annuler_ia_professeur": None, "lire_quiz_classe": QUIZ | {"matiere_id": M}})
    _avec_ia(client, ia)  # type: ignore[arg-type]


@pytest.mark.parametrize(("matiere", "langue"), [
    ({"nom": "Anglais", "code": "ANG"}, "anglais"),
    ({"nom": "Mon anglais", "code": None}, "anglais"),
    ({"nom": "Langue vivante 2", "code": "LV2"}, "la langue étrangère du cours"),
    ({"nom": "Français", "code": "FRA"}, None),
])
def test_les_consignes_suivent_la_matiere(client_admin: TestClient, matiere: dict[str, Any], langue: str | None) -> None:
    ia = _Ia(BRUT)
    _installer_matiere(client_admin, ia, matiere)
    demande = {"matiere_id": M, "cours": COURS}
    client_admin.post(f"/classes/{CLASSE_A}/exercices/proposition", json=demande)
    client_admin.post(f"/classes/{CLASSE_A}/quiz/proposition", json=demande)
    client_admin.post(URL_RATTRAPAGE)
    assert len(ia.systemes) == 3
    for systeme in ia.systemes:
        assert (f"Matière : langue étrangère ({langue})" in systeme) == (langue is not None)


def test_tout_en_anglais_sauf_les_bases() -> None:
    assert service.pour_exercices("S", None, "bases") == service.pour_quiz("S", None) == "S"
    assert "Aucun mot de français" not in service.pour_exercices("S", "anglais", "bases")
    for niveau in ("consolider", "approfondir"):
        assert "Aucun mot de français" in service.pour_exercices("S", "anglais", niveau)
    trois = service.pour_trois_niveaux("S", "anglais")
    assert '"bases" : les consignes' in trois and '"consolider" et "approfondir" : TOUT' in trois
