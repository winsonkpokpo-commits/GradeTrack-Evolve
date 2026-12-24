"""Conseils personnels de l'élève connecté, calculés à partir de ses propres lignes (RLS)."""
from __future__ import annotations

from fastapi import APIRouter

from app.dependencies.auth import CurrentUserId, DataClient
from app.schemas.recommandation import RecommandationRead
from app.services.eleve import get_profil_eleve
from app.services.maitrise import lire_maitrise
from app.services.recommandation import construire_recommandations

router = APIRouter(prefix="/recommandations", tags=["recommandations"])


@router.get("", response_model=list[RecommandationRead], summary="Mes conseils, à jour des dernières notes")
def list_recommandations(client: DataClient, current_user_id: CurrentUserId) -> list[RecommandationRead]:
    maitrise, notes = lire_maitrise(client, str(get_profil_eleve(client, current_user_id)["id"]))
    return [RecommandationRead.model_validate(c) for c in construire_recommandations(maitrise, notes)]
