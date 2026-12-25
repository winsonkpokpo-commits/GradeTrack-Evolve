"""Tests du router Trimestre — lecture seule, limité à sa classe (Phase 3.2).

Rappel du choix validé : ``trimestre`` est rattaché à une classe (pas
un référentiel global) → GET /trimestres renvoie uniquement les
trimestres de la classe de l'élève connecté.
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from app.dependencies.auth import get_data_client
from app.routers.trimestre import _annee_en_cours
from tests.conftest import (
    CLASSE_A,
    ELEVE_A_ID,
    ELEVES,
    TRIMESTRES,
    TRIMESTRE_A1_ID,
    TRIMESTRE_A2_ID,
    TRIMESTRE_B1_ID,
    FakeSupabaseClient,
)


ELEVE_C_ID = "77777777-7777-7777-7777-00000000000c"
ANCIENNE_ID = "88888888-8888-8888-8888-0000000000f1"
ANCIENNE_VIDE_ID = "88888888-8888-8888-8888-0000000000f2"


class _BaseSansEcole(FakeSupabaseClient):
    """Double de la fonction SQL ``choisir_calendrier``."""

    appels: list[dict[str, object]]

    def rpc(self, function_name: str, payload: dict[str, object]) -> object:
        assert function_name == "choisir_calendrier"
        self.appels.append(payload)
        eleve = self.select_one("eleve", filters={"id": ELEVE_C_ID})
        assert eleve is not None
        choix = payload["p_calendrier"] or eleve.get("calendrier") or "trimestre"
        self.update_rows("eleve", {"calendrier": choix}, filters={"id": ELEVE_C_ID})
        noms = {
            "trimestre": ["1er trimestre", "2e trimestre", "3e trimestre"],
            "semestre": ["1er semestre", "2e semestre"],
        }[str(choix)]
        lignes = self.select_many("trimestre", filters={"eleve_id": ELEVE_C_ID})
        for rang, nom in enumerate(noms, start=1):
            if not any(ligne["nom"] == nom and ligne["annee"] == _annee_en_cours() for ligne in lignes):
                self.insert_one("trimestre", _office(nom, str(choix), rang, _annee_en_cours()))
        return choix


def _office(nom: str, calendrier: str, rang: int, annee: str) -> dict[str, object]:
    return {
        "classe_id": None, "eleve_id": ELEVE_C_ID, "nom": nom, "date_debut": f"{annee[:4]}-10-0{rang}",
        "date_fin": None, "calendrier": calendrier, "annee": annee, "rang": rang,
    }


@pytest.fixture()
def base_sans_ecole(client_eleve_c: TestClient) -> _BaseSansEcole:
    base = _BaseSansEcole({"eleve": [dict(ligne) for ligne in ELEVES], "trimestre": [], "note": []})
    base.appels = []
    client_eleve_c.app.dependency_overrides[get_data_client] = lambda: base
    return base


def test_trimestres_d_office_prepares_une_seule_fois(
    client_eleve_c: TestClient, base_sans_ecole: _BaseSansEcole
) -> None:
    for _ in range(2):
        corps = client_eleve_c.get("/trimestres").json()
        assert [(p["nom"], p["calendrier"], p["rang"]) for p in corps] == [
            ("1er trimestre", "trimestre", 1),
            ("2e trimestre", "trimestre", 2),
            ("3e trimestre", "trimestre", 3),
        ]
    assert base_sans_ecole.appels == [{"p_calendrier": None}]


def test_choisir_les_semestres_puis_revenir(
    client_eleve_c: TestClient, base_sans_ecole: _BaseSansEcole
) -> None:
    client_eleve_c.get("/trimestres")
    client_eleve_c.post("/trimestres", json={"nom": "Révisions"})

    response = client_eleve_c.put("/trimestres/calendrier", json={"calendrier": "semestre"})

    assert response.status_code == 200
    assert {p["nom"] for p in response.json()} == {"1er semestre", "2e semestre", "Révisions"}
    assert response.json() == client_eleve_c.get("/trimestres").json()
    retour = client_eleve_c.put("/trimestres/calendrier", json={"calendrier": "trimestre"}).json()
    assert len(retour) == 4


def test_calendrier_inconnu_refuse(
    client_eleve_c: TestClient, base_sans_ecole: _BaseSansEcole
) -> None:
    response = client_eleve_c.put("/trimestres/calendrier", json={"calendrier": "mois"})
    assert response.status_code == 422
    assert base_sans_ecole.appels == []


def test_ecole_active_refus_explique(
    client_eleve_c: TestClient, base_sans_ecole: _BaseSansEcole, monkeypatch: pytest.MonkeyPatch
) -> None:
    def refuser(*_: object) -> object:
        raise UpstreamError(
            "refus", details={"upstream_code": "PT409", "upstream_details": "ecole_active"}
        )

    monkeypatch.setattr(base_sans_ecole, "rpc", refuser)
    response = client_eleve_c.put("/trimestres/calendrier", json={"calendrier": "semestre"})
    assert response.status_code == 409
    assert "établissement" in response.text


def test_ancienne_periode_visible_seulement_si_une_note_l_utilise(
    client_eleve_c: TestClient, base_sans_ecole: _BaseSansEcole
) -> None:
    for ident, rang in ((ANCIENNE_ID, 1), (ANCIENNE_VIDE_ID, 2)):
        ligne = _office(f"{rang}e période", "trimestre", rang, "2020-2021")
        base_sans_ecole.insert_one("trimestre", ligne | {"id": ident})
    base_sans_ecole.insert_one("note", {"eleve_id": ELEVE_C_ID, "trimestre_id": ANCIENNE_ID})

    corps = client_eleve_c.get("/trimestres").json()

    anciennes = [p for p in corps if p["calendrier"] is None]
    assert [(p["id"], p["nom"]) for p in anciennes] == [(ANCIENNE_ID, "1e période 2020-2021")]
    assert len(corps) == 4


def _client_db_isole(client: TestClient) -> FakeSupabaseClient:
    database = FakeSupabaseClient(
        {
            "eleve": [dict(ligne) for ligne in ELEVES],
            "trimestre": [dict(ligne) for ligne in TRIMESTRES],
        }
    )
    client.app.dependency_overrides[get_data_client] = lambda: database
    return database


def test_liste_des_trimestres_de_sa_classe(client_eleve_a: TestClient) -> None:
    response = client_eleve_a.get("/trimestres")

    assert response.status_code == 200
    corps = response.json()
    ids = [t["id"] for t in corps]
    assert set(ids) == {TRIMESTRE_A1_ID, TRIMESTRE_A2_ID}
    # Le trimestre d'une autre classe n'apparaît JAMAIS :
    assert TRIMESTRE_B1_ID not in ids


def test_structure_des_champs(client_eleve_a: TestClient) -> None:
    response = client_eleve_a.get("/trimestres")

    trimestre = response.json()[0]
    assert set(trimestre.keys()) == {
        "id", "classe_id", "nom", "date_debut", "date_fin", "calendrier", "rang"
    }
    assert trimestre["classe_id"] == CLASSE_A


def test_tri_chronologique(client_eleve_a: TestClient) -> None:
    response = client_eleve_a.get("/trimestres")

    dates = [t["date_debut"] for t in response.json()]
    assert dates == sorted(dates)


def test_eleve_b_ne_voit_que_sa_classe(client_eleve_b: TestClient) -> None:
    response = client_eleve_b.get("/trimestres")

    assert response.status_code == 200
    ids = [t["id"] for t in response.json()]
    assert ids == [TRIMESTRE_B1_ID]


def test_trimestres_sans_jeton_401(app_anonyme: TestClient) -> None:
    response = app_anonyme.get("/trimestres")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"


def test_suppression_non_exposee(client_eleve_a: TestClient) -> None:
    """Les routes de modification et de suppression restent hors de l'API élève."""
    assert client_eleve_a.delete(f"/trimestres/{TRIMESTRE_A1_ID}").status_code == 404


def test_creation_de_periode_personnelle_appartient_a_l_eleve_connecte(
    client_eleve_a: TestClient,
) -> None:
    database = _client_db_isole(client_eleve_a)
    response = client_eleve_a.post(
        "/trimestres",
        json={
            "nom": "  Semestre personnel  ",
            "date_debut": "2026-01-01",
            "date_fin": "2026-06-30",
        },
    )

    assert response.status_code == 201
    assert response.json()["nom"] == "Semestre personnel"
    assert response.json()["classe_id"] is None
    ligne = database.select_one(
        "trimestre",
        filters={"id": response.json()["id"]},
    )
    assert ligne is not None
    assert ligne["eleve_id"] == ELEVE_A_ID
    assert response.json()["id"] in {
        periode["id"] for periode in client_eleve_a.get("/trimestres").json()
    }


def test_creation_rejette_doublon_personnel_sans_casse(
    client_eleve_a: TestClient,
) -> None:
    _client_db_isole(client_eleve_a)
    assert client_eleve_a.post("/trimestres", json={"nom": "Session"}).status_code == 201

    response = client_eleve_a.post("/trimestres", json={"nom": " session "})

    assert response.status_code == 409


def test_creation_rejette_dates_incoherentes(client_eleve_a: TestClient) -> None:
    _client_db_isole(client_eleve_a)
    response = client_eleve_a.post(
        "/trimestres",
        json={
            "nom": "Session",
            "date_debut": "2026-06-30",
            "date_fin": "2026-01-01",
        },
    )

    assert response.status_code == 422


def test_un_eleve_sans_classe_peut_creer_une_periode_personnelle(
    client_eleve_c: TestClient, base_sans_ecole: _BaseSansEcole
) -> None:
    response = client_eleve_c.post("/trimestres", json={"nom": "Année autonome"})

    assert response.status_code == 201
    assert response.json() in client_eleve_c.get("/trimestres").json()
