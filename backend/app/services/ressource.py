"""Classement du catalogue par matière et niveau, et suggestions par matière."""
from __future__ import annotations

import re
import unicodedata
from collections import defaultdict
from typing import Any

MATIERES_SUGGEREES = 4
SUGGESTIONS_PAR_MATIERE = 3

NIVEAUX = ("6e", "5e", "4e", "3e", "2nde", "1ere", "Tle")

# Formes courantes saisies par les élèves ou les établissements béninois.
_ALIAS_NIVEAUX = {
    "6": "6e", "6e": "6e", "6eme": "6e", "sixieme": "6e",
    "5": "5e", "5e": "5e", "5eme": "5e", "cinquieme": "5e",
    "4": "4e", "4e": "4e", "4eme": "4e", "quatrieme": "4e",
    "3": "3e", "3e": "3e", "3eme": "3e", "troisieme": "3e",
    "2nde": "2nde", "2nd": "2nde", "2de": "2nde", "seconde": "2nde",
    "1ere": "1ere", "1re": "1ere", "1e": "1ere", "premiere": "1ere",
    "tle": "Tle", "terminale": "Tle", "term": "Tle",
}

# Noms libres de matières personnelles -> code du référentiel.
_ALIAS_MATIERES = {
    "maths": "MAT", "math": "MAT", "mathematique": "MAT", "mathematiques": "MAT",
    "francais": "FRA",
    "anglais": "ANG",
    "allemand": "LV2", "espagnol": "LV2", "lv2": "LV2",
    "histoire geographie": "HGE", "histoire geo": "HGE", "hg": "HGE",
    "pct": "PHC", "physique chimie technologie": "PHC", "physique chimie": "PHC",
    "physique chimie et technologie": "PHC", "sciences physiques": "PHC",
    "physique": "PHC", "chimie": "PHC",
    "svt": "SVT", "sciences de la vie et de la terre": "SVT",
    "informatique": "INF",
    "philosophie": "PHI", "philo": "PHI",
    "technologie": "TEC",
}


def normaliser(texte: str) -> str:
    """Minuscules sans accents, ponctuation remplacée par des espaces."""
    sans_accents = unicodedata.normalize("NFKD", texte)
    sans_marques = "".join(c for c in sans_accents if not unicodedata.combining(c))
    return re.sub(r"[^0-9a-z]+", " ", sans_marques.casefold()).strip()


SCIENCES = {"MAT", "PHC", "SVT"}


def est_science(nom: str) -> bool:
    return _ALIAS_MATIERES.get(normaliser(nom)) in SCIENCES


def niveau_canonique(niveau: str | None) -> str | None:
    """« 1ère », « Terminale D », « 6ème » -> 1ere, Tle, 6e ; inconnu -> None."""
    if not niveau:
        return None
    mots = normaliser(niveau).split()
    if not mots:
        return None
    return _ALIAS_NIVEAUX.get(mots[0])


def code_matiere(matiere: dict[str, Any], codes_par_nom: dict[str, str]) -> str | None:
    """Code du référentiel d'une matière, y compris pour une matière personnelle."""
    code = matiere.get("code")
    if code:
        return str(code)
    nom = normaliser(str(matiere.get("nom") or ""))
    return codes_par_nom.get(nom) or _ALIAS_MATIERES.get(nom)


def correspond_niveau(ressource: dict[str, Any], niveau: str | None) -> bool:
    niveaux = ressource.get("niveaux") or []
    return niveau is None or not niveaux or niveau in niveaux


def correspond_matiere(ressource: dict[str, Any], code: str | None) -> bool:
    matieres = ressource.get("matieres") or []
    return code is None or not matieres or code in matieres


def _moyenne_ponderee(notes: list[dict[str, Any]]) -> float | None:
    total = sum(float(note["coefficient"]) for note in notes)
    if total <= 0:
        return None
    return sum(float(n["valeur"]) * float(n["coefficient"]) for n in notes) / total


def construire_suggestions(
    *,
    notes: list[dict[str, Any]],
    matieres: list[dict[str, Any]],
    ressources: list[dict[str, Any]],
    niveau: str | None,
) -> list[dict[str, Any]]:
    """Pour chaque élève, quel que soit son niveau : ses matières notées, la plus
    faible d'abord (quatre au plus), avec jusqu'à trois ressources de cette matière et du niveau de l'élève. Une ressource jugée
    « pas utile » par l'élève n'est plus suggérée ; une ressource jugée utile
    passe en tête."""
    codes_par_nom = {
        normaliser(str(m["nom"])): str(m["code"])
        for m in matieres
        if m.get("code")
    }
    matieres_par_id = {str(m["id"]): m for m in matieres}

    notes_par_matiere: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for note in notes:
        notes_par_matiere[str(note["matiere_id"])].append(note)

    classees: list[tuple[float, str]] = []
    for matiere_id, notes_matiere in notes_par_matiere.items():
        moyenne = _moyenne_ponderee(notes_matiere)
        if moyenne is not None:
            classees.append((moyenne, matiere_id))
    classees.sort()

    suggestions: list[dict[str, Any]] = []
    for moyenne, matiere_id in classees:
        if len(suggestions) == MATIERES_SUGGEREES:
            break
        matiere = matieres_par_id.get(matiere_id)
        if matiere is None:
            continue
        code = code_matiere(matiere, codes_par_nom)
        if code is None:
            continue
        candidates = [
            r for r in ressources
            if code in (r.get("matieres") or [])
            and correspond_niveau(r, niveau)
            and r.get("feedback_utile") is not False
        ]
        candidates.sort(
            key=lambda r: (r.get("feedback_utile") is not True, str(r["titre"]).casefold())
        )
        if not candidates:
            continue
        suggestions.append(
            {
                "matiere_id": matiere_id,
                "matiere_nom": str(matiere["nom"]),
                "code": code,
                "moyenne": round(moyenne, 2),
                "ressources": candidates[:SUGGESTIONS_PAR_MATIERE],
            }
        )
    return suggestions
