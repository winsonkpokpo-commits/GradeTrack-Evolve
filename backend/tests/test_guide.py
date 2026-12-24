"""L'essentiel d'un cours (0054), avec une IA simulée."""
from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from app.services import ia
from app.services.ia import IaIndisponibleError
from tests.conftest import ELEVE_A_ID
from tests.test_generation import (
    CARNET_A,
    CARNET_B,
    P1,
    P2,
    SOURCE_A,
    SOURCE_B,
    SOURCE_VIDE,
    FakeQuotaClient,
    FausseIa,
    _brancher,
    base,  # noqa: F401  (fixture)
)

GUIDE = {
    "resume": " La loi d'Ohm relie tension, résistance et intensité. ",
    "points": [
        {"texte": "U = R × I.", "passage": 1},
        {"texte": "En série, les résistances s'additionnent.", "passage": "P2"},
        {"texte": "", "passage": 1},
        "Sans passage",
    ],
    "termes": [
        {"terme": "Volt", "definition": "Unité de la tension.", "passage": 1},
        {"terme": "volt", "definition": "doublon"},
        {"terme": "Sans définition"},
    ],
    "questions": ["Que veut dire R ?", "Que veut dire R ?", "", 3, "Et en série ?"],
}


def _url(carnet: str = CARNET_A, source: str = SOURCE_A) -> str:
    return f"/carnets/{carnet}/sources/{source}/guide"


def test_prepare_enregistre_puis_relit_sans_ia(client_eleve_a: TestClient, base: FakeQuotaClient) -> None:  # noqa: F811
    faux = FausseIa(json.dumps(GUIDE))
    client = _brancher(client_eleve_a, base, faux)
    reponse = client.post(_url())
    assert reponse.status_code == 201, reponse.text
    guide = reponse.json()
    assert guide["resume"] == "La loi d'Ohm relie tension, résistance et intensité."
    assert [(p["texte"], p["passage_id"]) for p in guide["points"]] == [
        ("U = R × I.", P1),
        ("En série, les résistances s'additionnent.", P2),
        ("Sans passage", None),
    ]
    assert [t["terme"] for t in guide["termes"]] == ["Volt"]
    assert guide["questions"] == ["Que veut dire R ?", "Et en série ?"]
    assert guide["partiel"] is False
    assert base.utilisees == 1

    assert client.get(f"/carnets/{CARNET_A}/guides").json() == [guide]
    assert len(faux.messages) == 1 and base.utilisees == 1
    assert base._tables["carnet_guide"][0]["eleve_id"] == ELEVE_A_ID


def test_refaire_remplace_le_guide(client_eleve_a: TestClient, base: FakeQuotaClient) -> None:  # noqa: F811
    client = _brancher(client_eleve_a, base, FausseIa(json.dumps(GUIDE)))
    client.post(_url())
    _brancher(client_eleve_a, base, FausseIa(json.dumps(GUIDE | {"resume": "Nouveau."})))
    assert client.post(_url()).status_code == 201
    assert [g["resume"] for g in base._tables["carnet_guide"]] == ["Nouveau."]


def test_carnet_ou_source_d_un_autre(client_eleve_a: TestClient, base: FakeQuotaClient) -> None:  # noqa: F811
    client = _brancher(client_eleve_a, base, FausseIa(json.dumps(GUIDE)))
    assert client.post(_url(CARNET_B, SOURCE_B)).status_code == 404
    assert client.post(_url(CARNET_A, SOURCE_B)).status_code == 404
    assert client.get(f"/carnets/{CARNET_B}/guides").json() == []
    assert client.post(_url(source=SOURCE_VIDE)).status_code == 422
    assert base.utilisees == 0


@pytest.mark.parametrize(
    "reponse",
    [IaIndisponibleError("panne"), "pas de json", json.dumps({"resume": "Seul"}), json.dumps(GUIDE | {"resume": None}),
     json.dumps({"resume": "R", "points": 4, "termes": {}, "questions": None})],
)
def test_un_echec_rend_l_utilisation(
    client_eleve_a: TestClient, base: FakeQuotaClient, reponse: str | Exception  # noqa: F811
) -> None:
    client = _brancher(client_eleve_a, base, FausseIa(reponse))
    assert client.post(_url()).status_code == 503
    assert base.utilisees == 0
    assert not base._tables.get("carnet_guide")


def test_table_absente_ne_coute_pas_d_ia(
    client_eleve_a: TestClient, base: FakeQuotaClient, monkeypatch: pytest.MonkeyPatch  # noqa: F811
) -> None:
    faux = FausseIa(json.dumps(GUIDE))
    client = _brancher(client_eleve_a, base, faux)
    lire = base.select_one

    def select_one(table: str, **kwargs: object) -> object:
        if table == "carnet_guide":
            raise UpstreamError("404", details={"upstream_code": "PGRST205"})
        return lire(table, **kwargs)

    monkeypatch.setattr(base, "select_one", select_one)
    assert client.post(_url()).status_code >= 500
    assert faux.messages == [] and base.utilisees == 0


def test_ia_non_configuree_et_anonyme(
    client_eleve_a: TestClient, client_anonyme: TestClient, base: FakeQuotaClient  # noqa: F811
) -> None:
    assert _brancher(client_eleve_a, base, None).post(_url()).status_code == 503
    assert client_anonyme.post(_url()).status_code == 401
    assert client_anonyme.get(f"/carnets/{CARNET_A}/guides").status_code == 401


def test_un_cours_long_est_signale_partiel() -> None:
    faux = FausseIa(json.dumps(GUIDE))
    passages = [(P1, "a" * 4000)] * 11
    guide = ia.preparer_guide(faux, "Long", passages)
    assert guide is not None and guide.partiel
