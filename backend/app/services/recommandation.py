"""Conseils personnels, calculés à la lecture : chaque élève en reçoit, quel que soit son niveau.

Rien n'est enregistré ni envoyé à l'IA : les conseils suivent donc toujours les dernières notes.
"""
from __future__ import annotations

import math
from collections import defaultdict
from typing import Any

from app.services.maitrise import moyenne_ponderee, note_necessaire
from app.services.nature_matiere import est_ecrite, nature

PALIERS = (10.0, 12.0, 14.0, 16.0, 18.0)
ECART_NOTABLE = 3.0
# Au-delà, une seule note ne suffit pas raisonnablement à atteindre la cible.
NOTE_REALISTE = 18.0

# (moyenne en dessous de laquelle le conseil s'applique, bilan général, méthode dans une matière)
_NIVEAUX = (
    (
        8.0,
        "Avancez une matière à la fois, en commençant par les leçons de base.",
        "Relisez la leçon, puis refaites les exercices déjà corrigés en classe.",
    ),
    (
        10.0,
        "Vous êtes tout près de la moyenne : quelques points bien choisis peuvent suffire.",
        "Refaites sans regarder la correction les questions ratées au dernier devoir.",
    ),
    (
        12.0,
        "La moyenne est acquise, il reste à la rendre solide.",
        "Faites trois petites séances par semaine, avec un exercice à chaque fois.",
    ),
    (
        14.0,
        "Vos bases sont bonnes, vous pouvez viser plus haut.",
        "Entraînez-vous en temps limité, comme le jour du devoir.",
    ),
    (
        16.0,
        "Bon niveau. La différence se fait maintenant sur les questions difficiles.",
        "Passez aux exercices difficiles et soignez la rédaction.",
    ),
    (
        math.inf,
        "Excellent niveau. Le défi est de le garder et d’aller plus loin que le programme.",
        "Essayez des sujets d’examen complets et expliquez le cours à un camarade.",
    ),
)


_PRATIQUE = {
    "sport": "Entraînez-vous à l'épreuve prévue, sans forcer et après un échauffement.",
    "art": "Refaites ce qui a été montré en classe, un peu chaque semaine.",
}


def _niveau(moyenne: float) -> tuple[str, str]:
    return next((bilan, methode) for seuil, bilan, methode in _NIVEAUX if moyenne < seuil)


def methode(moyenne: float, matiere: str = "") -> str:
    """Comment travailler une matière, selon la moyenne qu'on y a. Le sport et les arts se pratiquent."""
    return _PRATIQUE.get(nature(matiere)) or _niveau(moyenne)[1]


def nombre(valeur: float) -> str:
    return f"{valeur:.2f}".rstrip("0").rstrip(".").replace(".", ",")


def prochaine_cible(moyenne: float, objectif: float | None = None) -> float | None:
    """L'étape suivante : l'objectif de l'élève ou le palier suivant, à deux points au plus."""
    if objectif is not None and objectif > moyenne:
        visee = objectif
    else:
        visee = next((p for p in PALIERS if p > moyenne), None)
    if visee is None:
        return None
    return min(visee, math.ceil((moyenne + 2) * 2) / 2)


def ecart_derniere_note(notes: list[dict[str, Any]]) -> tuple[float, float]:
    """Dernière note et son écart avec la moyenne des précédentes (0 sans recul suffisant)."""
    triees = sorted(notes, key=lambda n: str(n.get("date_evaluation") or ""))
    derniere = float(triees[-1]["valeur"])
    avant = moyenne_ponderee(triees[:-1]) if len(triees) >= 3 else None
    return derniere, (derniere - avant if avant is not None else 0.0)


def _action(ligne: dict[str, Any]) -> dict[str, str]:
    a_revoir = ligne["fiches_a_reviser"]
    if a_revoir:
        return {
            "texte": f"Réviser {a_revoir} fiche{'s' if a_revoir > 1 else ''}",
            "lien": "/dashboard/revisions",
        }
    if ligne["carnets"]:
        return {"texte": "Ouvrir mon carnet", "lien": f"/dashboard/carnets/{ligne['carnets'][0]['id']}"}
    return {"texte": "Créer un carnet", "lien": "/dashboard/carnets"}


def _conseil_matiere(ligne: dict[str, Any], notes: list[dict[str, Any]], role: str) -> dict[str, Any]:
    nom, moyenne = ligne["matiere_nom"], ligne["moyenne"]
    cible = prochaine_cible(moyenne, ligne["objectif"])
    derniere, ecart = ecart_derniere_note(notes)
    phrases: list[str] = []

    if ecart <= -ECART_NOTABLE:
        titre = f"Réagissez vite en {nom}"
        phrases.append(f"Votre dernière note, {nombre(derniere)}, est bien sous vos résultats habituels.")
    elif role == "fort":
        titre = f"{nom}, votre point fort"
        if moyenne < 12:
            phrases.append("Ce qui marche ici peut servir dans vos autres matières.")
    elif role == "levier":
        titre = f"Misez sur {nom}"
        phrases.append(
            f"2 points de plus ici ajoutent {nombre(round(ligne['gain'], 1))} à votre moyenne générale."
        )
    else:
        titre = f"Progressez en {nom}"
    if ecart >= ECART_NOTABLE:
        phrases.append(f"Votre dernière note, {nombre(derniere)}, montre que vous progressez.")

    phrases.append("Reprenez ce devoir question par question." if ecart <= -ECART_NOTABLE else _niveau(moyenne)[1])
    quiz = ligne["dernier_quiz"]
    if quiz and quiz["nb_correctes"] * 10 < quiz["nb_questions"] * 6:
        phrases.append(f"Refaites aussi votre dernier quiz : {quiz['nb_correctes']} sur {quiz['nb_questions']}.")
    if cible is not None:
        necessaire = note_necessaire(notes, cible, ligne["coefficient_prochain"])
        if necessaire <= NOTE_REALISTE:
            phrases.append(
                f"Visez {nombre(necessaire)} au prochain devoir pour passer à {nombre(cible)} de moyenne."
            )
        else:
            phrases.append(f"Visez {nombre(cible)} de moyenne, sur plusieurs devoirs.")

    return {
        "id": f"matiere-{ligne['matiere_id']}",
        "type": "alerte" if ecart <= -ECART_NOTABLE else "conseil",
        "titre": titre,
        "contenu": " ".join(phrases),
        "matiere_nom": nom,
        "moyenne": moyenne,
        "cible": cible,
        "action": _action(ligne),
    }


def construire_recommandations(
    maitrise: list[dict[str, Any]], notes: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    """Un bilan, une ou deux matières où gagner des points, puis le point fort."""
    notes_par_matiere: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for note in notes:
        notes_par_matiere[str(note["matiere_id"])].append(note)
    lignes = [dict(ligne) for ligne in maitrise if ligne["moyenne"] is not None]
    # Ces conseils parlent de leçons, de devoirs et de quiz : ni sport, ni arts, ni conduite.
    ecrites = [ligne for ligne in lignes if est_ecrite(ligne["matiere_nom"])]
    if not ecrites:
        return [
            {
                "id": "depart",
                "type": "conseil",
                "titre": "Préparez votre premier devoir",
                "contenu": "Déposez un cours dans un carnet : GradeTrack en fait un résumé, des fiches et un quiz.",
                "matiere_nom": None,
                "moyenne": None,
                "cible": None,
                "action": {"texte": "Créer un carnet", "lien": "/dashboard/carnets"},
            }
        ]

    def coefficients(ligne: dict[str, Any]) -> float:
        return sum(float(n["coefficient"]) for n in notes_par_matiere[ligne["matiere_id"]])

    total = sum(coefficients(ligne) for ligne in lignes)
    for ligne in lignes:
        ligne["gain"] = 2 * coefficients(ligne) / total

    if len(lignes) == 1:
        seule = lignes[0]
        return [_conseil_matiere(seule, notes_par_matiere[seule["matiere_id"]], "progres")]

    generale = round(
        moyenne_ponderee([n for ligne in lignes for n in notes_par_matiere[ligne["matiere_id"]]]) or 0.0, 2
    )
    conseils: list[dict[str, Any]] = [
        {
            "id": "general",
            "type": "conseil",
            "titre": "Votre prochaine étape",
            "contenu": _niveau(generale)[0],
            "matiere_nom": None,
            "moyenne": generale,
            "cible": prochaine_cible(generale),
            "action": {"texte": "Préparer ma semaine", "lien": "/dashboard/planification"},
        }
    ]

    if len(ecrites) == 1:
        seule = ecrites[0]
        return [*conseils, _conseil_matiere(seule, notes_par_matiere[seule["matiere_id"]], "progres")]

    par_nom = sorted(ecrites, key=lambda l: l["matiere_nom"].casefold())
    fort = max(par_nom, key=lambda l: l["moyenne"])
    autres = [ligne for ligne in par_nom if ligne is not fort]
    chutes = [
        (ecart, ligne)
        for ligne in par_nom
        if (ecart := ecart_derniere_note(notes_par_matiere[ligne["matiere_id"]])[1]) <= -ECART_NOTABLE
    ]
    candidats: list[tuple[dict[str, Any], str]] = []
    if chutes:
        candidats.append((min(chutes, key=lambda c: c[0])[1], "progres"))
    # Là où il reste le plus de points à prendre, compte tenu du poids de la matière.
    candidats.append((max(autres, key=lambda l: l["gain"] * (20 - l["moyenne"])), "levier"))
    candidats.append((min(autres, key=lambda l: l["moyenne"]), "progres"))

    choisies: list[str] = []
    for ligne, role in candidats:
        if ligne["matiere_id"] in choisies or len(choisies) == 2:
            continue
        choisies.append(ligne["matiere_id"])
        conseils.append(_conseil_matiere(ligne, notes_par_matiere[ligne["matiere_id"]], role))
    if fort["matiere_id"] not in choisies:
        conseils.append(_conseil_matiere(fort, notes_par_matiere[fort["matiere_id"]], "fort"))
    return conseils
