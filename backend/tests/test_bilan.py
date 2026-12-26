"""Bilan d'un élève (0068) : règles et routes."""
from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.services.bilan import construire_bilan
from app.services.nature_matiere import nature
from tests.test_phase7_professeur import CLASSE_A, _installer

E = "66666666-0000-4000-8000-000000000068"
VIDE = {"nom": "TEST", "prenom": "Ama", "classe": "6e A", "etablissement": "École", "jour": "2026-12-26", "notes": [],
        "appels": 0, "absences": 0, "non_justifiees": 0, "evaluations_manquees": 0, "exercices": 0, "quiz": 0,
        "travaux_en_retard": 0}


def _notes(matiere: str, *valeurs: float, classe: list[float] | None = None, absent: int | None = None) -> list[dict[str, Any]]:
    return [{"matiere_id": matiere, "matiere": matiere, "valeur": v, "coefficient": 1, "jour": f"2026-10-{n + 1:02}",
             "absent": n == absent, "classe": classe[n] if classe else None} for n, v in enumerate(valeurs)]


def _bilan(ecole: bool = False, **faits: Any) -> dict[str, Any]:
    return construire_bilan(VIDE | faits, ecole=ecole)


def _genres(points: list[dict[str, Any]]) -> list[str]:
    return [p["genre"] for p in points]


def test_progres_et_baisse() -> None:
    b = _bilan(ecole=True, notes=_notes("Maths", 15, 14, 9, 8) + _notes("Anglais", 8, 12, 13))
    assert b["verdict"] == "partage"
    assert b["va_bien"] == [{"genre": "progres", "matiere": "Anglais", "avant": 8, "apres": 12.5}]
    assert b["attention"] == [{"genre": "baisse", "matiere": "Maths", "avant": 14.5, "apres": 8.5}]
    assert b["maison"] == [{"genre": "reprendre", "matiere": "Maths"}, {"genre": "feliciter", "matiere": "Anglais"}]
    assert b["ecole"][0] == {"genre": "professeur", "matiere": "Maths"}


@pytest.mark.parametrize(
    ("notes", "attendu"),
    [
        (_notes("Maths", 15, 9), []),  # deux notes : trop peu
        (_notes("Maths", 14, 13, 13), []),  # petit écart
        (_notes("Maths", 15, 15, 9, 9, classe=[13, 13, 7, 7]), []),  # toute la classe a baissé
        (_notes("Maths", 15, 15, 9, 9, classe=[12, 12, 12, 12]), ["baisse"]),
        (_notes("Maths", 14, 14, 14, 0, absent=3), []),  # une absence n'est pas une baisse
    ],
)
def test_baisse_seulement_si_elle_est_nette(notes: list[dict[str, Any]], attendu: list[str]) -> None:
    assert _genres(_bilan(notes=notes)["attention"]) == attendu


def test_beaucoup_a_faire_reste_court_et_dit_le_progres() -> None:
    notes = _notes("Maths", 15, 9, 8) + _notes("SVT", 6, 7) + _notes("Anglais", 8, 12, 13)
    b = _bilan(ecole=True, notes=notes, absences=5, non_justifiees=2, evaluations_manquees=2, exercices=3, appels=20)
    assert _genres(b["attention"]) == ["baisse", "faible", "absences", "evaluations_manquees"]
    assert _genres(b["maison"]) == ["justifier", "reprendre", "feliciter"]
    assert _genres(b["ecole"]) == ["famille", "professeur", "soutien"]


def test_chaque_niveau_recoit_un_conseil() -> None:
    assert _bilan()["verdict"] == "depart" and _genres(_bilan()["maison"]) == ["carnet"]
    assert _genres(_bilan(ecole=True)["ecole"]) == ["rien"]
    bon = _bilan(notes=_notes("Maths", 17, 17) + _notes("SVT", 15, 15), appels=10, exercices=1, quiz=1)
    assert bon["verdict"] == "stable" and _genres(bon["va_bien"]) == ["point_fort", "assidu"]
    assert bon["maison"] == [{"genre": "envoyes", "nombre": 2}, {"genre": "viser", "matiere": "SVT", "cible": 16},
                             {"genre": "feliciter", "matiere": "Maths"}]
    assert _genres(_bilan(notes=_notes("Maths", 20, 20))["maison"]) == ["feliciter"]
    # Peu d'appels faits : on ne félicite pas pour la présence.
    assert "assidu" not in _genres(_bilan(notes=_notes("Maths", 17), appels=2)["va_bien"])


def test_sport_et_conduite_ne_se_rattrapent_pas_avec_un_quiz() -> None:
    eps, conduite = "Éducation physique et sportive", "Conduite"
    # Seulement le sport : des gestes adaptés, ni leçon ni quiz.
    b = _bilan(ecole=True, notes=_notes(eps, 7, 8))
    assert b["maison"] == [{"genre": "bouger", "matiere": eps}]
    assert b["ecole"] == [{"genre": "comprendre", "matiere": eps}]
    # Le cas signalé : l'histoire-géographie passe avant le sport, même un peu mieux notée.
    b = _bilan(ecole=True, notes=_notes(eps, 7, 8) + _notes("Histoire-Géographie", 8, 8))
    assert [p["matiere"] for p in b["attention"]] == ["Histoire-Géographie", eps]
    assert b["maison"][0] == {"genre": "seances", "matiere": "Histoire-Géographie"}
    assert b["ecole"][0] == {"genre": "soutien", "matiere": "Histoire-Géographie"}
    b = _bilan(ecole=True, notes=_notes(conduite, 16, 9, 8))
    assert _genres(b["maison"]) == ["dialoguer"] and _genres(b["ecole"]) == ["ecouter"]
    # Une baisse en sport et une faiblesse en sport ne donnent pas deux fois le même geste.
    assert _genres(_bilan(notes=_notes(eps, 15, 8, 8) + _notes("Sport", 7, 7))["maison"]) == ["bouger"]


def test_point_fort_la_conduite_en_dernier() -> None:
    b = _bilan(notes=_notes("Conduite", 18, 18) + _notes("SVT", 13, 13))
    assert b["va_bien"][0]["matiere"] == "SVT"
    seule = _bilan(notes=_notes("Conduite", 18, 18))
    assert seule["va_bien"][0]["matiere"] == "Conduite"
    assert seule["maison"] == [{"genre": "feliciter", "matiere": None}]


@pytest.mark.parametrize(
    ("nom", "attendu"),
    [("EPS", "sport"), ("Éducation physique et sportive", "sport"), ("Conduite", "conduite"), ("Musique", "art"),
     ("Arts plastiques", "art"), ("Physique, Chimie et Technologie", "ecrite"), ("Mathématiques", "ecrite"),
     ("Économie familiale et sociale", "ecrite"), ("Français", "ecrite")],
)
def test_nature_des_matieres(nom: str, attendu: str) -> None:
    assert nature(nom) == attendu


def test_routes(client_admin: TestClient) -> None:
    fake = _installer(client_admin, rpc_overrides={"bilan_eleve": VIDE | {"notes": _notes("Maths", 15, 9, 8)}})
    parent = client_admin.get(f"/suivi/enfants/{E}/bilan").json()
    assert parent["ecole"] == [] and parent["attention"][0]["avant"] == 15
    ecole = client_admin.get(f"/classes/{CLASSE_A}/eleves/{E}/bilan").json()
    assert ecole["ecole"][0]["genre"] == "professeur"
    appels = [p for nom, p in fake.rpc_calls if nom == "bilan_eleve"]
    assert [a["p_classe_id"] for a in appels] == [None, CLASSE_A]
