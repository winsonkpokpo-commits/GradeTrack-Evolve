"""Bilan d'un élève pour ses parents et son école : ce qui va, ce qui baisse, quoi faire.

Des règles, jamais l'IA. Le bilan ne contient que des faits et des codes ; l'écran écrit les phrases.
"""
from __future__ import annotations

from collections import defaultdict
from typing import Any

from app.services.maitrise import moyenne_ponderee
from app.services.nature_matiere import est_ecrite, nature
from app.services.recommandation import prochaine_cible

SEUIL = 10.0
POINT_FORT = 12.0
# Écart entre les deux dernières notes et les précédentes pour parler de progrès ou de baisse.
ECART = 2.0
# Et par rapport à la classe : un devoir difficile pour tous ne compte pas.
ECART_CLASSE = 1.0
ABSENCES_REPETEES = 4
# En dessous, trop peu de cours ont été contrôlés pour féliciter l'élève de sa présence.
APPELS_SUFFISANTS = 5
ACTIONS_MAX = 3
# On ne « relit pas la leçon » en sport ou en conduite : ces matières ont leurs propres gestes.
_A_LA_MAISON = {"sport": "bouger", "art": "pratiquer", "conduite": "dialoguer"}
_A_L_ECOLE = {"sport": "comprendre", "art": "comprendre", "conduite": "ecouter"}


def _moyenne(valeurs: list[float]) -> float:
    return sum(valeurs) / len(valeurs)


def _evolution(notes: list[dict[str, Any]]) -> tuple[float, float] | None:
    """Moyennes avant et après, si l'écart est net. Une évaluation manquée n'est pas une baisse."""
    faites = [n for n in notes if not n["absent"]]
    if len(faites) < 3:
        return None
    anciennes, recentes = faites[:-2], faites[-2:]
    avant, apres = (_moyenne([float(n["valeur"]) for n in lot]) for lot in (anciennes, recentes))
    ecart = apres - avant
    if abs(ecart) < ECART:
        return None
    relatifs = [
        [float(n["valeur"]) - float(n["classe"]) for n in lot if n["classe"] is not None] for lot in (anciennes, recentes)
    ]
    if all(relatifs):
        relatif = _moyenne(relatifs[1]) - _moyenne(relatifs[0])
        if relatif * ecart <= 0 or abs(relatif) < ECART_CLASSE:
            return None
    return round(avant, 2), round(apres, 2)


def _matieres(notes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    par_matiere: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for note in sorted(notes, key=lambda n: str(n["jour"])):
        par_matiere[str(note["matiere_id"])].append(note)
    lignes = []
    for lot in par_matiere.values():
        moyenne = moyenne_ponderee(lot)
        if moyenne is not None:
            lignes.append({"matiere": lot[0]["matiere"], "moyenne": round(moyenne, 2), "evolution": _evolution(lot)})
    return sorted(lignes, key=lambda l: (l["moyenne"], l["matiere"]))


def construire_bilan(faits: dict[str, Any], *, ecole: bool) -> dict[str, Any]:
    matieres = _matieres(faits["notes"])
    ecarts = [(l["evolution"][1] - l["evolution"][0], l) for l in matieres if l["evolution"]]
    progres = [l for e, l in sorted(ecarts, key=lambda x: -x[0]) if e > 0][:2]
    # Les matières à leçons d'abord : c'est là qu'un travail régulier change le plus la moyenne.
    baisses = [l for e, l in sorted(ecarts, key=lambda x: (not est_ecrite(x[1]["matiere"]), x[0])) if e < 0][:2]
    en_baisse = [l for e, l in ecarts if e < 0]
    faibles = sorted(
        (l for l in matieres if l["moyenne"] < SEUIL and l not in en_baisse and l not in progres),
        key=lambda l: not est_ecrite(l["matiere"]),
    )[:2]
    forts = [l for l in reversed(matieres) if l["moyenne"] >= POINT_FORT and l not in en_baisse]
    # La conduite est souvent la note la plus haute : elle n'est citée que s'il n'y a rien d'autre.
    fort = next((l for l in forts if nature(l["matiere"]) != "conduite"), forts[0] if forts else None)

    absences, non_justifiees = faits["absences"], faits["non_justifiees"]
    manquees = faits["evaluations_manquees"]

    def evolution(genre: str, ligne: dict[str, Any]) -> dict[str, Any]:
        avant, apres = ligne["evolution"]
        return {"genre": genre, "matiere": ligne["matiere"], "avant": avant, "apres": apres}

    va_bien = [evolution("progres", l) for l in progres]
    if fort and fort not in progres:
        va_bien.append({"genre": "point_fort", "matiere": fort["matiere"], "moyenne": fort["moyenne"]})
    if faits["appels"] >= APPELS_SUFFISANTS and not absences and not manquees:
        va_bien.append({"genre": "assidu"})

    attention = [evolution("baisse", l) for l in baisses]
    attention += [{"genre": "faible", "matiere": l["matiere"], "moyenne": l["moyenne"]} for l in faibles]
    if non_justifiees or absences >= ABSENCES_REPETEES:
        attention.append({"genre": "absences", "nombre": absences, "non_justifiees": non_justifiees})
    if manquees:
        attention.append({"genre": "evaluations_manquees", "nombre": manquees})

    if attention:
        verdict = "partage" if progres else "attention"
    else:
        verdict = "progres" if progres else "stable" if matieres else "depart"
    return {
        **{cle: faits.get(cle) for cle in ("nom", "prenom", "classe", "etablissement", "jour")},
        "verdict": verdict,
        "va_bien": va_bien,
        "attention": attention,
        "maison": _a_la_maison(faits, matieres, progres, baisses, faibles, fort),
        "ecole": _a_l_ecole(faits, progres, baisses, faibles, fort) if ecole else [],
    }


def _feliciter(progres: list[dict[str, Any]], fort: dict[str, Any] | None) -> dict[str, Any] | None:
    ligne = progres[0] if progres else fort
    if ligne is None:
        return None
    # Sans matière : on félicite pour la conduite en classe.
    return {"genre": "feliciter", "matiere": None if nature(ligne["matiere"]) == "conduite" else ligne["matiere"]}


def _gestes(
    baisses: list[dict[str, Any]], faibles: list[dict[str, Any]], baisse: str, faible: str, autres: dict[str, str]
) -> list[dict[str, Any]]:
    """Un geste pour la première baisse et la première faiblesse, adapté à la matière, sans répétition."""
    gestes: list[dict[str, Any]] = []
    for lignes, genre in ((baisses, baisse), (faibles, faible)):
        if lignes:
            matiere = lignes[0]["matiere"]
            geste = {"genre": autres.get(nature(matiere), genre), "matiere": matiere}
            if geste["genre"] not in {g["genre"] for g in gestes}:
                gestes.append(geste)
    return gestes


def _a_la_maison(
    faits: dict[str, Any],
    matieres: list[dict[str, Any]],
    progres: list[dict[str, Any]],
    baisses: list[dict[str, Any]],
    faibles: list[dict[str, Any]],
    fort: dict[str, Any] | None,
) -> list[dict[str, Any]]:
    """Trois gestes au plus, le plus utile d'abord. Il y en a toujours un, quel que soit le niveau."""
    actions: list[dict[str, Any]] = []
    if faits["non_justifiees"]:
        actions.append({"genre": "justifier", "nombre": faits["non_justifiees"]})
    actions += _gestes(baisses, faibles, "reprendre", "seances", _A_LA_MAISON)
    if faits["evaluations_manquees"]:
        actions.append({"genre": "rattraper", "nombre": faits["evaluations_manquees"]})
    if faits["travaux_en_retard"]:
        actions.append({"genre": "travaux", "nombre": faits["travaux_en_retard"]})
    envoyes = faits["exercices"] + faits["quiz"]
    if envoyes:
        actions.append({"genre": "envoyes", "nombre": envoyes})
    ecrites = [l for l in matieres if est_ecrite(l["matiere"])]
    if not baisses and not faibles and ecrites:
        plus_basse = ecrites[0]
        cible = prochaine_cible(plus_basse["moyenne"])
        if cible is not None:
            actions.append({"genre": "viser", "matiere": plus_basse["matiere"], "cible": cible})
    bravo = _feliciter(progres, fort)
    if bravo:
        # Un progrès se dit toujours, même quand il y a beaucoup à faire.
        actions = [*actions[: ACTIONS_MAX - 1], bravo] if progres else [*actions, bravo]
    return actions[:ACTIONS_MAX] or [{"genre": "carnet"}]


def _a_l_ecole(
    faits: dict[str, Any],
    progres: list[dict[str, Any]],
    baisses: list[dict[str, Any]],
    faibles: list[dict[str, Any]],
    fort: dict[str, Any] | None,
) -> list[dict[str, Any]]:
    absent = faits["non_justifiees"] >= 2 or faits["absences"] >= ABSENCES_REPETEES
    signaux = [bool(baisses), bool(faibles), absent, faits["evaluations_manquees"] >= 2]
    actions: list[dict[str, Any]] = []
    if sum(signaux) >= 2:
        actions.append({"genre": "famille"})
    actions += _gestes(baisses, faibles, "professeur", "soutien", _A_L_ECOLE)
    if faits["non_justifiees"]:
        actions.append({"genre": "justificatifs", "nombre": faits["non_justifiees"]})
    if faits["evaluations_manquees"]:
        actions.append({"genre": "rattraper", "nombre": faits["evaluations_manquees"]})
    bravo = _feliciter(progres, fort)
    if bravo:
        actions.append(bravo)
    return actions[:ACTIONS_MAX] or [{"genre": "rien"}]
