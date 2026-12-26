"""Proposition de semaine : le travail à rendre d'abord, puis des révisions.

Tout est calculé ici, à partir des lignes de l'élève : ni ses notes ni ses horaires ne partent
à l'IA. Rien n'est enregistré avant sa validation.
"""
from __future__ import annotations

import math
from collections import Counter
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from typing import Any
from urllib.parse import quote

from app.services.nature_matiere import est_ecrite, nature
from app.services.recommandation import methode
from app.services.ressource import est_science, normaliser

JOURS = 7
SEANCE_COURTE = 30
PAUSE = 15
TRAVAUX_MAX = 8
RETARD_MAX = 4
# Un examen proche passe avant tout ; au-delà de 30 jours il ne change rien.
EXAMEN_PROCHE = 7
_POIDS_EXAMEN = ((3, 3.0), (EXAMEN_PROCHE, 2.5), (14, 2.0), (30, 1.5))


@dataclass(frozen=True)
class Rythme:
    seance: int
    par_jour: int
    revisions: int
    matieres: int


RYTHMES = {
    "leger": Rythme(seance=30, par_jour=1, revisions=3, matieres=3),
    "normal": Rythme(seance=45, par_jour=2, revisions=5, matieres=4),
    "intense": Rythme(seance=60, par_jour=3, revisions=8, matieres=5),
}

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


def matiere_du_titre(titre: str) -> str:
    """« SVT : révision » donne « SVT »."""
    return titre.partition(" : ")[0].strip()


def dans_jours(ecart: int) -> str:
    return "demain" if ecart == 1 else f"dans {ecart} jours"


def _ajustement(seances: list[dict[str, Any]], aujourd_hui: date) -> tuple[str | None, int, int]:
    """Selon les sept derniers jours : alléger, ajouter, ou ne rien changer."""
    recentes = [
        s for s in seances if s["statut"] != "annulee" and 0 < (aujourd_hui - _jour(s["date_session"])).days <= JOURS
    ]
    faites = sum(s["statut"] == "terminee" for s in recentes)
    if len(recentes) < 3:
        return None, faites, len(recentes)
    if faites * 3 < len(recentes):
        return "allege", faites, len(recentes)
    return ("renforce" if faites == len(recentes) else None), faites, len(recentes)


def _manquees(seances: list[dict[str, Any]], aujourd_hui: date) -> dict[str, dict[str, Any]]:
    """Séances des sept derniers jours restées à faire, sauf celles reprises depuis sous le même titre."""
    trouvees: dict[str, dict[str, Any]] = {}
    for s in sorted(seances, key=lambda s: str(s["date_session"])):
        titre, retard = str(s["titre"]), (aujourd_hui - _jour(s["date_session"])).days
        if s["statut"] == "prevue" and 0 < retard <= JOURS:
            trouvees[titre] = s
        elif s["statut"] != "annulee":
            trouvees.pop(titre, None)
    return trouvees


def _revisions(
    maitrise: list[dict[str, Any]],
    examens: list[dict[str, Any]],
    aujourd_hui: date,
    rythme: Rythme,
    nombre: int,
    manquees: set[str],
) -> list[dict[str, Any]]:
    """Les matières où il reste le plus à gagner, quel que soit le niveau de l'élève."""
    # Le plus proche examen de chaque matière, et le plus proche pour toutes les matières.
    par_matiere: dict[str, dict[str, Any]] = {}
    for examen in sorted(examens, key=lambda e: _jour(e["date_examen"]), reverse=True):
        par_matiere[normaliser(str(examen.get("matiere_nom") or ""))] = examen
    general = par_matiere.pop("", None)
    connues = {normaliser(l["matiere_nom"]) for l in maitrise}
    lignes = maitrise + [
        {"matiere_nom": e["matiere_nom"], "moyenne": None, "coefficient_prochain": 1.0, "objectif": None,
         "objectif_atteint": False, "fiches_a_reviser": 0}
        for nom, e in par_matiere.items() if nom not in connues
    ]

    def ecart(examen: dict[str, Any]) -> int:
        return (_jour(examen["date_examen"]) - aujourd_hui).days

    def se_revise(ligne: dict[str, Any]) -> bool:
        """Le sport et les arts seulement avant leur épreuve ou avec des fiches. La conduite, jamais."""
        nom = ligne["matiere_nom"]
        if est_ecrite(nom):
            return True
        examen = par_matiere.get(normaliser(nom))
        prevu = examen is not None and ecart(examen) <= 30
        return nature(nom) != "conduite" and (prevu or bool(ligne["fiches_a_reviser"]))

    lignes = [l for l in lignes if se_revise(l)]

    def interet(ligne: dict[str, Any]) -> float:
        moyenne = ligne["moyenne"] if ligne["moyenne"] is not None else 10.0
        bonus = 1.0 + 0.25 * bool(ligne["fiches_a_reviser"])
        bonus += 0.25 * (ligne["objectif"] is not None and not ligne["objectif_atteint"])
        bonus += 0.25 * (ligne["matiere_nom"] in manquees)
        valeur = ligne["coefficient_prochain"] * (21 - moyenne) * bonus
        examen = par_matiere.get(normaliser(ligne["matiere_nom"]))
        if examen:
            valeur *= next((p for jours, p in _POIDS_EXAMEN if ecart(examen) <= jours), 1.0)
        return valeur

    def ordre(ligne: dict[str, Any]) -> tuple[bool, float, str]:
        examen = par_matiere.get(normaliser(ligne["matiere_nom"]))
        proche = examen is not None and ecart(examen) <= EXAMEN_PROCHE
        return (not proche, -interet(ligne), ligne["matiere_nom"].casefold())

    besoins: list[dict[str, Any]] = []
    for ligne in sorted(lignes, key=ordre)[: rythme.matieres]:
        fiches, moyenne = ligne["fiches_a_reviser"], ligne["moyenne"]
        phrases = []
        if fiches:
            phrases.append(f"Révisez {fiches} fiche{'s' if fiches > 1 else ''} de vos carnets.")
        phrases.append(methode(moyenne if moyenne is not None else 10.0, ligne["matiere_nom"]))
        examen = par_matiere.get(normaliser(ligne["matiere_nom"]))
        if examen and ecart(examen) <= 30:
            raison = f"{examen['titre']} {dans_jours(ecart(examen))}"
        elif fiches:
            raison = f"{fiches} fiche{'s' if fiches > 1 else ''} à revoir"
        elif ligne["objectif"] is not None and not ligne["objectif_atteint"]:
            raison = "Pour atteindre votre objectif"
        elif moyenne is None:
            raison = "Pour préparer le premier devoir"
        else:
            raison = "Pour gagner des points"
        besoins.append(
            {
                "matiere": ligne["matiere_nom"],
                "objectif": " ".join(phrases),
                "raison": raison,
                "lien": "/dashboard/revisions" if fiches else None,
                "avant": _jour(examen["date_examen"]) if examen else None,
                "general": general if general and ecart(general) <= 14 and not examen else None,
            }
        )
    # Les plus utiles reviennent une deuxième fois, si le rythme le permet.
    return (besoins * 2)[:nombre] if len(besoins) > 1 else besoins


def proposer(
    *,
    maintenant: datetime,
    disponibilites: list[dict[str, Any]],
    cours: list[dict[str, Any]],
    seances: list[dict[str, Any]],
    travaux: list[dict[str, Any]],
    maitrise: list[dict[str, Any]],
    examens: list[dict[str, Any]] | None = None,
    rythme: str = "normal",
) -> dict[str, Any]:
    aujourd_hui = maintenant.date()
    allure = RYTHMES[rythme]
    supposes = not disponibilites
    libres = _moments_libres(
        maintenant, disponibilites or disponibilites_supposees(), cours, seances
    )
    a_venir = [e for e in examens or [] if _jour(e["date_examen"]) > aujourd_hui]
    ajustement, faites, prevues = _ajustement(seances, aujourd_hui)
    manquees = _manquees(seances, aujourd_hui)
    dans_la_semaine = [s for s in seances if _jour(s["date_session"]) in libres]
    # Annulées comprises : ce que l'élève a écarté ne revient pas. Ce qu'il a manqué, si.
    deja = {str(s["titre"]) for s in seances} - set(manquees)
    actives = [s for s in dans_la_semaine if s["statut"] != "annulee"]
    par_jour = Counter(_jour(s["date_session"]) for s in actives)
    # Début et matière de chaque séance du jour : deux sciences ne se suivent pas.
    agenda: dict[date, list[tuple[int, str]]] = {j: [] for j in libres}
    for s in actives:
        agenda[_jour(s["date_session"])].append((_minutes(s["heure_debut"]), matiere_du_titre(str(s["titre"]))))
    pages = {normaliser(l["matiere_nom"]): l.get("carnets") or [] for l in maitrise}
    placees: list[dict[str, Any]] = []
    sans_place: list[str] = []

    def lien(matiere: str) -> str:
        carnets = pages.get(normaliser(matiere))
        return f"/dashboard/carnets/{carnets[0]['id']}" if carnets else f"/dashboard/ressources?q={quote(matiere[:80], safe='')}"

    def deux_sciences(jour: date, debut: int, matiere: str) -> bool:
        if not est_science(matiere):
            return False
        avant = max((s for s in agenda[jour] if s[0] < debut), default=None)
        apres = min((s for s in agenda[jour] if s[0] > debut), default=None)
        return any(voisine is not None and est_science(voisine[1]) for voisine in (avant, apres))

    def placer(besoin: dict[str, Any], jours: list[date], *, strict: bool = True) -> bool:
        for jour in jours:
            for a, b in libres[jour]:
                duree = min(allure.seance, b - a)
                if duree < SEANCE_COURTE or (strict and deux_sciences(jour, a, besoin["matiere"])):
                    continue
                libres[jour] = _retirer(libres[jour], a, a + duree + PAUSE)
                par_jour[jour] += 1
                agenda[jour].append((a, besoin["matiere"]))
                manquee = manquees.pop(besoin["titre"], None)
                if manquee:
                    besoin = besoin | {
                        "remplace": manquee["id"],
                        "raison": f"Prévue le {jour_mois(_jour(manquee['date_session']))}, pas faite",
                    }
                placees.append(
                    {"remplace": None}
                    | {c: v for c, v in besoin.items() if c not in ("avant", "general")}
                    | {
                        "lien": besoin.get("lien") or lien(besoin["matiere"]),
                        "date_session": jour,
                        "heure_debut": _heure(a),
                        "heure_fin": _heure(a + duree),
                    }
                )
                return True
        return False

    def placer_travail(besoin: dict[str, Any], jours: list[date]) -> bool:
        """D'abord les jours encore légers. L'échéance passe avant la règle des sciences."""
        legers = [j for j in jours if par_jour[j] < allure.par_jour]
        return any(placer(besoin, choix, strict=strict) for strict in (True, False) for choix in (legers, jours))

    # 1. Le travail à rendre, regroupé par matière et par date, avant le jour dit.
    groupes: dict[tuple[date, str], list[str]] = {}
    for travail in travaux:
        rendu = _jour(travail["a_rendre_le"])
        if not travail["fait"] and rendu != aujourd_hui:
            groupes.setdefault((rendu, str(travail["matiere"])), []).append(str(travail["travail"]).strip())
    futurs = sorted((g, t) for g, t in groupes.items() if g[0] > aujourd_hui)[:TRAVAUX_MAX]
    for (rendu, matiere), textes in futurs:
        titre = f"{matiere[:80]} : travail pour le {jour_mois(rendu)}"
        if titre in deja:
            continue
        besoin = {
            "matiere": matiere,
            "titre": titre,
            "objectif": "\n".join(textes)[:1200],
            "raison": f"À rendre le {jour_mois(rendu)}",
        }
        if not placer_travail(besoin, [j for j in libres if j < rendu]):
            sans_place.append(titre)

    # 2. Le travail dont la date est passée : une nouvelle date, le plus récent d'abord.
    retards = sorted(((g, t) for g, t in groupes.items() if g[0] < aujourd_hui), reverse=True)[:RETARD_MAX]
    for (rendu, matiere), textes in retards:
        titre = f"{matiere[:80]} : rattraper le travail du {jour_mois(rendu)}"
        # Une séance était déjà prévue pour ce travail : c'est elle qui est remplacée.
        ancienne = manquees.pop(f"{matiere[:80]} : travail pour le {jour_mois(rendu)}", None)
        if titre in deja:
            continue
        placer_travail(
            {
                "matiere": matiere,
                "titre": titre,
                "objectif": "\n".join(textes)[:1200],
                "raison": f"C’était à rendre le {jour_mois(rendu)}",
                "remplace": ancienne["id"] if ancienne else None,
            },
            list(libres),
        )

    # 3. Les séances que l'élève avait écrites lui-même et n'a pas faites.
    for titre, seance in list(manquees.items()):
        if " : révision" in titre or " : travail pour le " in titre or " : rattraper le travail " in titre:
            continue
        placer(
            {"matiere": matiere_du_titre(titre), "titre": titre, "objectif": str(seance.get("objectif") or ""),
             "raison": "", "lien": seance.get("lien")},
            sorted((j for j in libres if par_jour[j] < allure.par_jour), key=lambda j: (par_jour[j], j)),
        )

    # 4. Des révisions, une fois par semaine. Si elles sont déjà prévues, seul un examen proche en ajoute.
    prevues_semaine = {str(s["titre"]) for s in dans_la_semaine}
    completer = any(titre.endswith(" : révision") for titre in prevues_semaine)
    nombre = allure.revisions + {"allege": -2, "renforce": 1}.get(ajustement or "", 0)
    limite = aujourd_hui + timedelta(days=EXAMEN_PROCHE)
    if completer:
        concernees = {normaliser(str(e["matiere_nom"])) for e in a_venir
                      if e.get("matiere_nom") and _jour(e["date_examen"]) <= limite}
        utiles = [l for l in maitrise if normaliser(l["matiere_nom"]) in concernees]
    else:
        concernees, utiles = set(), maitrise
        # Un examen de toutes les matières dans les deux semaines : une révision de plus.
        if any(not e.get("matiere_nom") and (_jour(e["date_examen"]) - aujourd_hui).days <= 14 for e in a_venir):
            nombre += 1
    matieres_manquees = {matiere_du_titre(t) for t in manquees}
    for besoin in _revisions(utiles, a_venir, aujourd_hui, allure, max(nombre, 1), matieres_manquees):
        titre = f"{besoin['matiere'][:80]} : révision"
        if completer and (normaliser(besoin["matiere"]) not in concernees or titre in prevues_semaine):
            continue
        avant = besoin["avant"]
        proche = avant is not None and avant <= limite
        memes = [p["date_session"] for p in placees if p["matiere"] == besoin["matiere"]]
        ecart_min = 1 if proche else 2
        jours = sorted(
            (
                j for j in libres
                if par_jour[j] < allure.par_jour
                and (avant is None or j < avant)
                and all(abs((j - m).days) >= ecart_min for m in memes)
            ),
            key=lambda j: (par_jour[j], j),
        )
        besoin = besoin | {"titre": titre}
        general = besoin["general"]
        if general:
            # Un examen de toutes les matières : ses révisions d'abord avant lui, sans vider la suite de la semaine.
            jour_examen = _jour(general["date_examen"])
            raison = f"{general['titre']} {dans_jours((jour_examen - aujourd_hui).days)}"
            if placer(besoin | {"raison": raison}, [j for j in jours if j < jour_examen]):
                continue
            jours = [j for j in jours if j > jour_examen]
        placer(besoin, jours)

    placees.sort(key=lambda p: (p["date_session"], p["heure_debut"]))
    return {
        "date_debut": aujourd_hui,
        "date_fin": aujourd_hui + timedelta(days=JOURS - 1),
        "creneaux_supposes": supposes,
        "seances": placees,
        "sans_place": sans_place,
        "ajustement": ajustement,
        "seances_faites": faites,
        "seances_prevues": prevues,
    }
