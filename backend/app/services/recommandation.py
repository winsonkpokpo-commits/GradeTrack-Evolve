"""Règles déterministes de génération des recommandations."""
from __future__ import annotations

from collections import defaultdict
from typing import Any

SEUIL_MOYENNE_A_RENFORCER = 10.0


def _moyenne_ponderee(notes: list[dict[str, Any]]) -> float | None:
    coefficient_total = sum(float(note["coefficient"]) for note in notes)
    if coefficient_total <= 0:
        return None
    return sum(
        float(note["valeur"]) * float(note["coefficient"])
        for note in notes
    ) / coefficient_total


def _formater_moyenne(moyenne: float) -> str:
    return f"{moyenne:.1f}".replace(".", ",")


def construire_recommandations(
    notes: list[dict[str, Any]],
    matieres: list[dict[str, Any]],
) -> list[dict[str, str]]:
    """Construit des conseils quand une moyenne pondérée est sous 10/20."""
    moyenne_generale = _moyenne_ponderee(notes)
    if moyenne_generale is None:
        return []

    recommandations: list[dict[str, str]] = []
    if moyenne_generale < SEUIL_MOYENNE_A_RENFORCER:
        recommandations.append(
            {
                "type": "conseil",
                "titre": "Renforcer la moyenne générale",
                "contenu": (
                    "Votre moyenne générale pondérée est de "
                    f"{_formater_moyenne(moyenne_generale)}/20. "
                    "Reprenez les notions des évaluations les plus faibles "
                    "et planifiez de courtes révisions régulières."
                ),
                "priorite": "haute",
            }
        )

    notes_par_matiere: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for note in notes:
        notes_par_matiere[str(note["matiere_id"])].append(note)

    noms_matieres = {
        str(matiere["id"]): str(matiere["nom"])
        for matiere in matieres
    }
    matiere_ids = sorted(
        notes_par_matiere,
        key=lambda cle: noms_matieres.get(cle, cle).casefold(),
    )
    for matiere_id in matiere_ids:
        moyenne = _moyenne_ponderee(notes_par_matiere[matiere_id])
        if moyenne is None or moyenne >= SEUIL_MOYENNE_A_RENFORCER:
            continue

        nom_matiere = noms_matieres.get(matiere_id, "cette matière")
        recommandations.append(
            {
                "type": "conseil",
                "titre": f"Consolider {nom_matiere}",
                "contenu": (
                    f"Votre moyenne pondérée en {nom_matiere} est de "
                    f"{_formater_moyenne(moyenne)}/20. "
                    "Reprenez les notions des évaluations les plus faibles "
                    "et pratiquez régulièrement."
                ),
                "priorite": "haute",
            }
        )

    return recommandations
