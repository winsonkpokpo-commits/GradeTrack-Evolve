"""Recherche sans IA : corriger les fautes, comprendre « talès 4e », classer thèmes et ressources."""
from __future__ import annotations

import json
from dataclasses import dataclass
from difflib import get_close_matches
from functools import lru_cache
from pathlib import Path
from typing import Any

from app.services.ressource import _ALIAS_MATIERES, _ALIAS_NIVEAUX, normaliser

LIENS_MAX = 12
SITES_MAX = 6

# « 4 » seul est un nombre, pas une classe.
_CLASSES = {mot: niveau for mot, niveau in _ALIAS_NIVEAUX.items() if not mot.isdigit()}
_MATIERES = {nom: code for nom, code in _ALIAS_MATIERES.items() if " " not in nom} | {
    "histoire": "HGE", "geographie": "HGE", "geo": "HGE",
}
_MOTS_VIDES = frozenset(
    "a au aux avec cherche chercher comment comprendre cours d dans de des du en est et exercice exercices "
    "faire j je l la le les lecon m ma mes mon n ou par pour qu que quoi reviser revision s sa ses son sur "
    "travailler un une veux classe".split()
)


@dataclass(frozen=True, slots=True)
class Demande:
    mots: tuple[str, ...]  # tels qu'écrits, sans accents
    corriges: tuple[str, ...]
    matiere: str | None
    niveau: str | None

    @property
    def correction(self) -> str | None:
        return " ".join(self.corriges) if self.corriges != self.mots else None


def _racine(mot: str) -> str:
    """Singulier approché : « vecteurs » et « vecteur » se valent."""
    return mot[:-1] if len(mot) > 3 and mot[-1] in "sx" else mot


@lru_cache(maxsize=1)
def themes() -> tuple[dict[str, Any], ...]:
    chemin = Path(__file__).resolve().parent.parent / "data" / "themes.json"
    return tuple(json.loads(chemin.read_text(encoding="utf-8")))


def _mots(*textes: str) -> set[str]:
    return {m for texte in textes for m in normaliser(texte).split() if m not in _MOTS_VIDES}


@lru_cache(maxsize=1)
def _mots_des_themes() -> frozenset[str]:
    return frozenset(m for t in themes() for m in _mots(t["theme"], *t["mots"]))


def _corriger(mot: str, vocabulaire: dict[str, str]) -> str:
    racine = _racine(mot)
    if len(mot) < 4 or racine in vocabulaire or any(v.startswith(racine) for v in vocabulaire):
        return mot
    proches = get_close_matches(racine, vocabulaire, n=1, cutoff=0.78)
    return vocabulaire[proches[0]] if proches else mot


def analyser(requete: str, textes_connus: list[str]) -> Demande:
    """``textes_connus`` : titres du catalogue et des cours de l'élève, à ne pas « corriger »."""
    niveau = matiere = None
    mots: list[str] = []
    for mot in normaliser(requete).split():
        if mot in _CLASSES and niveau is None:
            niveau = _CLASSES[mot]
        elif mot in _MATIERES and matiere is None:
            matiere = _MATIERES[mot]
        elif mot not in _MOTS_VIDES and mot not in mots:
            mots.append(mot)
    vocabulaire = {_racine(m): m for m in sorted(_mots_des_themes() | _mots(*textes_connus)) if len(m) > 3}
    return Demande(tuple(mots), tuple(_corriger(m, vocabulaire) for m in mots), matiere, niveau)


def _score(cherches: tuple[str, ...], titre: set[str], autres: set[str]) -> float:
    """0 si trop peu de mots se retrouvent ; un mot du titre compte plus qu'un synonyme."""
    titre, autres = {_racine(m) for m in titre}, {_racine(m) for m in autres}
    total, trouves = 0.0, 0
    for mot in map(_racine, cherches):
        points = 3.0 if mot in titre else 2.0 if mot in autres else 0.0
        if not points and len(mot) >= 4 and any(m.startswith(mot) for m in titre | autres):
            points = 1.5
        total += points
        trouves += points > 0
    return total if trouves * 2 > len(cherches) or trouves == len(cherches) else 0.0


def chercher_themes(demande: Demande, niveau_eleve: str | None) -> list[dict[str, Any]]:
    """Liens vérifiés, le thème le plus proche d'abord, puis celui de la classe."""
    if not (demande.corriges or demande.matiere or demande.niveau):
        return []
    classe = demande.niveau or niveau_eleve
    notes: list[tuple[float, int, dict[str, Any]]] = []
    for rang, theme in enumerate(themes()):
        if demande.matiere and theme["matiere"] != demande.matiere:
            continue
        # Sans mot précis, « maths 4e » veut dire : les thèmes de cette classe.
        if not demande.corriges and classe and classe not in theme["niveaux"]:
            continue
        score = _score(demande.corriges, _mots(theme["theme"]), _mots(*theme["mots"])) if demande.corriges else 1.0
        if score:
            notes.append((-score - (0.5 if classe in theme["niveaux"] else 0), rang, theme))
    notes.sort(key=lambda n: n[:2])
    liens: dict[str, dict[str, Any]] = {}
    for _, _, theme in notes:
        for lien in theme["liens"]:
            liens.setdefault(lien["url"], lien | {
                "theme": theme["theme"], "description": None,
                "matieres": [theme["matiere"]], "niveaux": theme["niveaux"],
            })
    return list(liens.values())[:LIENS_MAX]


def chercher_sites(demande: Demande, ressources: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Sites du catalogue général qui parlent du sujet."""
    if not demande.corriges:
        return []
    notes = []
    for r in ressources:
        if demande.matiere and r.get("matieres") and demande.matiere not in r["matieres"]:
            continue
        score = _score(
            demande.corriges,
            _mots(str(r["titre"]), *(r.get("tags") or [])),
            _mots(str(r.get("description") or ""), str(r.get("categorie") or "")),
        )
        if score:
            notes.append((-score, str(r["titre"]), r))
    notes.sort(key=lambda n: n[:2])
    return [
        {"titre": r["titre"], "url": r["url"], "theme": None, "description": r.get("description"),
         "matieres": r.get("matieres") or [], "niveaux": r.get("niveaux") or []}
        for _, _, r in notes[:SITES_MAX]
    ]
