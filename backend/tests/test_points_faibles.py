"""Points faibles (AI-3) : questions ratées en fiches, fiches souvent ratées."""
from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from tests.conftest import ELEVE_A_ID
from tests.test_etude import (
    CARNET_A,
    CARNET_B,
    FICHE_A,
    Q_COURTE,
    Q_QCM,
    Q_VF,
    FakeEtudeClient,
    _brancher,
    base,  # noqa: F401  (fixture)
)

PASSAGE = "92900000-0000-4000-8000-000000000001"
SOURCE = "52900000-0000-4000-8000-000000000001"


def _corriger(client: TestClient, reponses: list[tuple[str, str]]) -> dict[str, Any]:
    reponse = client.post(
        f"/carnets/{CARNET_A}/quiz/corriger",
        json={"reponses": [{"question_id": q, "reponse": r} for q, r in reponses]},
    )
    assert reponse.status_code == 200, reponse.text
    return reponse.json()


def _fiches_a(base: FakeEtudeClient) -> list[dict[str, Any]]:
    return [f for f in base.select_many("fiche") if f["eleve_id"] == ELEVE_A_ID]


def test_les_questions_ratees_deviennent_des_fiches(client_eleve_a: TestClient, base: FakeEtudeClient) -> None:
    base._tables["question_quiz"][1]["passage_id"] = PASSAGE
    base._tables["question_quiz"][1]["origine"] = "ia"
    client = _brancher(client_eleve_a, base)
    avant = len(_fiches_a(base))

    corps = _corriger(client, [(Q_QCM, "Mitochondrie"), (Q_VF, "faux"), (Q_COURTE, "noyau")])

    assert corps["fiches_creees"] == 2
    nouvelles = _fiches_a(base)[avant:]
    assert [f["recto"] for f in nouvelles] == ["Le noyau contient l'ADN.", "Unité du vivant ?"]
    vf = nouvelles[0]
    assert vf["verso"] == "Réponse : Vrai\n\nVoir le cours."
    assert (vf["passage_id"], vf["origine"], vf["carnet_id"]) == (PASSAGE, "ia", CARNET_A)
    assert nouvelles[1]["passage_id"] is None and nouvelles[1]["origine"] == "eleve"


def test_pas_de_doublon_ni_de_fiche_quand_tout_est_juste(client_eleve_a: TestClient, base: FakeEtudeClient) -> None:
    client = _brancher(client_eleve_a, base)
    _corriger(client, [(Q_VF, "faux")])
    avant = len(_fiches_a(base))

    # Même question ratée de nouveau (casse et ponctuation différentes ignorées).
    base._tables["question_quiz"][1]["enonce"] = "le NOYAU contient l'ADN !"
    assert _corriger(client, [(Q_VF, "faux")])["fiches_creees"] == 0
    assert _corriger(client, [(Q_VF, "vrai")])["fiches_creees"] == 0
    assert len(_fiches_a(base)) == avant


def test_limite_de_fiches_atteinte_le_quiz_reste_corrige(client_eleve_a: TestClient, base: FakeEtudeClient,
                                                        monkeypatch: pytest.MonkeyPatch) -> None:
    def plein(table: str, payloads: list[dict[str, Any]]) -> list[dict[str, Any]]:
        raise UpstreamError("413", details={"upstream_code": "PT413", "upstream_details": "fiche_limit_reached"})

    monkeypatch.setattr(base, "insert_many", plein)
    corps = _corriger(_brancher(client_eleve_a, base), [(Q_VF, "faux")])

    assert (corps["nb_correctes"], corps["fiches_creees"]) == (0, 0)
    assert len(base.select_many("tentative_quiz")) == 1


def test_points_faibles_tries_avec_le_passage_a_relire(client_eleve_a: TestClient, base: FakeEtudeClient) -> None:
    fiches = base._tables["fiche"]
    fiches[0] |= {"recto": "Souvent ratée", "nb_revisions": 4, "nb_reussites": 1, "passage_id": PASSAGE}
    fiches[1] |= {"recto": "Ratée une fois", "nb_revisions": 1, "nb_reussites": 0}
    fiches.append(fiches[1] | {"id": "f2900000-0000-4000-8000-0000000000d1", "recto": "Bien sue",
                               "nb_revisions": 4, "nb_reussites": 3})
    fiches.append(fiches[1] | {"id": "f2900000-0000-4000-8000-0000000000d2", "recto": "Moitié",
                               "nb_revisions": 2, "nb_reussites": 1})
    fiches.append(fiches[1] | {"id": "f2900000-0000-4000-8000-0000000000d3", "recto": "Jamais revue"})
    fiches[-1] |= {"nb_revisions": 0, "nb_reussites": 0}
    # La fiche de B, très ratée, ne doit pas apparaître.
    fiches[2] |= {"nb_revisions": 9, "nb_reussites": 0}
    base._tables["carnet_passage"] = [{"id": PASSAGE, "source_id": SOURCE, "eleve_id": ELEVE_A_ID}]
    base._tables["carnet_source"] = [{"id": SOURCE, "titre": "Cours cellule", "eleve_id": ELEVE_A_ID}]

    reponse = _brancher(client_eleve_a, base).get(f"/carnets/{CARNET_A}/points-faibles")

    assert reponse.status_code == 200, reponse.text
    corps = reponse.json()
    assert [(p["recto"], p["nb_echecs"], p["nb_revisions"]) for p in corps] == [
        ("Souvent ratée", 3, 4),
        ("Ratée une fois", 1, 1),
    ]
    assert (corps[0]["fiche_id"], corps[0]["passage_id"], corps[0]["source_titre"]) == (FICHE_A, PASSAGE, "Cours cellule")
    assert corps[1]["passage_id"] is None and corps[1]["source_id"] is None


def test_points_faibles_d_un_autre_carnet_introuvables(client_eleve_a: TestClient, base: FakeEtudeClient) -> None:
    # CARNET_B appartient à l'élève B.
    assert _brancher(client_eleve_a, base).get(f"/carnets/{CARNET_B}/points-faibles").status_code == 404
