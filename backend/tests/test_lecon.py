"""Leçon pas à pas (0067), avec une IA simulée : rien de non vérifié n'arrive à l'élève."""
from __future__ import annotations

import json
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.services.ia import IaIndisponibleError
from app.services.lecon import SYSTEME_LECON
from app.services.rattrapage import SYSTEME_REPONDRE
from tests.conftest import ELEVE_A_ID
from tests.test_generation import (
    CARNET_A,
    CARNET_B,
    SOURCE_A,
    SOURCE_B,
    SOURCE_VIDE,
    FakeQuotaClient,
    _brancher,
    base,  # noqa: F401  (fixture)
)

URL = f"/carnets/{CARNET_A}/sources/{SOURCE_A}/lecon"


def _etape(titre: Any = "La tension", **plus: Any) -> dict[str, Any]:
    return {"titre": titre, "rappel": "L'idée", "exemple": "6 = 2 × 3", "enonce": "3 × 4 ?", "choix": ["7", "12", "9"],
            "reponse": "12", "explication": "Trois fois quatre."} | plus


class _Ia:
    def __init__(self, etapes: Any, choix: list[Any]) -> None:
        self.etapes, self.choix = etapes, choix
        self.appels: list[tuple[str, str]] = []

    def completer(self, systeme: str, utilisateur: str, *, max_tokens: int) -> str:
        self.appels.append((systeme, utilisateur))
        if systeme.startswith(SYSTEME_LECON):
            if isinstance(self.etapes, Exception):
                raise self.etapes
            return json.dumps({"etapes": self.etapes})
        assert systeme == SYSTEME_REPONDRE
        return json.dumps({"reponses": [{"numero": n, "choix": c} for n, c in enumerate(self.choix, 1)]})


def test_prepare_verifie_et_relit_sans_ia(client_eleve_a: TestClient, base: FakeQuotaClient) -> None:  # noqa: F811
    # La 2 n'est pas retrouvée ; une étape sans titre ou sans bonne réponse est écartée avant.
    etapes = [_etape("A"), _etape("B"), _etape(None), _etape("X", reponse="100"), _etape("C"), _etape("D"), "texte"]
    ia = _Ia(etapes, [2, 1, 2, 2])
    client = _brancher(client_eleve_a, base, ia)  # type: ignore[arg-type]
    reponse = client.post(URL)
    assert reponse.status_code == 201, reponse.text
    lecon = reponse.json()
    assert [e["titre"] for e in lecon["etapes"]] == ["A", "C", "D"]
    assert lecon["etapes"][0]["bonne"] == 2 and lecon["bonnes"] is None and lecon["niveau"] == "consolider"
    assert client.get(f"/carnets/{CARNET_A}/lecons").json() == [lecon]
    # Deux appels, une seule utilisation ; la vérification ne voit pas la solution.
    assert len(ia.appels) == 2 and base.utilisees == 1
    assert "Trois fois quatre" not in ia.appels[1][1]
    assert base._tables["carnet_lecon"][0]["eleve_id"] == ELEVE_A_ID


def test_resultat_garde_puis_efface_par_une_nouvelle_lecon(
    client_eleve_a: TestClient, base: FakeQuotaClient  # noqa: F811
) -> None:
    client = _brancher(client_eleve_a, base, _Ia([_etape(t) for t in "ABC"], [2, 2, 2]))  # type: ignore[arg-type]
    assert client.put(f"{URL}/resultat", json={"bonnes": 1}).status_code == 404
    client.post(URL)
    assert client.put(f"{URL}/resultat", json={"bonnes": 4}).status_code == 422
    assert client.put(f"{URL}/resultat", json={"bonnes": -1}).status_code == 422
    assert client.put(f"{URL}/resultat", json={"bonnes": 2}).status_code == 204
    assert client.get(f"/carnets/{CARNET_A}/lecons").json()[0]["bonnes"] == 2
    assert client.post(URL).json()["bonnes"] is None
    assert [x["bonnes"] for x in base._tables["carnet_lecon"]] == [None]


@pytest.mark.parametrize(("etapes", "choix"), [
    (IaIndisponibleError("panne"), []), ("rien", []), ([_etape("A"), _etape("B")], [2, 2]),
    ([_etape(t) for t in "ABCD"], [2, 2, 1, None]),
])
def test_trop_peu_d_etapes_sures_rend_l_utilisation(
    client_eleve_a: TestClient, base: FakeQuotaClient, etapes: Any, choix: list[Any]  # noqa: F811
) -> None:
    assert _brancher(client_eleve_a, base, _Ia(etapes, choix)).post(URL).status_code == 503  # type: ignore[arg-type]
    assert base.utilisees == 0 and not base._tables.get("carnet_lecon")


def test_acces(client_eleve_a: TestClient, client_anonyme: TestClient, base: FakeQuotaClient) -> None:  # noqa: F811
    client = _brancher(client_eleve_a, base, _Ia([], []))  # type: ignore[arg-type]
    assert client.post(f"/carnets/{CARNET_B}/sources/{SOURCE_B}/lecon").status_code == 404
    assert client.post(f"/carnets/{CARNET_A}/sources/{SOURCE_B}/lecon").status_code == 404
    assert client.post(f"/carnets/{CARNET_A}/sources/{SOURCE_VIDE}/lecon").status_code == 422
    assert client.put(f"/carnets/{CARNET_B}/sources/{SOURCE_B}/lecon/resultat", json={"bonnes": 1}).status_code == 404
    assert _brancher(client_eleve_a, base, None).post(URL).status_code == 503
    assert base.utilisees == 0
    assert client_anonyme.post(URL).status_code == 401
