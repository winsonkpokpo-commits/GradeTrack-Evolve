"""Conseils personnels : présents à tout niveau, différents selon les résultats."""
from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.dependencies.auth import get_data_client
from app.services.maitrise import construire_maitrise, date_benin
from app.services.recommandation import construire_recommandations, prochaine_cible
from tests.conftest import (
    ELEVE_A_ID,
    ELEVE_B_ID,
    ELEVES,
    MATIERE_FRA_ID,
    MATIERE_MATHS_ID,
    MATIERES,
    FakeSupabaseClient,
)

NOMS = {"m": "Maths", "f": "Français", "s": "SVT", "e": "EPS", "c": "Conduite"}


def _conseils(notes: list[tuple[str, float, float]], **autres: Any) -> list[dict[str, Any]]:
    lignes = [
        {"matiere_id": m, "valeur": v, "coefficient": c, "date_evaluation": f"2026-11-{jour:02d}"}
        for jour, (m, v, c) in enumerate(notes, start=1)
    ]
    donnees = {"objectifs": [], "carnets": [], "fiches": [], "tentatives": []} | autres
    maitrise = construire_maitrise(
        matieres=[{"id": i, "nom": n} for i, n in NOMS.items()],
        notes=lignes, aujourd_hui=date_benin(), **donnees,
    )
    return construire_recommandations(maitrise, lignes)


@pytest.mark.parametrize("niveau", [0, 5, 9, 11, 13, 15, 17, 18, 20])
def test_chaque_niveau_recoit_un_bilan_des_matieres_et_une_action(niveau: float) -> None:
    conseils = _conseils([("m", niveau, 3), ("f", niveau, 2), ("s", niveau, 1)])
    assert conseils[0]["id"] == "general"
    assert len(conseils) >= 3
    assert len({c["id"] for c in conseils}) == len(conseils)
    assert all(c["contenu"] and c["action"]["lien"].startswith("/dashboard/") for c in conseils)


def test_les_conseils_changent_avec_le_niveau() -> None:
    textes = {
        tuple(c["contenu"] for c in _conseils([("m", v, 1), ("f", v, 1)]))
        for v in (5, 9, 11, 13, 15, 17)
    }
    assert len(textes) == 6


def test_levier_puis_matiere_faible_puis_point_fort() -> None:
    conseils = _conseils([("m", 11, 6), ("f", 9, 1), ("s", 16, 1)])
    assert [c["titre"] for c in conseils] == [
        "Votre prochaine étape", "Misez sur Maths", "Progressez en Français", "SVT, votre point fort",
    ]
    # 2 points sur 6 coefficients parmi 8.
    assert "ajoutent 1,5 à votre moyenne générale" in conseils[1]["contenu"]
    # (12 × 12 − 66) / 6 = 13.
    assert "Visez 13 au prochain devoir pour passer à 12 de moyenne." in conseils[1]["contenu"]


def test_une_chute_passe_en_premier() -> None:
    conseils = _conseils([("s", 15, 1), ("s", 15, 1), ("m", 8, 5), ("s", 7, 1), ("f", 14, 1)])
    assert conseils[1]["type"] == "alerte"
    assert conseils[1]["titre"] == "Réagissez vite en SVT"
    assert "Reprenez ce devoir" in conseils[1]["contenu"]


def test_une_progression_est_reconnue() -> None:
    conseil = _conseils([("m", 8, 1), ("m", 9, 1), ("m", 14, 1)])[0]
    assert "Votre dernière note, 14, montre que vous progressez." in conseil["contenu"]


@pytest.mark.parametrize(
    ("moyenne", "objectif", "cible"),
    [(4.2, None, 6.5), (9.5, None, 10), (12, None, 14), (13, 15, 15), (11, 18, 13), (13, 12, 14), (18.5, None, None)],
)
def test_prochaine_cible(moyenne: float, objectif: float | None, cible: float | None) -> None:
    assert prochaine_cible(moyenne, objectif) == cible


def test_une_note_irrealiste_n_est_pas_demandee() -> None:
    contenu = _conseils([("m", 8, 1)] * 9)[0]["contenu"]
    assert "Visez 10 de moyenne, sur plusieurs devoirs." in contenu


def test_l_action_suit_le_travail_deja_prepare() -> None:
    carnets = [{"id": "c1", "titre": "Thalès", "matiere_id": "m"}]
    quiz = [{"carnet_id": "c1", "nb_questions": 5, "nb_correctes": 2, "created_at": "2026-11-02"}]
    fiche = {"carnet_id": "c1", "boite": 1, "prochaine_revision": "2026-01-01"}
    ouvrir = _conseils([("m", 11, 1)], carnets=carnets, tentatives=quiz)[0]
    assert ouvrir["action"]["lien"] == "/dashboard/carnets/c1"
    assert "votre dernier quiz : 2 sur 5" in ouvrir["contenu"]
    reviser = _conseils([("m", 11, 1)], carnets=carnets, fiches=[fiche, fiche])[0]
    assert reviser["action"] == {"texte": "Réviser 2 fiches", "lien": "/dashboard/revisions"}


def _base(client: TestClient, notes: list[dict[str, Any]]) -> FakeSupabaseClient:
    base = FakeSupabaseClient(
        {
            "eleve": [dict(ligne) for ligne in ELEVES],
            "matiere": [dict(ligne) for ligne in MATIERES],
            "note": notes,
            "recommandation_ia": [],
        }
    )
    client.app.dependency_overrides[get_data_client] = lambda: base
    return base


def test_sans_note_un_premier_pas_est_propose(client_eleve_a: TestClient) -> None:
    _base(client_eleve_a, [])
    reponse = client_eleve_a.get("/recommandations")
    assert reponse.status_code == 200
    assert [c["id"] for c in reponse.json()] == ["depart"]


def test_seules_mes_notes_comptent_et_rien_n_est_enregistre(client_eleve_a: TestClient) -> None:
    def note(eleve: str, matiere: str, valeur: float) -> dict[str, Any]:
        return {"eleve_id": eleve, "matiere_id": matiere, "valeur": valeur, "coefficient": 1,
                "date_evaluation": "2026-11-02"}

    base = _base(client_eleve_a, [
        note(ELEVE_A_ID, MATIERE_MATHS_ID, 16),
        note(ELEVE_A_ID, MATIERE_FRA_ID, 14),
        note(ELEVE_B_ID, MATIERE_MATHS_ID, 1),
    ])
    conseils = client_eleve_a.get("/recommandations").json()
    assert conseils[0]["moyenne"] == 15
    assert len(conseils) == 3
    assert base._tables["recommandation_ia"] == []


def test_sans_authentification_refusee(app_anonyme: TestClient) -> None:
    assert app_anonyme.get("/recommandations").status_code == 401


def test_ni_sport_ni_conduite_dans_les_conseils_de_revision() -> None:
    conseils = _conseils([("e", 5, 1), ("c", 6, 1), ("m", 11, 3), ("f", 12, 2)])
    assert {c["matiere_nom"] for c in conseils} == {None, "Maths", "Français"}
    # La moyenne générale compte toujours toutes les notes.
    assert conseils[0]["moyenne"] == 9.71
    assert [c["matiere_nom"] for c in _conseils([("e", 5, 1), ("m", 11, 1)])] == [None, "Maths"]
    assert [c["id"] for c in _conseils([("e", 5, 1)])] == ["depart"]
