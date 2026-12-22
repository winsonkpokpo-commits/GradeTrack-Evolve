"""Carnet N3 : fiches, révisions espacées et quiz corrigé par l'API."""
from __future__ import annotations

from datetime import date, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from app.dependencies.auth import get_data_client
from tests.conftest import ELEVE_A_ID, ELEVE_B_ID, ELEVES, FakeSupabaseClient

CARNET_A = "c2900000-0000-4000-8000-00000000000a"
CARNET_B = "c2900000-0000-4000-8000-00000000000b"
FICHE_A = "f2900000-0000-4000-8000-00000000000a"
FICHE_B = "f2900000-0000-4000-8000-00000000000b"
Q_QCM = "a2900000-0000-4000-8000-000000000001"
Q_VF = "a2900000-0000-4000-8000-000000000002"
Q_COURTE = "a2900000-0000-4000-8000-000000000003"
AUJOURD_HUI = date(2026, 12, 22)


class FakeEtudeClient(FakeSupabaseClient):
    """Double de la base avec les fonctions de 0029."""

    def __init__(self, tables: dict[str, list[dict[str, Any]]]) -> None:
        super().__init__(tables)
        self.appels_rpc: list[tuple[str, dict[str, Any]]] = []

    def insert_one(self, table: str, payload: dict[str, Any]) -> dict[str, Any]:
        # Valeurs par défaut posées par la base (0029).
        if table == "fiche":
            payload = {"boite": 1, "prochaine_revision": str(AUJOURD_HUI),
                       "nb_revisions": 0, "nb_reussites": 0} | payload
        return super().insert_one(table, payload)

    def rpc(self, function_name: str, payload: dict[str, Any]) -> Any:
        self.appels_rpc.append((function_name, payload))
        if function_name == "reviser_fiche":
            fiche = self.select_one("fiche", filters={"id": payload["p_fiche_id"], "eleve_id": ELEVE_A_ID})
            if fiche is None:
                raise UpstreamError("404", details={"upstream_code": "PT404"})
            boite = min(fiche["boite"] + 1, 5) if payload["p_resultat"] == "su" else 1
            return [{"boite": boite, "prochaine_revision": str(AUJOURD_HUI + timedelta(days=1))}]
        if function_name == "fiches_a_reviser":
            fiches = [
                f | {"carnet_titre": "SVT"}
                for f in self._tables["fiche"]
                if f["eleve_id"] == ELEVE_A_ID and date.fromisoformat(f["prochaine_revision"]) <= AUJOURD_HUI
                and (payload["p_carnet_id"] is None or f["carnet_id"] == payload["p_carnet_id"])
            ]
            return fiches[: payload["p_limite"]]
        if function_name == "nombre_fiches_a_reviser":
            return len(self.rpc("fiches_a_reviser", {"p_carnet_id": None, "p_limite": 200}))
        raise AssertionError(f"RPC inattendue : {function_name}")


def _fiche(id_: str, carnet: str, eleve: str, prochaine: date) -> dict[str, Any]:
    return {
        "id": id_, "carnet_id": carnet, "eleve_id": eleve, "recto": "Rôle de la mitochondrie ?",
        "verso": "Produire l'énergie.", "passage_id": None, "boite": 1,
        "prochaine_revision": str(prochaine), "nb_revisions": 0, "nb_reussites": 0,
        "created_at": "2026-12-01T00:00:00Z",
    }


def _question(id_: str, type_: str, enonce: str, choix: list[str], reponses: list[str]) -> dict[str, Any]:
    return {
        "id": id_, "carnet_id": CARNET_A, "eleve_id": ELEVE_A_ID, "type": type_, "enonce": enonce,
        "choix": choix, "reponses_acceptees": reponses, "explication": "Voir le cours.",
        "passage_id": None, "created_at": f"2026-12-0{id_[-1]}T00:00:00Z",
    }


@pytest.fixture()
def base() -> FakeEtudeClient:
    return FakeEtudeClient(
        {
            "eleve": [dict(ligne) for ligne in ELEVES],
            "carnet": [
                {"id": CARNET_A, "eleve_id": ELEVE_A_ID, "titre": "SVT"},
                {"id": CARNET_B, "eleve_id": ELEVE_B_ID, "titre": "Carnet de B"},
            ],
            "fiche": [
                _fiche(FICHE_A, CARNET_A, ELEVE_A_ID, AUJOURD_HUI),
                _fiche("f2900000-0000-4000-8000-00000000000c", CARNET_A, ELEVE_A_ID,
                       AUJOURD_HUI + timedelta(days=3)),
                _fiche(FICHE_B, CARNET_B, ELEVE_B_ID, AUJOURD_HUI),
            ],
            "question_quiz": [
                _question(Q_QCM, "qcm", "Organite de l'énergie ?", ["Noyau", "Mitochondrie"], ["Mitochondrie"]),
                _question(Q_VF, "vrai_faux", "Le noyau contient l'ADN.", [], ["vrai"]),
                _question(Q_COURTE, "reponse_courte", "Unité du vivant ?", [], ["cellule", "la cellule"]),
            ],
            "tentative_quiz": [],
        }
    )


def _brancher(client: TestClient, base: FakeEtudeClient) -> TestClient:
    client.app.dependency_overrides[get_data_client] = lambda: base
    return client


# -------------------------------------------------------------------- Fiches


def test_creer_lister_modifier_supprimer_une_fiche(client_eleve_a: TestClient, base: FakeEtudeClient) -> None:
    client = _brancher(client_eleve_a, base)

    creee = client.post(f"/carnets/{CARNET_A}/fiches",
                        json={"recto": "  Noyau ?  ", "verso": "Contient l'ADN."})
    assert creee.status_code == 201, creee.text
    fiche_id = creee.json()["id"]
    assert creee.json()["recto"] == "Noyau ?"
    assert base.select_one("fiche", filters={"id": fiche_id})["eleve_id"] == ELEVE_A_ID

    assert len(client.get(f"/carnets/{CARNET_A}/fiches").json()) == 3
    modifiee = client.patch(f"/carnets/{CARNET_A}/fiches/{fiche_id}", json={"verso": "L'ADN."})
    assert modifiee.json()["verso"] == "L'ADN."
    assert client.delete(f"/carnets/{CARNET_A}/fiches/{fiche_id}").status_code == 204
    assert client.delete(f"/carnets/{CARNET_A}/fiches/{fiche_id}").status_code == 404


def test_la_progression_ne_se_fixe_pas_a_la_creation(client_eleve_a: TestClient, base: FakeEtudeClient) -> None:
    client = _brancher(client_eleve_a, base)

    reponse = client.post(f"/carnets/{CARNET_A}/fiches",
                          json={"recto": "Q", "verso": "R", "boite": 5})

    assert reponse.status_code == 422
    assert client.post(f"/carnets/{CARNET_A}/fiches", json={"recto": " ", "verso": "R"}).status_code == 422


def test_passage_d_un_autre_eleve_refuse(client_eleve_a: TestClient, base: FakeEtudeClient,
                                         monkeypatch: pytest.MonkeyPatch) -> None:
    def refuser(*_: Any, **__: Any) -> None:
        raise UpstreamError("409", details={"upstream_code": "23503"})
    monkeypatch.setattr(base, "insert_one", refuser)

    reponse = _brancher(client_eleve_a, base).post(
        f"/carnets/{CARNET_A}/fiches",
        json={"recto": "Q", "verso": "R", "passage_id": "b2900000-0000-4000-8000-000000000001"},
    )

    assert reponse.status_code == 422
    assert "passage" in reponse.json()["detail"]


def test_le_carnet_d_un_autre_eleve_est_introuvable(client_eleve_a: TestClient, base: FakeEtudeClient) -> None:
    client = _brancher(client_eleve_a, base)

    assert client.get(f"/carnets/{CARNET_B}/fiches").status_code == 404
    assert client.post(f"/carnets/{CARNET_B}/fiches", json={"recto": "Q", "verso": "R"}).status_code == 404
    assert client.patch(f"/carnets/{CARNET_B}/fiches/{FICHE_B}", json={"recto": "pirate"}).status_code == 404
    assert client.delete(f"/carnets/{CARNET_B}/fiches/{FICHE_B}").status_code == 404
    assert client.get(f"/carnets/{CARNET_B}/questions").status_code == 404
    assert client.get(f"/carnets/{CARNET_B}/quiz").status_code == 404
    assert client.post(f"/carnets/{CARNET_B}/quiz/corriger",
                       json={"reponses": [{"question_id": Q_QCM, "reponse": "x"}]}).status_code == 404
    assert base.select_one("fiche", filters={"id": FICHE_B})["recto"] != "pirate"


# ----------------------------------------------------------------- Révisions


def test_file_du_jour_et_revision(client_eleve_a: TestClient, base: FakeEtudeClient) -> None:
    client = _brancher(client_eleve_a, base)

    file = client.get("/revisions").json()
    assert file["nombre"] == 1
    assert [f["id"] for f in file["fiches"]] == [FICHE_A]
    assert file["fiches"][0]["carnet_titre"] == "SVT"

    revue = client.post(f"/fiches/{FICHE_A}/revision", json={"resultat": "su"})
    assert revue.status_code == 200
    assert revue.json()["boite"] == 2
    assert base.appels_rpc[-1] == ("reviser_fiche", {"p_fiche_id": FICHE_A, "p_resultat": "su"})
    assert client.post(f"/fiches/{FICHE_A}/revision", json={"resultat": "peut-etre"}).status_code == 422


def test_reviser_la_fiche_d_un_autre_eleve_est_refuse(client_eleve_a: TestClient, base: FakeEtudeClient) -> None:
    reponse = _brancher(client_eleve_a, base).post(f"/fiches/{FICHE_B}/revision", json={"resultat": "su"})

    assert reponse.status_code == 404


def test_file_du_jour_d_un_carnet(client_eleve_a: TestClient, base: FakeEtudeClient) -> None:
    reponse = _brancher(client_eleve_a, base).get("/revisions", params={"carnet_id": CARNET_A})

    assert reponse.json()["nombre"] == 1
    assert base.appels_rpc[0][1]["p_carnet_id"] == CARNET_A


# ---------------------------------------------------------------------- Quiz


@pytest.mark.parametrize(
    ("corps", "attendu"),
    [
        ({"type": "qcm", "enonce": "Q", "choix": ["A"], "reponses_acceptees": ["A"]}, 422),
        ({"type": "qcm", "enonce": "Q", "choix": ["A", "B"], "reponses_acceptees": ["C"]}, 422),
        ({"type": "qcm", "enonce": "Q", "choix": ["A", "a"], "reponses_acceptees": ["A"]}, 422),
        ({"type": "vrai_faux", "enonce": "Q", "reponses_acceptees": ["peut-être"]}, 422),
        ({"type": "reponse_courte", "enonce": "Q", "choix": ["A"], "reponses_acceptees": ["A"]}, 422),
        ({"type": "qcm", "enonce": "Q", "choix": ["A", "B"], "reponses_acceptees": ["B"]}, 201),
        ({"type": "vrai_faux", "enonce": "Q", "reponses_acceptees": ["Faux"]}, 201),
        ({"type": "reponse_courte", "enonce": "Q", "reponses_acceptees": ["Ohm", "loi d'Ohm"]}, 201),
    ],
)
def test_forme_des_questions(client_eleve_a: TestClient, base: FakeEtudeClient,
                             corps: dict[str, Any], attendu: int) -> None:
    reponse = _brancher(client_eleve_a, base).post(f"/carnets/{CARNET_A}/questions", json=corps)

    assert reponse.status_code == attendu, reponse.text
    if corps["type"] == "vrai_faux" and attendu == 201:
        assert reponse.json()["reponses_acceptees"] == ["faux"]


def test_le_quiz_ne_montre_pas_les_reponses(client_eleve_a: TestClient, base: FakeEtudeClient) -> None:
    questions = _brancher(client_eleve_a, base).get(f"/carnets/{CARNET_A}/quiz").json()

    assert [q["id"] for q in questions] == [Q_QCM, Q_VF, Q_COURTE]
    assert all("reponses_acceptees" not in q and "explication" not in q for q in questions)
    assert questions[0]["choix"] == ["Noyau", "Mitochondrie"]


def test_un_long_quiz_est_tire_au_hasard_a_dix_questions(
    client_eleve_a: TestClient, base: FakeEtudeClient
) -> None:
    for numero in range(12):
        base._tables["question_quiz"].append(
            {"id": f"a5000000-0000-4000-8000-{numero:012d}", "carnet_id": CARNET_A, "eleve_id": ELEVE_A_ID,
             "type": "vrai_faux", "enonce": f"Affirmation {numero}", "choix": [],
             "reponses_acceptees": ["vrai"], "explication": None, "passage_id": None}
        )
    client = _brancher(client_eleve_a, base)

    questions = client.get(f"/carnets/{CARNET_A}/quiz").json()

    ids = [q["id"] for q in questions]
    assert len(ids) == 10 == len(set(ids))
    tous = {q["id"] for q in client.get(f"/carnets/{CARNET_A}/questions").json()}
    assert set(ids) <= tous


def test_corriger_une_copie_et_garder_le_score(client_eleve_a: TestClient, base: FakeEtudeClient) -> None:
    client = _brancher(client_eleve_a, base)

    resultat = client.post(
        f"/carnets/{CARNET_A}/quiz/corriger",
        json={"reponses": [
            {"question_id": Q_QCM, "reponse": "mitochondrie"},
            {"question_id": Q_VF, "reponse": "faux"},
            # Réponse courte : majuscules, accents et ponctuation ignorés.
            {"question_id": Q_COURTE, "reponse": "  La Cellule ! "},
        ]},
    )

    assert resultat.status_code == 200, resultat.text
    corps = resultat.json()
    assert (corps["nb_questions"], corps["nb_correctes"]) == (3, 2)
    vf = next(c for c in corps["corrections"] if c["question_id"] == Q_VF)
    assert vf["correcte"] is False and vf["reponse_attendue"] == "vrai"
    assert vf["explication"] == "Voir le cours."
    [tentative] = base.select_many("tentative_quiz")
    assert (tentative["eleve_id"], tentative["nb_correctes"]) == (ELEVE_A_ID, 2)
    assert client.get(f"/carnets/{CARNET_A}/tentatives").json()[0]["nb_correctes"] == 2


def test_une_reponse_vide_est_fausse(client_eleve_a: TestClient, base: FakeEtudeClient) -> None:
    corps = _brancher(client_eleve_a, base).post(
        f"/carnets/{CARNET_A}/quiz/corriger",
        json={"reponses": [{"question_id": Q_COURTE, "reponse": "   "}]},
    ).json()

    assert corps["nb_correctes"] == 0


def test_une_question_etrangere_au_quiz_est_refusee(client_eleve_a: TestClient, base: FakeEtudeClient) -> None:
    reponse = _brancher(client_eleve_a, base).post(
        f"/carnets/{CARNET_A}/quiz/corriger",
        json={"reponses": [{"question_id": "a2900000-0000-4000-8000-000000000099", "reponse": "x"}]},
    )

    assert reponse.status_code == 422
    assert base.select_many("tentative_quiz") == []


def test_supprimer_une_question(client_eleve_a: TestClient, base: FakeEtudeClient) -> None:
    client = _brancher(client_eleve_a, base)

    assert client.delete(f"/carnets/{CARNET_A}/questions/{Q_VF}").status_code == 204
    assert client.delete(f"/carnets/{CARNET_A}/questions/{Q_VF}").status_code == 404


# ------------------------------------------------------------------ Accès


def test_etude_reservee_aux_eleves(client_admin: TestClient, base: FakeEtudeClient) -> None:
    client = _brancher(client_admin, base)

    assert client.get("/revisions").status_code == 403
    assert client.post(f"/fiches/{FICHE_A}/revision", json={"resultat": "su"}).status_code == 403


def test_etude_sans_jeton_interdite(app_anonyme: TestClient) -> None:
    assert app_anonyme.get("/revisions").status_code == 401
    assert app_anonyme.get(f"/carnets/{CARNET_A}/fiches").status_code == 401
