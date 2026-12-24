"""Carte mentale d'un cours (0057), avec une IA simulée."""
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


def _notion(titre: str, passage: object = None, explication: object = "Parce que.") -> dict:
    return {"titre": titre, "explication": explication, "passage": passage}


CARTE = {
    "branches": [
        {"titre": " Tension ", "notions": [_notion("Volt", 1), _notion("Sans explication", 1, None), "mot"]},
        {"titre": "Circuits", "notions": [_notion("volt", 2), _notion("Série", "P2"), _notion("Loin", 99)]},
        {"titre": "Vide", "notions": []},
        {"notions": [_notion("Orpheline")]},
        "branche",
    ]
}


def _url(carnet: str = CARNET_A, source: str = SOURCE_A) -> str:
    return f"/carnets/{carnet}/sources/{source}/carte"


def test_dessine_enregistre_puis_relit_sans_ia(client_eleve_a: TestClient, base: FakeQuotaClient) -> None:  # noqa: F811
    faux = FausseIa(json.dumps(CARTE))
    client = _brancher(client_eleve_a, base, faux)
    reponse = client.post(_url())
    assert reponse.status_code == 201, reponse.text
    carte = reponse.json()
    assert [(b["titre"], [(n["titre"], n["passage_id"]) for n in b["notions"]]) for b in carte["branches"]] == [
        ("Tension", [("Volt", P1)]),
        ("Circuits", [("Série", P2), ("Loin", None)]),
    ]
    assert carte["partiel"] is False and carte["source_id"] == SOURCE_A
    assert client.get(f"/carnets/{CARNET_A}/cartes").json() == [carte]
    assert len(faux.messages) == 1 and base.utilisees == 1
    assert base._tables["carnet_carte"][0]["eleve_id"] == ELEVE_A_ID


def test_refaire_remplace_la_carte(client_eleve_a: TestClient, base: FakeQuotaClient) -> None:  # noqa: F811
    _brancher(client_eleve_a, base, FausseIa(json.dumps(CARTE))).post(_url())
    neuve = {"branches": [{"titre": t, "notions": [_notion(t + " 1")]} for t in "AB"]}
    assert _brancher(client_eleve_a, base, FausseIa(json.dumps(neuve))).post(_url()).status_code == 201
    assert [[b["titre"] for b in c["branches"]] for c in base._tables["carnet_carte"]] == [["A", "B"]]


def test_carte_d_un_autre_ou_sans_texte(client_eleve_a: TestClient, base: FakeQuotaClient) -> None:  # noqa: F811
    client = _brancher(client_eleve_a, base, FausseIa(json.dumps(CARTE)))
    assert client.post(_url(CARNET_B, SOURCE_B)).status_code == 404
    assert client.post(_url(CARNET_A, SOURCE_B)).status_code == 404
    assert client.get(f"/carnets/{CARNET_B}/cartes").json() == []
    assert client.post(_url(source=SOURCE_VIDE)).status_code == 422
    assert base.utilisees == 0


@pytest.mark.parametrize(
    "reponse",
    [IaIndisponibleError("panne"), "pas de json", json.dumps({"branches": 3}),
     json.dumps({"branches": CARTE["branches"][:1]})],
)
def test_un_echec_rend_l_utilisation(
    client_eleve_a: TestClient, base: FakeQuotaClient, reponse: str | Exception  # noqa: F811
) -> None:
    assert _brancher(client_eleve_a, base, FausseIa(reponse)).post(_url()).status_code == 503
    assert base.utilisees == 0 and not base._tables.get("carnet_carte")


def test_table_absente_ne_coute_pas_d_ia(
    client_eleve_a: TestClient, base: FakeQuotaClient, monkeypatch: pytest.MonkeyPatch  # noqa: F811
) -> None:
    faux = FausseIa(json.dumps(CARTE))
    client = _brancher(client_eleve_a, base, faux)
    lire = base.select_one

    def select_one(table: str, **kwargs: object) -> object:
        if table == "carnet_carte":
            raise UpstreamError("404", details={"upstream_code": "PGRST205"})
        return lire(table, **kwargs)

    monkeypatch.setattr(base, "select_one", select_one)
    assert client.post(_url()).status_code >= 500
    assert faux.messages == [] and base.utilisees == 0


def test_carte_sans_ia_ni_compte(
    client_eleve_a: TestClient, client_anonyme: TestClient, base: FakeQuotaClient  # noqa: F811
) -> None:
    assert _brancher(client_eleve_a, base, None).post(_url()).status_code == 503
    assert client_anonyme.post(_url()).status_code == 401
    assert client_anonyme.get(f"/carnets/{CARNET_A}/cartes").status_code == 401


@pytest.mark.parametrize(
    ("brute", "attendue"),
    [
        (r"\frac{a}{b}", r"\frac{a}{b}"),
        (r"$U = R \times I$", r"U = R \times I"),
        (r"$$\sqrt{2}$$", r"\sqrt{2}"),
        (r"\[x^2\]", "x^2"),
        (r"\left(x\right)", r"\left(x\right)"),
        ("$a$ et $b$", None),
        ("  ", None),
        (None, None),
        (4, None),
        ("x" * 301, None),
    ],
)
def test_formule_d_une_notion(brute: object, attendue: str | None) -> None:
    branches = [{"titre": t, "notions": [_notion(t + "1") | {"formule": brute}]} for t in "AB"]
    carte = ia.analyser_carte(json.dumps({"branches": branches}), [P1])
    assert carte is not None
    assert [n.formule for b in carte.branches for n in b.notions] == [attendue] * 2


def test_consigne_en_latex() -> None:
    assert '"\\\\frac{a}{b}"' in ia.SYSTEME_CARTE and "sans Markdown ni LaTeX" not in ia.SYSTEME_CARTE
    assert '"formule": null' in ia.SYSTEME_CARTE and "{{" not in ia.SYSTEME_CARTE


def test_une_carte_sans_formule_reste_lisible(client_eleve_a: TestClient, base: FakeQuotaClient) -> None:  # noqa: F811
    client = _brancher(client_eleve_a, base, FausseIa(json.dumps(CARTE)))
    client.post(_url())
    for branche in base._tables["carnet_carte"][0]["branches"]:
        for notion in branche["notions"]:
            del notion["formule"]  # enregistrée avant l'arrivée des formules
    assert client.get(f"/carnets/{CARNET_A}/cartes").json()[0]["branches"][0]["notions"][0]["formule"] is None


def test_la_carte_reste_lisible() -> None:
    longue = {"branches": [{"titre": f"B{b}", "notions": [_notion(f"{b}-{n}") for n in range(9)]} for b in range(9)]}
    carte = ia.preparer_carte(FausseIa(json.dumps(longue)), "Long", [(P1, "a" * 4000)] * 11)
    assert carte is not None and carte.partiel
    assert [len(b.notions) for b in carte.branches] == [ia.NOTIONS_CARTE_MAX] * ia.BRANCHES_CARTE_MAX
