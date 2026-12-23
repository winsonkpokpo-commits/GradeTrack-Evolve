"""Messagerie professeur-parent et signalements (0050). Droits et limites en SQL."""
from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from fastapi import APIRouter, status
from pydantic import BaseModel, ConfigDict, Field

from app.core.errors import UpstreamError
from app.db.rest_client import SupabaseRestClient
from app.dependencies.auth import CurrentUserId, DataClient
from app.services.rpc_ecole import appeler, appeler_liste

router = APIRouter(tags=["messagerie"])

_MESSAGES = {
    "conversation_introuvable": "Cette conversation n'est plus accessible. Actualisez la page.",
    "echange_non_autorise": "Vous ne pouvez plus écrire à cette personne au sujet de cet élève.",
    "message_invalide": "Écrivez un message de 1 000 caractères au plus.",
    "messages_limite": "Vous avez envoyé 30 messages en un jour dans cette conversation. Réessayez demain.",
    "message_introuvable": "Ce message ne peut pas être signalé. Actualisez la page.",
    "signalement_introuvable": "Ce signalement n'existe plus. Actualisez la page.",
}


class DernierMessage(BaseModel):
    texte: str
    le: datetime
    de_moi: bool


class ConversationRead(BaseModel):
    # null : aucun message échangé encore.
    id: UUID | None = None
    eleve_id: UUID
    eleve_nom: str | None = None
    eleve_prenom: str | None = None
    classe: str | None = None
    je_suis_professeur: bool
    interlocuteur_id: UUID
    nom: str | None = None
    prenom: str | None = None
    lien: str | None = None
    matieres: list[str]
    # False : lecture seule.
    ouverte: bool
    non_lus: int
    dernier: DernierMessage | None = None


class MessageRead(BaseModel):
    id: UUID
    texte: str
    le: datetime
    de_moi: bool
    signale: bool


class MessageSaisie(BaseModel):
    model_config = ConfigDict(extra="forbid")

    eleve_id: UUID
    interlocuteur_id: UUID
    texte: str = Field(min_length=1, max_length=1500)


class EnvoiRead(BaseModel):
    conversation_id: UUID


class NonLusRead(BaseModel):
    non_lus: int


class MessageAvant(BaseModel):
    texte: str
    du_professeur: bool


class SignalementRead(BaseModel):
    id: UUID
    etablissement: str
    texte: str
    le: datetime
    du_professeur: bool
    signale_le: datetime
    traite_le: datetime | None = None
    eleve: str | None = None
    parent: str | None = None
    professeur: str | None = None
    avant: list[MessageAvant]


def _lignes(client: SupabaseRestClient, nom: str, parametres: dict[str, Any]) -> list[dict[str, Any]]:
    return appeler_liste(client, nom, parametres, _MESSAGES)


@router.get("/conversations", response_model=list[ConversationRead], summary="Conversations et contacts")
def lister(client: DataClient, current_user_id: CurrentUserId) -> list[ConversationRead]:
    return [ConversationRead.model_validate(x) for x in _lignes(client, "mes_conversations", {})]


@router.get("/conversations/non-lus", response_model=NonLusRead, summary="Nombre de messages non lus")
def non_lus(client: DataClient, current_user_id: CurrentUserId) -> NonLusRead:
    nombre = appeler(client, "messages_non_lus", {}, _MESSAGES)
    if not isinstance(nombre, int):
        raise UpstreamError("La RPC messages_non_lus a renvoyé un résultat inattendu.")
    return NonLusRead(non_lus=nombre)


@router.get(
    "/conversations/{conversation_id}", response_model=list[MessageRead], summary="Lire (et marquer lue) une conversation"
)
def lire(conversation_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> list[MessageRead]:
    lignes = _lignes(client, "lire_conversation", {"p_conversation_id": str(conversation_id)})
    return [MessageRead.model_validate(x) for x in lignes]


@router.post(
    "/messages", response_model=EnvoiRead, status_code=status.HTTP_201_CREATED, summary="Envoyer un message"
)
def envoyer(donnees: MessageSaisie, client: DataClient, current_user_id: CurrentUserId) -> EnvoiRead:
    saisie = donnees.model_dump(mode="json")
    return EnvoiRead(
        conversation_id=appeler(client, "envoyer_message", {f"p_{k}": v for k, v in saisie.items()}, _MESSAGES)
    )


@router.post(
    "/messages/{message_id}/signalement", status_code=status.HTTP_204_NO_CONTENT, summary="Signaler un message reçu"
)
def signaler(message_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(client, "signaler_message", {"p_message_id": str(message_id)}, _MESSAGES)


@router.get("/signalements", response_model=list[SignalementRead], summary="Messages signalés à la direction")
def lister_signalements(client: DataClient, current_user_id: CurrentUserId) -> list[SignalementRead]:
    return [SignalementRead.model_validate(x) for x in _lignes(client, "lister_signalements", {})]


@router.post(
    "/signalements/{message_id}/traitement", status_code=status.HTTP_204_NO_CONTENT, summary="Marquer traité"
)
def traiter(message_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(client, "traiter_signalement", {"p_message_id": str(message_id)}, _MESSAGES)
