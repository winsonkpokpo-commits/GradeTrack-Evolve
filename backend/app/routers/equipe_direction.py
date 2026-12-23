"""Équipe de direction d'un établissement (0040). Règles d'accès dans les fonctions SQL."""
from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, status
from pydantic import BaseModel, ConfigDict

from app.dependencies.auth import CurrentUserId, DataClient
from app.schemas.admin_onboarding import FonctionDirection
from app.services.equipe import MESSAGES_EQUIPE
from app.services.rpc_ecole import appeler, appeler_liste

router = APIRouter(prefix="/etablissements/{etablissement_id}/equipe", tags=["equipe-direction"])


class MembreDirection(BaseModel):
    utilisateur_id: UUID
    nom: str | None = None
    prenom: str | None = None
    email: str | None = None
    fonction: FonctionDirection
    est_createur: bool
    est_moi: bool


class FonctionUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    fonction: FonctionDirection


@router.get("", response_model=list[MembreDirection], summary="Lister l'équipe de direction")
def lister(
    etablissement_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> list[MembreDirection]:
    lignes = appeler_liste(
        client,
        "lister_equipe_direction",
        {"p_etablissement_id": str(etablissement_id)},
        MESSAGES_EQUIPE,
    )
    return [MembreDirection.model_validate(ligne) for ligne in lignes]


def _modifier(
    client: DataClient, etablissement_id: UUID, utilisateur_id: UUID, fonction: str | None
) -> None:
    appeler(
        client,
        "modifier_membre_direction",
        {
            "p_etablissement_id": str(etablissement_id),
            "p_utilisateur_id": str(utilisateur_id),
            "p_fonction": fonction,
        },
        MESSAGES_EQUIPE,
    )


@router.put(
    "/{utilisateur_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Changer la fonction d'un membre",
)
def changer_fonction(
    etablissement_id: UUID,
    utilisateur_id: UUID,
    donnees: FonctionUpdate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    _modifier(client, etablissement_id, utilisateur_id, donnees.fonction)


@router.delete(
    "/{utilisateur_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Retirer un membre de l'équipe",
)
def retirer(
    etablissement_id: UUID,
    utilisateur_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    _modifier(client, etablissement_id, utilisateur_id, None)
