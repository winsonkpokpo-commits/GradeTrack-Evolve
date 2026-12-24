"""Maîtrise par matière : moyenne, objectif, note nécessaire et révisions.

Tout est calculé à partir des lignes que l'élève peut lire (RLS) : notes,
objectifs, carnets liés à une matière, fiches et scores de quiz.
"""
from __future__ import annotations

import math
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from typing import Any

from app.db.rest_client import SupabaseRestClient

# Le Bénin est à UTC+1 toute l'année (pas d'heure d'été).
_HEURE_BENIN = timezone(timedelta(hours=1))
BOITE_MAITRISEE = 4


def date_benin(maintenant: datetime | None = None) -> date:
    return (maintenant or datetime.now(timezone.utc)).astimezone(_HEURE_BENIN).date()


def moyenne_ponderee(notes: list[dict[str, Any]]) -> float | None:
    total = sum(float(n["coefficient"]) for n in notes)
    if total <= 0:
        return None
    return sum(float(n["valeur"]) * float(n["coefficient"]) for n in notes) / total


def coefficient_habituel(notes: list[dict[str, Any]]) -> float:
    """Coefficient le plus fréquent de la matière (1 sans note)."""
    if not notes:
        return 1.0
    compte = Counter(float(n["coefficient"]) for n in notes)
    # Le plus fréquent ; à égalité, le plus petit (estimation prudente).
    return min(compte, key=lambda c: (-compte[c], c))


def note_necessaire(notes: list[dict[str, Any]], objectif: float, coefficient: float) -> float:
    """Note minimale au prochain devoir (coef ``coefficient``) pour atteindre
    ``objectif`` de moyenne, arrondie au demi-point supérieur.

    Peut dépasser 20 (objectif hors de portée en un devoir) ou être ≤ 0
    (objectif déjà assuré).
    """
    points = sum(float(n["valeur"]) * float(n["coefficient"]) for n in notes)
    coefficients = sum(float(n["coefficient"]) for n in notes)
    brute = (objectif * (coefficients + coefficient) - points) / coefficient
    return math.ceil(round(brute, 6) * 2) / 2


def lire_maitrise(
    client: SupabaseRestClient, eleve_id: str
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Maîtrise de l'élève et les notes dont elle vient."""
    filtre = {"eleve_id": eleve_id}
    lectures: dict[str, tuple[str, str, dict[str, str] | None]] = {
        "matieres": ("matiere", "id,nom", None),
        "notes": ("note", "matiere_id,valeur,coefficient,date_evaluation", filtre),
        "objectifs": ("objectif_matiere", "matiere_id,moyenne_visee", filtre),
        "carnets": ("carnet", "id,titre,matiere_id", filtre),
        "fiches": ("fiche", "carnet_id,boite,prochaine_revision", filtre),
        "tentatives": ("tentative_quiz", "carnet_id,nb_questions,nb_correctes,created_at", filtre),
    }
    # Lectures indépendantes : ensemble, elles durent le temps de la plus longue.
    with ThreadPoolExecutor(max_workers=len(lectures)) as executeur:
        futurs = {
            cle: executeur.submit(client.select_many, table, columns=colonnes, filters=filtres)
            for cle, (table, colonnes, filtres) in lectures.items()
        }
        lignes = {cle: futur.result() for cle, futur in futurs.items()}
    return construire_maitrise(**lignes, aujourd_hui=date_benin()), lignes["notes"]


def construire_maitrise(
    *,
    matieres: list[dict[str, Any]],
    notes: list[dict[str, Any]],
    objectifs: list[dict[str, Any]],
    carnets: list[dict[str, Any]],
    fiches: list[dict[str, Any]],
    tentatives: list[dict[str, Any]],
    aujourd_hui: date,
) -> list[dict[str, Any]]:
    noms = {str(m["id"]): str(m["nom"]) for m in matieres}
    notes_par_matiere: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for note in notes:
        notes_par_matiere[str(note["matiere_id"])].append(note)
    objectif_par_matiere = {str(o["matiere_id"]): float(o["moyenne_visee"]) for o in objectifs}

    carnets_par_matiere: dict[str, list[dict[str, Any]]] = defaultdict(list)
    matiere_du_carnet: dict[str, str] = {}
    for carnet in carnets:
        if carnet.get("matiere_id"):
            carnets_par_matiere[str(carnet["matiere_id"])].append(carnet)
            matiere_du_carnet[str(carnet["id"])] = str(carnet["matiere_id"])

    fiches_par_matiere: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for fiche in fiches:
        matiere_id = matiere_du_carnet.get(str(fiche["carnet_id"]))
        if matiere_id:
            fiches_par_matiere[matiere_id].append(fiche)

    dernier_quiz: dict[str, dict[str, Any]] = {}
    for tentative in sorted(tentatives, key=lambda t: str(t.get("created_at") or "")):
        matiere_id = matiere_du_carnet.get(str(tentative["carnet_id"]))
        if matiere_id:
            dernier_quiz[matiere_id] = tentative

    resultat: list[dict[str, Any]] = []
    concernees = set(notes_par_matiere) | set(objectif_par_matiere) | set(carnets_par_matiere)
    for matiere_id in concernees:
        if matiere_id not in noms:
            continue
        notes_m = notes_par_matiere.get(matiere_id, [])
        moyenne = moyenne_ponderee(notes_m)
        coefficient = coefficient_habituel(notes_m)
        objectif = objectif_par_matiere.get(matiere_id)
        necessaire = note_necessaire(notes_m, objectif, coefficient) if objectif is not None else None
        fiches_m = fiches_par_matiere.get(matiere_id, [])
        quiz = dernier_quiz.get(matiere_id)
        resultat.append(
            {
                "matiere_id": matiere_id,
                "matiere_nom": noms[matiere_id],
                "moyenne": round(moyenne, 2) if moyenne is not None else None,
                "nb_notes": len(notes_m),
                "coefficient_prochain": coefficient,
                "objectif": objectif,
                "note_necessaire": necessaire,
                "objectif_atteint": objectif is not None and moyenne is not None and moyenne >= objectif,
                "fiches_total": len(fiches_m),
                "fiches_maitrisees": sum(1 for f in fiches_m if int(f["boite"]) >= BOITE_MAITRISEE),
                "fiches_a_reviser": sum(
                    1 for f in fiches_m if date.fromisoformat(str(f["prochaine_revision"])) <= aujourd_hui
                ),
                "dernier_quiz": (
                    {"nb_correctes": int(quiz["nb_correctes"]), "nb_questions": int(quiz["nb_questions"])}
                    if quiz else None
                ),
                "carnets": [
                    {"id": str(c["id"]), "titre": str(c["titre"])}
                    for c in sorted(carnets_par_matiere.get(matiere_id, []), key=lambda c: str(c["titre"]).casefold())
                ],
            }
        )

    def priorite(ligne: dict[str, Any]) -> tuple[int, float, str]:
        # D'abord les objectifs non atteints, puis les moyennes les plus faibles.
        en_retard = ligne["objectif"] is not None and not ligne["objectif_atteint"]
        moyenne = ligne["moyenne"] if ligne["moyenne"] is not None else 21.0
        return (0 if en_retard else 1, moyenne, ligne["matiere_nom"].casefold())

    return sorted(resultat, key=priorite)
