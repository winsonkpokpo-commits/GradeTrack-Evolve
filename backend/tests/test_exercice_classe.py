"""Le même exercice en trois niveaux (0063), avec une IA simulée."""
from __future__ import annotations

import json
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.services import exercice as service
from app.services.exercice_niveaux import SYSTEME_NIVEAUX
from tests.conftest import CLASSE_A, ELEVE_A_ID
from tests.test_phase7_professeur import _installer
from tests.test_quiz_classe import COURS, M, X, _avec_ia

NIVEAUX = ("bases", "consolider", "approfondir")
URL = f"/classes/{CLASSE_A}/exercices"


def _version(reponse: str = "2 A", **plus: Any) -> dict[str, Any]:
    question = {"enonce": "Calculez I.", "indices": ["I = U / R"], "corrige": "6 / 3 = 2", "reponse": reponse} | plus
    return {"enonce": "Une pile de 6 V et une résistance de 3 Ω.", "questions": [question]}


def _brut(**versions: Any) -> str:
    return json.dumps({"titre": "Loi d'Ohm"} | {n: _version() for n in NIVEAUX} | versions)


class _Ia:
    def __init__(self, exercice: str) -> None:
        self.exercice = exercice
        self.messages: list[str] = []

    def completer(self, systeme: str, utilisateur: str, *, max_tokens: int) -> str:
        self.messages.append(utilisateur)
        if systeme == SYSTEME_NIVEAUX:
            return self.exercice
        assert systeme == service.SYSTEME_RESOUDRE
        # La troisième version trouve un autre résultat.
        return json.dumps({"solutions": [
            {"question": "1.1", "reponse": "2 A"}, {"question": "2.1", "reponse": "I = 2 A"}, {"question": "3.1", "reponse": "5 A"},
        ]})


def _installer_ia(client: TestClient, ia: _Ia) -> Any:
    fake = _installer(client, rpc_overrides={"reserver_ia_professeur": 9, "annuler_ia_professeur": None})
    _avec_ia(client, ia)  # type: ignore[arg-type]
    return fake


def test_proposer_garde_tout_et_signale_le_doute(client_admin: TestClient) -> None:
    ia = _Ia(_brut())
    _installer_ia(client_admin, ia)
    corps = client_admin.post(f"{URL}/proposition", json={"matiere_id": M, "cours": COURS}).json()
    assert corps["titre"] == "Loi d'Ohm" and corps["restantes"] == 9
    assert [corps["niveaux"][n]["questions"][0]["confirmee"] for n in NIVEAUX] == [True, True, False]
    # Seul le cours part ; la deuxième résolution ne voit pas le corrigé.
    assert COURS in ia.messages[0] and "6 / 3 = 2" not in ia.messages[1] and "I = U / R" not in ia.messages[1]


@pytest.mark.parametrize("brut", ["désolé", "[]", _brut(bases=None), _brut(approfondir=_version(corrige=""))])
def test_niveau_manquant_rend_l_essai(client_admin: TestClient, brut: str) -> None:
    fake = _installer_ia(client_admin, _Ia(brut))
    assert client_admin.post(f"{URL}/proposition", json={"matiere_id": M, "cours": COURS}).status_code == 503
    assert fake.rpc_calls[-1][0] == "annuler_ia_professeur"


def test_sans_ia(client_admin: TestClient) -> None:
    fake = _installer(client_admin)
    _avec_ia(client_admin, None)
    assert client_admin.post(f"{URL}/proposition", json={"matiere_id": M, "cours": COURS}).status_code == 503
    assert fake.rpc_calls == []


def test_professeur(client_admin: TestClient) -> None:
    niveaux = {n: _version(confirmee=None) for n in NIVEAUX}
    saisie = {"matiere_id": M, "titre": "Loi d'Ohm", "niveaux": niveaux}
    resume = {"id": X, "matiere_id": M, "matiere": "PCT", "titre": "Loi d'Ohm", "publie_le": None, "modifiable": True,
              "nb_eleves": 2, "nb_faits": 0}
    detail = {k: v for k, v in resume.items() if not k.startswith("nb_")} | {
        "niveaux": niveaux, "eleves": [{"eleve_id": X, "nom": "TEST", "prenom": "Ama", "bilans": {"bases": "reussi"}}]}
    fake = _installer(client_admin, rpc_overrides={
        "enregistrer_exercice_classe": X, "lister_exercices_classe": [resume], "lire_exercice_classe": detail,
        "publier_exercice_classe": None, "supprimer_exercice_classe": None})
    assert client_admin.post(URL, json=saisie).status_code == 201
    assert client_admin.put(f"{URL}/{X}", json=saisie).json() == {"id": X}
    assert [p["p_exercice_id"] for _, p in fake.rpc_calls] == [None, X]
    assert client_admin.post(URL, json=saisie | {"niveaux": {"bases": _version()}}).status_code == 422
    assert client_admin.get(URL).json() == [resume]
    assert client_admin.get(f"/exercices-classe/{X}").json()["eleves"][0]["bilans"] == {"bases": "reussi"}
    assert client_admin.post(f"/exercices-classe/{X}/envoi").status_code == 204
    assert client_admin.delete(f"/exercices-classe/{X}").status_code == 204


@pytest.mark.parametrize(("valeurs", "conseil"), [([], "consolider"), ([6, 7], "bases"), ([16, 17], "approfondir")])
def test_eleve(client_eleve_a: TestClient, valeurs: list[int], conseil: str) -> None:
    ouvert = {"id": X, "matiere_id": M, "matiere": "PCT", "titre": "Loi d'Ohm", "bilans": {},
              "niveaux": {n: _version(confirmee=False) for n in NIVEAUX}}
    mien = {"id": X, "matiere": "PCT", "titre": "Loi d'Ohm", "publie_le": "2027-01-11T10:00:00Z", "bilans": {}}
    notes = [{"id": str(n), "eleve_id": ELEVE_A_ID, "matiere_id": M, "valeur": v, "coefficient": 1,
              "date_evaluation": f"2027-01-0{n + 1}"} for n, v in enumerate(valeurs)]
    fake = _installer(client_eleve_a, {"note": notes}, rpc_overrides={
        "mes_exercices_classe": [mien], "ouvrir_exercice_classe": ouvert, "noter_exercice_classe": None})
    assert client_eleve_a.get("/mes-exercices").json() == [mien]
    corps = client_eleve_a.get(f"/mes-exercices/{X}").json()
    assert corps["conseil"] == conseil and (corps["raison"] is None) == (not valeurs)
    # Le doute d'Eureka ne concerne que le professeur.
    assert "confirmee" not in json.dumps(corps)
    assert client_eleve_a.put(f"/mes-exercices/{X}/bilan", json={"niveau": "bases", "bilan": "reussi"}).status_code == 204
    assert fake.rpc_calls[-1][1] == {"p_exercice_id": X, "p_niveau": "bases", "p_bilan": "reussi"}
    assert client_eleve_a.put(f"/mes-exercices/{X}/bilan", json={"niveau": "expert", "bilan": "reussi"}).status_code == 422
