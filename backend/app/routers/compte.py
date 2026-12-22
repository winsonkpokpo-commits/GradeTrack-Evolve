"""Suppression de son propre compte (élève ou parent), migration 0034.

Toute la suppression se fait dans la fonction SQL ``supprimer_mon_compte`` :
une seule transaction, qui retire aussi le profil et l'identifiant de
connexion. Après succès, le jeton de l'utilisateur ne correspond plus à
aucun compte ; le frontend le déconnecte.
"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Response, status
from pydantic import BaseModel, ConfigDict, Field

from app.core.errors import UpstreamError
from app.dependencies.auth import CurrentUserId, DataClient

router = APIRouter(tags=["compte"])

CONFIRMATION = "SUPPRIMER"


class SuppressionCompte(BaseModel):
    model_config = ConfigDict(extra="forbid")

    confirmation: str = Field(max_length=40)


@router.post(
    "/compte/supprimer",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Supprimer définitivement mon compte et toutes mes données",
)
def supprimer_compte(
    donnees: SuppressionCompte, client: DataClient, current_user_id: CurrentUserId
) -> Response:
    # Contrôle aussi fait en base ; ici, il évite un appel inutile.
    if donnees.confirmation.strip() != CONFIRMATION:
        raise HTTPException(status_code=422, detail=f"Tapez {CONFIRMATION} pour confirmer.")
    try:
        client.rpc("supprimer_mon_compte", {"p_confirmation": CONFIRMATION})
    except UpstreamError as exc:
        code = (exc.details or {}).get("upstream_code")
        if code == "PT403":
            raise HTTPException(
                status_code=403,
                detail=(
                    "Les comptes professeur et administrateur se suppriment par "
                    "l'établissement. Contactez l'administrateur de votre école."
                ),
            ) from exc
        if code == "PT422":
            raise HTTPException(status_code=422, detail=f"Tapez {CONFIRMATION} pour confirmer.") from exc
        raise
    return Response(status_code=status.HTTP_204_NO_CONTENT)
