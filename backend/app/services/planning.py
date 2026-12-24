"""Proposition de semaine : le travail à rendre d'abord, puis des révisions.

Tout est calculé ici, à partir des lignes de l'élève : ni ses notes ni ses horaires ne partent
à l'IA. Rien n'est enregistré avant sa validation.
"""
from __future__ import annotations

import math
from collections import Counter
from datetime import date, datetime, time, timedelta
from typing import Any

from app.services.recommandation import methode

JOURS = 7
SEANCE = 45
SEANCE_COURTE = 30
PAUSE = 15
REVISIONS_MAX = 5
MATIERES_MAX = 4
PAR_JOUR = 2
TRAVAUX_MAX = 8

# Sans moment libre indiqué : le soir en semaine et le samedi matin.
_SOIR = (time(18), time(19, 45))
CRENEAUX_SUPPOSES = {jour: _SOIR for jour in range(1, 6)} | {6: (time(9), time(10, 45))}

_MOIS = (
    "janvier", "février", "mars", "avril", "mai", "juin",
    "juillet", "août", "septembre", "octobre", "novembre", "décembre",
)


def jour_mois(jour: date) -> str:
    return f"{'1er' if jour.day == 1 else jour.day} {_MOIS[jour.month - 1]}"


def _minutes(heure: Any) -> int:
    valeur = heure if isinstance(heure, time) else time.fromisoformat(str(heure))
    return valeur.hour * 60 + valeur.minute


def _heure(minutes: int) -> time:
    return time(minutes // 60, minutes % 60)


def _jour(valeur: Any) -> date:
    return valeur if isinstance(valeur, date) else date.fromisoformat(str(valeur))


def _retirer(libres: list[tuple[int, int]], debut: int, fin: int) -> list[tuple[int, int]]:
    restes: list[tuple[int, int]] = []
    for a, b in libres:
        if fin <= a or debut >= b:
            restes.append((a, b))
            continue
        if a < debut:
            restes.append((a, debut))
        if fin < b:
            restes.append((fin, b))
    return restes


def disponibilites_supposees() -> list[dict[str, Any]]:
    return [
        {
            "type_recurrence": "hebdomadaire",
            "jour_semaine": jour,
            "date_disponible": None,
            "heure_debut": debut.isoformat(),
            "heure_fin": fin.isoformat(),
        }
        for jour, (debut, fin) in CRENEAUX_SUPPOSES.items()
    ]


def _moments_libres(
    maintenant: datetime,
    disponibilites: list[dict[str, Any]],
    cours: list[dict[str, Any]],
    seances: list[dict[str, Any]],
) -> dict[date, list[tuple[int, int]]]:
    """Pour chaque jour, les intervalles (en minutes) sans cours ni séance déjà prévue."""
    aujourd_hui = maintenant.date()
    libres: dict[date, list[tuple[int, int]]] = {}
    for decalage in range(JOURS):
        jour = aujourd_hui + timedelta(days=decalage)
        plages = sorted(
            (_minutes(d["heure_debut"]), _minutes(d["heure_fin"]))
            for d in disponibilites
            if (
                d.get("jour_semaine") == jour.isoweekday()
                if d["type_recurrence"] == "hebdomadaire"
                else str(d.get("date_disponible")) == jour.isoformat()
            )
        )
        if decalage == 0:
            # Un quart d'heure pour s'y mettre, puis une heure ronde.
            limite = math.ceil((_minutes(maintenant.time()) + PAUSE) / 15) * 15
            plages = _retirer(plages, 0, limite)
        for c in cours:
            if int(c["jour_semaine"]) == jour.isoweekday():
                plages = _retirer(plages, _minutes(c["heure_debut"]), _minutes(c["heure_fin"]))
        for s in seances:
            if s["statut"] != "annulee" and _jour(s["date_session"]) == jour:
                plages = _retirer(plages, _minutes(s["heure_debut"]) - PAUSE, _minutes(s["heure_fin"]) + PAUSE)
        libres[jour] = plages
    return libres


def _revisions(maitrise: list[dict[str, Any]]) -> list[dict[str, str]]:
    """Les matières où il reste le plus à gagner, quel que soit le niveau de l'élève."""

    def interet(ligne: dict[str, Any]) -> float:
        moyenne = ligne["moyenne"] if ligne["moyenne"] is not None else 10.0
        bonus = 1.0 + 0.25 * bool(ligne["fiches_a_reviser"])
        bonus += 0.25 * (ligne["objectif"] is not None and not ligne["objectif_atteint"])
        return ligne["coefficient_prochain"] * (21 - moyenne) * bonus

    choisies = sorted(maitrise, key=lambda l: (-interet(l), l["matiere_nom"].casefold()))[:MATIERES_MAX]
    besoins = []
    for ligne in choisies:
        fiches, moyenne = ligne["fiches_a_reviser"], ligne["moyenne"]
        phrases = []
        if fiches:
            phrases.append(f"Révisez {fiches} fiche{'s' if fiches > 1 else ''} de vos carnets.")
        phrases.append(methode(moyenne if moyenne is not None else 10.0))
        if fiches:
            raison = f"{fiches} fiche{'s' if fiches > 1 else ''} à revoir"
        elif ligne["objectif"] is not None and not ligne["objectif_atteint"]:
            raison = "Pour atteindre votre objectif"
        elif moyenne is None:
            raison = "Pour préparer le premier devoir"
        else:
            raison = "Pour gagner des points"
        besoins.append(
            {"matiere": ligne["matiere_nom"], "objectif": " ".join(phrases), "raison": raison}
        )
    # Une deuxième séance pour la matière la plus utile.
    return (besoins + besoins[:1])[:REVISIONS_MAX] if len(besoins) > 1 else besoins


def proposer(
    *,
    maintenant: datetime,
    disponibilites: list[dict[str, Any]],
    cours: list[dict[str, Any]],
    seances: list[dict[str, Any]],
    travaux: list[dict[str, Any]],
    maitrise: list[dict[str, Any]],
) -> dict[str, Any]:
    aujourd_hui = maintenant.date()
    supposes = not disponibilites
    libres = _moments_libres(
        maintenant, disponibilites or disponibilites_supposees(), cours, seances
    )
    dans_la_semaine = [s for s in seances if _jour(s["date_session"]) in libres]
    # Annulées comprises : ce que l'élève a écarté ne revient pas.
    deja = {str(s["titre"]) for s in seances}
    par_jour = Counter(_jour(s["date_session"]) for s in dans_la_semaine if s["statut"] != "annulee")
    placees: list[dict[str, Any]] = []
    sans_place: list[str] = []

    def placer(besoin: dict[str, Any], jours: list[date], duree_min: int) -> bool:
        for jour in jours:
            for a, b in libres[jour]:
                duree = min(SEANCE, b - a)
                if duree < duree_min:
                    continue
                libres[jour] = _retirer(libres[jour], a, a + duree + PAUSE)
                par_jour[jour] += 1
                placees.append(
                    besoin | {"date_session": jour, "heure_debut": _heure(a), "heure_fin": _heure(a + duree)}
                )
                return True
        return False

    # 1. Le travail à rendre, regroupé par matière et par date, avant le jour dit.
    groupes: dict[tuple[date, str], list[str]] = {}
    for travail in travaux:
        rendu = _jour(travail["a_rendre_le"])
        if not travail["fait"] and rendu > aujourd_hui:
            groupes.setdefault((rendu, str(travail["matiere"])), []).append(str(travail["travail"]).strip())
    for (rendu, matiere), textes in sorted(groupes.items())[:TRAVAUX_MAX]:
        titre = f"{matiere[:80]} : travail pour le {jour_mois(rendu)}"
        if titre in deja:
            continue
        besoin = {
            "matiere": matiere,
            "titre": titre,
            "objectif": "\n".join(textes)[:1200],
            "raison": f"À rendre le {jour_mois(rendu)}",
        }
        jours = [j for j in libres if j < rendu]
        # D'abord les jours encore légers, puis n'importe quelle place avant l'échéance.
        if not placer(besoin, [j for j in jours if par_jour[j] < PAR_JOUR], SEANCE_COURTE) and not placer(
            besoin, jours, SEANCE_COURTE
        ):
            sans_place.append(titre)

    # 2. Des révisions, une fois par semaine : pas quand la semaine a déjà ses séances.
    if not any(str(s["titre"]).endswith(" : révision") for s in dans_la_semaine):
        for besoin in _revisions(maitrise):
            titre = f"{besoin['matiere'][:80]} : révision"
            memes = [p["date_session"] for p in placees if p["matiere"] == besoin["matiere"]]
            jours = sorted(
                (j for j in libres if par_jour[j] < PAR_JOUR and all(abs((j - m).days) > 1 for m in memes)),
                key=lambda j: (par_jour[j], j),
            )
            placer(besoin | {"titre": titre}, jours, SEANCE_COURTE)

    placees.sort(key=lambda p: (p["date_session"], p["heure_debut"]))
    return {
        "date_debut": aujourd_hui,
        "date_fin": aujourd_hui + timedelta(days=JOURS - 1),
        "creneaux_supposes": supposes,
        "seances": placees,
        "sans_place": sans_place,
    }
