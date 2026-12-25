"""Exercices d'un cours (0060), avec une IA simulée : rien de non vérifié n'arrive à l'élève."""
from __future__ import annotations

import json
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from app.services import exercice as service
from app.services.exercice import comparer
from app.services.ia import IaIndisponibleError
from tests.conftest import ELEVE_A_ID, ELEVE_B_ID
from tests.test_generation import (
    CARNET_A,
    CARNET_B,
    P1,
    P2,
    SOURCE_A,
    SOURCE_B,
    SOURCE_VIDE,
    FakeQuotaClient,
    _brancher,
    base,  # noqa: F401  (fixture)
)

URL = f"/carnets/{CARNET_A}/sources/{SOURCE_A}/exercices"


def _q(reponse: Any, passage: Any = 1, **autres: Any) -> dict[str, Any]:
    return {"enonce": f"Question {reponse}", "indices": ["Pensez à U = R × I", " "], "corrige": "CORRIGE_SECRET",
            "reponse": reponse, "passage": passage} | autres


def _exercices(*listes: list[dict[str, Any]]) -> str:
    return json.dumps({"exercices": [
        {"titre": f"Exercice {n}", "enonce": f"Situation {n}", "questions": qs} for n, qs in enumerate(listes, 1)
    ]})


def _solutions(**reponses: Any) -> str:
    return json.dumps({"solutions": [
        {"question": k[1:].replace("_", "."), "demarche": "...", "reponse": r} for k, r in reponses.items()
    ]})


class IaEnEtapes:
    """Répond selon la consigne reçue : écrire, résoudre, comparer, corriger."""

    def __init__(self, **reponses: str | Exception) -> None:
        self.reponses = reponses
        self.appels: list[tuple[str, str]] = []

    def completer(self, systeme: str, utilisateur: str, *, max_tokens: int) -> str:
        etape = next(
            nom for nom, debut in {
                "ecrire": service.SYSTEME_EXERCICE, "resoudre": service.SYSTEME_RESOUDRE,
                "comparer": service.SYSTEME_COMPARER, "corriger": service.SYSTEME_CORRIGER,
            }.items() if systeme.startswith(debut)
        )
        self.appels.append((etape, systeme + "\n" + utilisateur))
        reponse = self.reponses[etape]
        if isinstance(reponse, Exception):
            raise reponse
        return reponse

    @property
    def etapes(self) -> list[str]:
        return [e for e, _ in self.appels]


@pytest.mark.parametrize(
    ("a", "b", "attendu"),
    [
        ("2 A", "I = 2 A", True),
        ("$2\\,\\text{A}$", "2 A", True),
        ("$I = \\frac{U}{R} = 0{,}5\\ \\mathrm{A}$", "0.5 A", True),
        ("12", "12 V", True),
        ("3,33 m", "$\\frac{10}{3}$ m", True),
        ("$3 \\times 10^8$ m/s", "300 000 000 m/s", True),
        ("$20 \\text{ m}^2$", "20 m²", True),
        ("5 Ω", "$5\\,\\Omega$", True),
        ("2 A", "3 A", False),
        ("5", "-5", False),
        ("−5", "$-5$", True),
        # Des années ou des effectifs proches restent différents.
        ("1960", "1975", False),
        ("3,3", "3,9", False),
        # Unités différentes, expressions, phrases : il faut comprendre.
        ("1,5 kg", "1500 g", None),
        ("5 mA", "5 MA", None),
        ("x + 2", "x - 2", None),
        ("x = 2 ou x = 3", "x = 3", None),
        ("10 h 30", "10 h 45", None),
        ("La tension augmente.", "Elle augmente", None),
        ("1/0", "1", None),
    ],
)
def test_comparer(a: str, b: str, attendu: bool | None) -> None:
    assert comparer(a, b) is attendu
    assert comparer(b, a) is attendu


def test_cree_verifie_et_relit_sans_ia(client_eleve_a: TestClient, base: FakeQuotaClient) -> None:  # noqa: F811
    ia = IaEnEtapes(
        ecrire=_exercices([_q("2 A"), _q("La tension augmente.", "P2")], [_q("4 V"), _q("6 V")]),
        resoudre=_solutions(q1_1="$2$ A", q1_2="Elle augmente", q2_1=4, q2_2="7 V"),
        comparer=json.dumps({"comparaisons": [{"numero": 1, "memes": True}]}),
    )
    client = _brancher(client_eleve_a, base, ia)  # type: ignore[arg-type]
    reponse = client.post(URL)
    assert reponse.status_code == 201, reponse.text
    # Le deuxième exercice : 6 V contre 7 V, et une seule question sûre ne suffit pas.
    [exercice] = reponse.json()["exercices"]
    assert (exercice["titre"], exercice["niveau"], exercice["bilan"]) == ("Exercice 1", "consolider", None)
    assert [(q["reponse"], q["passage_id"], q["indices"]) for q in exercice["questions"]] == [
        ("2 A", P1, ["Pensez à U = R × I"]), ("La tension augmente.", P2, ["Pensez à U = R × I"])
    ]
    assert ia.etapes == ["ecrire", "resoudre", "comparer"] and base.utilisees == 1

    # À l'aveugle : ni corrigé, ni indices, ni résultat attendu.
    aveugle = ia.appels[1][1]
    assert "Situation 1" in aveugle and "CORRIGE_SECRET" not in aveugle and "Pensez à" not in aveugle
    # Rien sur l'élève ne part.
    assert all(ELEVE_A_ID not in message for _, message in ia.appels)

    assert client.get(f"/carnets/{CARNET_A}/exercices").json() == [exercice]
    assert len(ia.appels) == 3 and base._tables["exercice"][0]["eleve_id"] == ELEVE_A_ID


def test_garde_le_debut_sur_d_un_exercice(client_eleve_a: TestClient, base: FakeQuotaClient) -> None:  # noqa: F811
    ia = IaEnEtapes(
        ecrire=_exercices([_q("1 A"), _q("2 A"), _q("3 A"), _q("4 A")]),
        resoudre=_solutions(q1_1="1 A", q1_2="2 A", q1_3="9 A", q1_4="4 A"),
    )
    reponse = _brancher(client_eleve_a, base, ia).post(URL)  # type: ignore[arg-type]
    assert [q["reponse"] for q in reponse.json()["exercices"][0]["questions"]] == ["1 A", "2 A"]
    assert ia.etapes == ["ecrire", "resoudre"]  # que des nombres : pas de troisième appel


@pytest.mark.parametrize(
    "ia",
    [
        IaEnEtapes(ecrire="pas de json"),
        IaEnEtapes(ecrire=_exercices([_q("1 A", corrige=None), _q("2 A")])),
        IaEnEtapes(ecrire=_exercices([_q("1 A"), _q("2 A")]), resoudre=_solutions(q1_1="1 A", q1_2="8 A")),
        IaEnEtapes(ecrire=_exercices([_q("1 A"), _q("2 A")]), resoudre=_solutions(q1_1=None, q1_2="2 A")),
        IaEnEtapes(ecrire=_exercices([_q("1 A"), _q("2 A")]), resoudre="panne de format"),
        # Sans avis clair sur le sens, la question n'est pas confirmée.
        IaEnEtapes(ecrire=_exercices([_q("une idée"), _q("2 A")]), resoudre=_solutions(q1_1="autre", q1_2="2 A"),
                   comparer='{"comparaisons": [{"numero": 1, "memes": "peut-être"}]}'),
        IaEnEtapes(ecrire=_exercices([_q("1 A"), _q("2 A")]), resoudre=IaIndisponibleError("panne")),
    ],
)
def test_un_exercice_non_verifie_n_est_ni_montre_ni_compte(
    client_eleve_a: TestClient, base: FakeQuotaClient, ia: IaEnEtapes  # noqa: F811
) -> None:
    assert _brancher(client_eleve_a, base, ia).post(URL).status_code == 503  # type: ignore[arg-type]
    assert base.utilisees == 0 and not base._tables.get("exercice")


def test_le_niveau_et_les_exercices_deja_faits_sont_donnes(
    client_eleve_a: TestClient, base: FakeQuotaClient  # noqa: F811
) -> None:
    base._tables["carnet"][0]["niveau_travail"] = "approfondir"
    ia = IaEnEtapes(ecrire=_exercices([_q("1 A"), _q("2 A")]), resoudre=_solutions(q1_1="1 A", q1_2="2 A"))
    client = _brancher(client_eleve_a, base, ia)  # type: ignore[arg-type]
    assert client.post(URL).json()["exercices"][0]["niveau"] == "approfondir"
    assert "Niveau de travail de l'élève : approfondir" in ia.appels[0][1] and "<<<DEJA_FAITS" not in ia.appels[0][1]
    client.post(URL)
    assert "<<<DEJA_FAITS\n- Situation 1" in ia.appels[2][1]


def _exercice(base: FakeQuotaClient, eleve: str = ELEVE_A_ID, source: str = SOURCE_A) -> str:  # noqa: F811
    return str(base.insert_one("exercice", {
        "source_id": source, "eleve_id": eleve, "niveau": "bases", "titre": "T", "enonce": "Situation",
        "questions": [_q("2 A", None) | {"passage_id": None}, _q("4 V", None) | {"passage_id": None}], "bilan": None,
    })["id"])


def _remarques(*verdicts: str) -> str:
    return json.dumps({"questions": [
        {"numero": n, "remarque": f"R{n}", "verdict": v} for n, v in enumerate(verdicts, 1)
    ]})


@pytest.mark.parametrize(("verdicts", "bilan"), [(("juste", "juste"), "reussi"), (("juste", "presque"), "a_refaire")])
def test_corrige_la_reponse_sans_la_garder(
    client_eleve_a: TestClient, base: FakeQuotaClient, verdicts: tuple[str, str], bilan: str  # noqa: F811
) -> None:
    id_ = _exercice(base)
    ia = IaEnEtapes(corriger=_remarques(*verdicts))
    client = _brancher(client_eleve_a, base, ia)  # type: ignore[arg-type]
    reponse = client.post(f"/exercices/{id_}/corriger", json={"reponse": "MA_REPONSE I = 2"})
    assert reponse.status_code == 200, reponse.text
    corps = reponse.json()
    assert corps["bilan"] == bilan and [q["verdict"] for q in corps["questions"]] == list(verdicts)
    assert "CORRIGE_SECRET" in ia.appels[0][1] and "MA_REPONSE" in ia.appels[0][1]
    assert base._tables["exercice"][0]["bilan"] == bilan
    assert "MA_REPONSE" not in json.dumps(base._tables, default=str)


@pytest.mark.parametrize("texte", ["rien", _remarques("juste"), _remarques("juste", "super")])
def test_une_correction_incomplete_est_rendue(
    client_eleve_a: TestClient, base: FakeQuotaClient, texte: str  # noqa: F811
) -> None:
    id_ = _exercice(base)
    client = _brancher(client_eleve_a, base, IaEnEtapes(corriger=texte))  # type: ignore[arg-type]
    assert client.post(f"/exercices/{id_}/corriger", json={"reponse": "x"}).status_code == 503
    assert base.utilisees == 0 and base._tables["exercice"][0]["bilan"] is None


def test_bilan_et_suppression(client_eleve_a: TestClient, base: FakeQuotaClient) -> None:  # noqa: F811
    id_ = _exercice(base)
    client = _brancher(client_eleve_a, base, None)
    assert client.put(f"/exercices/{id_}/bilan", json={"bilan": "a_refaire"}).json()["bilan"] == "a_refaire"
    assert client.put(f"/exercices/{id_}/bilan", json={"bilan": "parfait"}).status_code == 422
    assert client.delete(f"/exercices/{id_}").status_code == 204
    assert client.get(f"/carnets/{CARNET_A}/exercices").json() == []


def test_acces(client_eleve_a: TestClient, client_anonyme: TestClient, base: FakeQuotaClient) -> None:  # noqa: F811
    autre = _exercice(base, ELEVE_B_ID, SOURCE_B)
    ia = IaEnEtapes()
    client = _brancher(client_eleve_a, base, ia)  # type: ignore[arg-type]
    assert client.post(f"/carnets/{CARNET_B}/sources/{SOURCE_B}/exercices").status_code == 404
    assert client.post(f"/carnets/{CARNET_A}/sources/{SOURCE_VIDE}/exercices").status_code == 422
    assert client.get(f"/carnets/{CARNET_B}/exercices").json() == []
    assert client.put(f"/exercices/{autre}/bilan", json={"bilan": "reussi"}).status_code == 404
    assert client.post(f"/exercices/{autre}/corriger", json={"reponse": "x"}).status_code == 404
    client.delete(f"/exercices/{autre}")
    assert len(base._tables["exercice"]) == 1
    assert ia.appels == [] and base.utilisees == 0
    assert _brancher(client_eleve_a, base, None).post(URL).status_code == 503
    for methode, url in [("get", f"/carnets/{CARNET_A}/exercices"), ("post", URL), ("delete", f"/exercices/{autre}")]:
        assert getattr(client_anonyme, methode)(url).status_code == 401


def test_limite_et_table_absente(
    client_eleve_a: TestClient, base: FakeQuotaClient, monkeypatch: pytest.MonkeyPatch  # noqa: F811
) -> None:
    ia = IaEnEtapes(ecrire=_exercices([_q("1 A"), _q("2 A")]), resoudre=_solutions(q1_1="1 A", q1_2="2 A"))
    client = _brancher(client_eleve_a, base, ia)  # type: ignore[arg-type]

    def plein(table: str, payloads: Any) -> Any:
        raise UpstreamError("413", details={"upstream_code": "PT413", "upstream_details": "exercice_limit_reached"})

    monkeypatch.setattr(base, "insert_many", plein)
    reponse = client.post(URL)
    assert reponse.status_code == 413 and "30 exercices" in reponse.json()["detail"] and base.utilisees == 0

    lire = base.select_many

    def absente(table: str, **kw: Any) -> Any:
        if table == "exercice":
            raise UpstreamError("404", details={"upstream_code": "PGRST205"})
        return lire(table, **kw)

    monkeypatch.setattr(base, "select_many", absente)
    ia.appels.clear()
    assert client.post(URL).status_code >= 500 and ia.appels == [] and base.utilisees == 0


def test_consignes_lisibles() -> None:
    for consigne in (service.SYSTEME_EXERCICE, service.SYSTEME_RESOUDRE, service.SYSTEME_CORRIGER):
        assert "{{" not in consigne and r"\\frac{a}{b}" in consigne
