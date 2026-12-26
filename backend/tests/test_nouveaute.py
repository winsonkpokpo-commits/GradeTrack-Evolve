"""Fil de nouveautés (0047)."""
from __future__ import annotations

from fastapi.testclient import TestClient

from tests.test_phase7_professeur import _installer

E = "66666666-0000-4000-8000-000000000047"
BASE = {"eleve_id": E, "prenom": "Ama", "le": "2027-01-11T10:00:00+00:00"}
FIL = {
    "lu_le": None,
    "maintenant": "2027-01-11T12:00:00.123456+00:00",
    "nouveautes": [
        BASE | {"type": "quiz", "matiere": "Maths", "titre": "Fractions"},
        BASE | {"type": "exercice", "matiere": "Maths", "titre": "Additions"},
        BASE | {"type": "rattrapage", "prenom": None, "matiere": "Maths", "titre": "Fractions"},
        BASE | {"type": "annonce", "prenom": None, "titre": "Réunion", "message": "Samedi", "etablissement": "École"},
        BASE | {"type": "travail", "matiere": "Maths", "travail": "Ex. 3", "a_rendre_le": "2027-01-13"},
        BASE | {"type": "bulletin", "periode": "T1", "moyenne": 12.5, "rang": 1, "ex_aequo": False},
        BASE | {"type": "absence", "jour": "2027-01-11", "justifie": False, "absences": 1, "retards": 0,
                "matieres": ["Maths"]},
        BASE | {"type": "note", "matiere": "Maths", "evaluation": "devoir", "titre": "Devoir", "statut": "note",
                "valeur": 8, "bareme": 20, "corrigee": True},
    ],
}


def test_lire_et_marquer_lu(client_admin: TestClient) -> None:
    fake = _installer(
        client_admin, rpc_overrides={"fil_nouveautes": FIL, "marquer_nouveautes_lues": None}
    )
    corps = client_admin.get("/nouveautes").json()
    assert [n["type"] for n in corps["nouveautes"]] == [
        "quiz", "exercice", "rattrapage", "annonce", "travail", "bulletin", "absence", "note"]
    assert corps["nouveautes"][7]["corrigee"] is True and corps["nouveautes"][6]["matieres"] == ["Maths"]
    # L'heure lue revient telle quelle, à la microseconde.
    assert client_admin.put("/nouveautes/lecture", json={"jusqua": corps["maintenant"]}).status_code == 204
    assert fake.rpc_calls[1][1]["p_jusqua"] == FIL["maintenant"]
    assert client_admin.put("/nouveautes/lecture", json={}).status_code == 422


def test_travaux_a_faire(client_admin: TestClient) -> None:
    attendu = {"exercices": 2, "quiz": 1, "rattrapages": 0}
    _installer(client_admin, rpc_overrides={"mes_travaux_a_faire": attendu})
    assert client_admin.get("/nouveautes/a-faire").json() == attendu
