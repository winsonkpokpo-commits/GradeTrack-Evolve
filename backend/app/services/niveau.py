"""Niveau de travail d'un carnet, décidé par des règles : ni les notes ni les scores ne partent à l'IA.

Seul le nom du niveau l'accompagne (0059). La première règle qui correspond s'applique.
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from typing import Any, Literal, NamedTuple

from app.db.rest_client import SupabaseRestClient
from app.services.maitrise import moyenne_ponderee
from app.services.recommandation import ECART_NOTABLE, ecart_derniere_note, nombre

NiveauTravail = Literal["bases", "consolider", "approfondir"]

SEUIL_CONSOLIDER = 10.0
SEUIL_APPROFONDIR = 14.0
QUIZ_RATE = 0.5
QUIZ_REUSSI = 0.8
# En dessous, un quiz ne dit rien de sûr.
QUESTIONS_MIN = 3


class Decision(NamedTuple):
    niveau: NiveauTravail
    raison: str


def _de_moyenne(moyenne: float) -> NiveauTravail:
    if moyenne < SEUIL_CONSOLIDER:
        return "bases"
    return "consolider" if moyenne < SEUIL_APPROFONDIR else "approfondir"


def decider(notes: list[dict[str, Any]], tentatives: list[dict[str, Any]]) -> Decision:
    """notes : celles de la matière du carnet ; tentatives : les quiz de ce carnet."""
    quiz = sorted(
        (t for t in tentatives if int(t["nb_questions"]) >= QUESTIONS_MIN),
        key=lambda t: str(t.get("created_at") or ""),
    )
    scores = [int(t["nb_correctes"]) / int(t["nb_questions"]) for t in quiz]
    dernier = f"{quiz[-1]['nb_correctes']} sur {quiz[-1]['nb_questions']}" if quiz else ""
    moyenne = moyenne_ponderee(notes)

    if moyenne is None:
        if not scores:
            return Decision("consolider", "Pas encore de note ni de quiz : votre premier quiz ajustera ce niveau.")
        raison = f"Votre dernier quiz : {dernier}."
        if scores[-1] < QUIZ_RATE:
            return Decision("bases", raison)
        return Decision("approfondir" if scores[-1] >= QUIZ_REUSSI else "consolider", raison)

    selon_moyenne = _de_moyenne(moyenne)
    derniere, ecart = ecart_derniere_note(notes)
    if ecart <= -ECART_NOTABLE:
        return Decision(
            "consolider" if selon_moyenne == "approfondir" else "bases",
            f"Votre dernière note, {nombre(derniere)}, est sous vos résultats habituels.",
        )
    if scores and scores[-1] < QUIZ_RATE:
        return Decision("bases", f"Votre dernier quiz : {dernier}.")
    if selon_moyenne == "bases" and len(scores) >= 2 and min(scores[-2:]) >= QUIZ_REUSSI:
        return Decision("consolider", "Vos deux derniers quiz sont réussis : vous pouvez monter d’un niveau.")
    return Decision(selon_moyenne, f"Votre moyenne dans cette matière : {nombre(moyenne)}.")


def lire_niveau(client: SupabaseRestClient, carnet_id: str, matiere_id: str | None, eleve_id: str) -> dict[str, Any]:
    """Niveau du carnet : le choix de l'élève, sinon les règles."""
    filtre = {"eleve_id": eleve_id}
    with ThreadPoolExecutor(max_workers=3) as executeur:
        choix = executeur.submit(
            client.select_one, "carnet", columns="niveau_travail", filters=filtre | {"id": carnet_id}
        )
        quiz = executeur.submit(
            client.select_many,
            "tentative_quiz",
            columns="nb_questions,nb_correctes,created_at",
            filters=filtre | {"carnet_id": carnet_id},
        )
        notes = (
            executeur.submit(
                client.select_many,
                "note",
                columns="valeur,coefficient,date_evaluation",
                filters=filtre | {"matiere_id": matiere_id},
            )
            if matiere_id
            else None
        )
        conseil = decider(notes.result() if notes else [], quiz.result())
        choisi = (choix.result() or {}).get("niveau_travail")
    return {"niveau": choisi or conseil.niveau, "choisi": choisi is not None, "conseil": conseil.niveau, "raison": conseil.raison}
