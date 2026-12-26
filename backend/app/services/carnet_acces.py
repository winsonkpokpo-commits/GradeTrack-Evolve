"""Accès aux carnets partagé par les routers (0028, 0029)."""
from __future__ import annotations

from typing import Any, NoReturn
from uuid import UUID

from fastapi import HTTPException

from app.core.errors import UpstreamError
from app.db.rest_client import SupabaseRestClient

_CARNET_COLUMNS = "id,titre,matiere_id,description,created_at,updated_at"

MESSAGES_LIMITES = {
    "carnet_limit_reached": "Vous avez atteint la limite de 30 carnets.",
    "source_limit_reached": "Ce carnet contient déjà 50 sources, la limite.",
    "source_too_large": "Cette source dépasse 300 000 caractères.",
    "storage_limit_reached": "L'espace de vos carnets est plein (2 000 000 caractères).",
    "examen_limit_reached": "Vous avez déjà noté 40 examens, la limite.",
    "source_passages_invalid": "Cette page est trop longue pour un carnet.",
    "carnet_matiere_invalid": "Cette matière n'existe pas ou ne vous appartient pas.",
    "source_empty": "Cette source ne contient aucun texte.",
    "fiche_limit_reached": "Ce carnet contient déjà 500 fiches, la limite.",
    "fiche_total_limit_reached": "Vous avez atteint la limite de 3 000 fiches.",
    "question_limit_reached": "Ce carnet contient déjà 300 questions, la limite.",
    "exercice_limit_reached": "Ce cours contient déjà 30 exercices, la limite. Supprimez-en un pour continuer.",
    "exercice_total_limit_reached": "Vous avez atteint la limite de 300 exercices.",
}


def traduire_erreur(exc: UpstreamError) -> NoReturn:
    """Erreurs métier de 0028 (PT404, PT413, PT422) -> réponses HTTP lisibles."""
    details = exc.details or {}
    code = details.get("upstream_code")
    detail = details.get("upstream_details")
    if code == "23503":
        # Clé étrangère composite : passage d'un autre élève ou supprimé.
        raise HTTPException(status_code=422, detail="Ce passage n'existe plus dans vos sources.") from exc
    if code == "PT404":
        raise HTTPException(status_code=404, detail="Carnet introuvable.") from exc
    if code in {"PT413", "PT422"} and detail in MESSAGES_LIMITES:
        statut = 413 if code == "PT413" else 422
        raise HTTPException(status_code=statut, detail=MESSAGES_LIMITES[detail]) from exc
    raise exc


def carnet_ou_404(client: SupabaseRestClient, carnet_id: UUID, eleve_id: str) -> dict[str, Any]:
    carnet = client.select_one(
        "carnet",
        columns=_CARNET_COLUMNS,
        filters={"id": str(carnet_id), "eleve_id": eleve_id},
    )
    if carnet is None:
        raise HTTPException(status_code=404, detail="Carnet introuvable.")
    return carnet


