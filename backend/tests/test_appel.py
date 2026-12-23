"""Appel et absences (0046)."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from tests.conftest import CLASSE_A
from tests.test_phase7_professeur import _installer

A = "55555555-0000-4000-8000-000000000046"
M = "44444444-0000-4000-8000-000000000046"
I = "66666666-0000-4000-8000-000000000046"
URL = f"/classes/{CLASSE_A}/appel"
JOUR = {
    "ouvert": True,
    "matieres": [{"matiere_id": M, "nom": "Maths"}],
    "eleves": [{"inscription_id": I, "nom": "TEST", "prenom": "Ama"}],
    "seances": [{"matiere_id": M, "matiere": "Maths", "heure_debut": "08:00", "heure_fin": "10:00", "appel_id": None,
                 "auteur": None, "modifiable": True, "absences": []}],
}
ABSENCE = {"appel_id": A, "inscription_id": I, "nom": "TEST", "prenom": "Ama", "classe_id": CLASSE_A, "classe": "6e A",
           "jour": "2027-01-11", "heure_debut": "08:00", "heure_fin": "10:00", "matiere": "Maths", "statut": "absent",
           "justifie": False, "motif": None}
SAISIE = {"matiere_id": M, "jour": "2027-01-11", "heure_debut": "08:00", "heure_fin": "10:00",
          "absences": [{"inscription_id": I, "statut": "absent"}]}


def test_lire_puis_faire_l_appel(client_admin: TestClient) -> None:
    fake = _installer(client_admin, rpc_overrides={"lire_appel": JOUR, "enregistrer_appel": A})
    assert client_admin.get(URL, params={"jour": "2027-01-11"}).json()["seances"][0]["modifiable"] is True
    assert client_admin.put(URL, json=SAISIE).json() == {"id": A}
    envoi = fake.rpc_calls[1][1]
    assert envoi["p_lignes"] == SAISIE["absences"] and envoi["p_debut"] == "08:00:00"
    assert client_admin.put(URL, json=SAISIE | {"absences": []}).status_code == 200
    faux = SAISIE | {"absences": [{"inscription_id": I, "statut": "present"}]}
    assert client_admin.put(URL, json=faux).status_code == 422


@pytest.mark.parametrize(
    ("code", "detail", "statut"),
    [("PT403", "appel_non_autorise", 403), ("PT409", "periode_close", 409), ("PT422", "date_invalide", 422)],
)
def test_refus_expliques(client_admin: TestClient, code: str, detail: str, statut: int) -> None:
    refus = UpstreamError("refus", details={"upstream_code": code, "upstream_details": detail})
    _installer(client_admin, rpc_overrides={"enregistrer_appel": refus})
    reponse = client_admin.put(URL, json=SAISIE)
    assert reponse.status_code == statut and detail not in reponse.text


def test_listes_et_justification(client_admin: TestClient) -> None:
    fake = _installer(
        client_admin,
        rpc_overrides={"lister_absences": [ABSENCE], "justifier_absences": None, "supprimer_appel": None},
    )
    dates = {"du": "2027-01-01", "au": "2027-01-31"}
    assert client_admin.get(f"/classes/{CLASSE_A}/absences", params=dates).json() == [ABSENCE]
    assert client_admin.get(f"/etablissements/{A}/absences", params=dates).status_code == 200
    assert [(p["p_classe_id"], p["p_etablissement_id"]) for _, p in fake.rpc_calls] == [(CLASSE_A, None), (None, A)]
    corps = {"absences": [{"appel_id": A, "inscription_id": I}], "justifie": True, "motif": " Malade "}
    assert client_admin.put("/absences/justification", json=corps).status_code == 204
    assert fake.rpc_calls[2][1]["p_motif"] == "Malade"
    assert client_admin.put("/absences/justification", json=corps | {"absences": []}).status_code == 422
    assert client_admin.delete(f"/appels/{A}").status_code == 204


def test_mes_absences(client_admin: TestClient) -> None:
    fake = _installer(client_admin, rpc_overrides={"mes_absences": [ABSENCE]})
    corps = client_admin.get("/mes-absences").json()
    assert corps[0]["matiere"] == "Maths" and "inscription_id" not in corps[0]
    client_admin.get("/mes-absences", params={"eleve_id": I})
    assert [appel[1]["p_eleve_id"] for appel in fake.rpc_calls] == [None, I]
