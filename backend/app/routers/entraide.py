"""Entraide de la classe (0069). Droits, limites et masquage en SQL."""
from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, status
from pydantic import BaseModel, ConfigDict, Field

from app.core.errors import UpstreamError
from app.dependencies.auth import CurrentUserId, DataClient
from app.services.rpc_ecole import appeler

router = APIRouter(prefix="/entraide", tags=["entraide"])

_MESSAGES = {
    "entraide_non_autorisee": "L'entraide est réservée aux élèves et aux professeurs de la classe.",
    "entraide_introuvable": "Ce message n'est plus là. Actualisez la page.",
    "entraide_invalide": "Écrivez un message de 1 000 caractères au plus.",
    "entraide_questions_limite": "Vous avez posé 5 questions en un jour. Réessayez demain.",
    "entraide_reponses_limite": "Vous avez écrit 30 réponses en un jour. Réessayez demain.",
    "entraide_signalements_limite": "Vous avez signalé 5 messages en un jour. Parlez-en à un professeur.",
    "entraide_auteur_seul": "Seul l'élève qui a posé la question peut dire ce qui l'a aidé.",
    "entraide_professeur_seul": "Seul le professeur de la matière peut confirmer une réponse.",
    "annee_close": "L'année scolaire de cette classe est close.",
}

Etat = Literal["visible", "verification", "retire"]


class _Message(BaseModel):
    id: UUID
    texte: str
    le: datetime
    auteur: str | None = None
    du_personnel: bool
    de_moi: bool
    etat: Etat


class ReponseRead(_Message):
    utile: bool
    confirmee: bool
    nouvelle: bool


class QuestionRead(_Message):
    classe_id: UUID
    matiere: str
    peut_confirmer: bool
    reponses: list[ReponseRead]


class MatiereEntraide(BaseModel):
    id: UUID
    nom: str


class ClasseEntraide(BaseModel):
    id: UUID
    nom: str
    ouverte: bool
    matieres: list[MatiereEntraide]


class EntraideRead(BaseModel):
    adulte: bool
    classes: list[ClasseEntraide]
    questions: list[QuestionRead]


class ResumeRead(BaseModel):
    ouverte: bool
    nouvelles_reponses: int
    attendent: int
    # Messages signalés à vérifier, par classe.
    a_verifier: dict[UUID, int]


class _Saisie(BaseModel):
    model_config = ConfigDict(extra="forbid")


class QuestionSaisie(_Saisie):
    classe_id: UUID
    matiere_id: UUID
    texte: str = Field(min_length=1, max_length=1500)


class ReponseSaisie(_Saisie):
    texte: str = Field(min_length=1, max_length=1500)


class Marque(_Saisie):
    oui: bool


class CreationRead(BaseModel):
    id: UUID


@router.get("", response_model=EntraideRead, summary="Questions et réponses de la classe")
def lire(client: DataClient, current_user_id: CurrentUserId, classe_id: UUID | None = None) -> EntraideRead:
    resultat = appeler(client, "lire_entraide", {"p_classe_id": str(classe_id) if classe_id else None}, _MESSAGES)
    if not isinstance(resultat, dict):
        raise UpstreamError("La RPC lire_entraide a renvoyé un résultat inattendu.")
    return EntraideRead.model_validate(resultat)


@router.get("/resume", response_model=ResumeRead, summary="Nouvelles réponses et questions en attente")
def resumer(client: DataClient, current_user_id: CurrentUserId) -> ResumeRead:
    resultat = appeler(client, "resume_entraide", {}, _MESSAGES)
    if not isinstance(resultat, dict):
        raise UpstreamError("La RPC resume_entraide a renvoyé un résultat inattendu.")
    return ResumeRead.model_validate(resultat)


@router.post("/questions", response_model=CreationRead, status_code=status.HTTP_201_CREATED, summary="Poser une question")
def demander(donnees: QuestionSaisie, client: DataClient, current_user_id: CurrentUserId) -> CreationRead:
    saisie = donnees.model_dump(mode="json")
    return CreationRead(id=appeler(client, "demander_entraide", {f"p_{k}": v for k, v in saisie.items()}, _MESSAGES))


@router.post(
    "/questions/{question_id}/reponses", response_model=CreationRead, status_code=status.HTTP_201_CREATED,
    summary="Répondre à une question",
)
def repondre(
    question_id: UUID, donnees: ReponseSaisie, client: DataClient, current_user_id: CurrentUserId
) -> CreationRead:
    parametres = {"p_question_id": str(question_id), "p_texte": donnees.texte}
    return CreationRead(id=appeler(client, "repondre_entraide", parametres, _MESSAGES))


@router.put("/messages/{message_id}/utile", status_code=status.HTTP_204_NO_CONTENT, summary="Cette réponse m'a aidé")
def marquer_utile(message_id: UUID, donnees: Marque, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(client, "marquer_reponse_utile", {"p_reponse_id": str(message_id), "p_utile": donnees.oui}, _MESSAGES)


@router.put("/messages/{message_id}/confirmation", status_code=status.HTTP_204_NO_CONTENT, summary="Confirmer une réponse")
def confirmer(message_id: UUID, donnees: Marque, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(client, "confirmer_reponse", {"p_reponse_id": str(message_id), "p_confirmee": donnees.oui}, _MESSAGES)


@router.post("/messages/{message_id}/signalement", status_code=status.HTTP_204_NO_CONTENT, summary="Signaler un message")
def signaler(message_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(client, "signaler_entraide", {"p_message_id": str(message_id)}, _MESSAGES)


@router.post("/messages/{message_id}/retrait", status_code=status.HTTP_204_NO_CONTENT, summary="Retirer un message")
def retirer(message_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(client, "retirer_entraide", {"p_message_id": str(message_id)}, _MESSAGES)


@router.post("/messages/{message_id}/maintien", status_code=status.HTTP_204_NO_CONTENT, summary="Garder un message signalé")
def garder(message_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(client, "garder_entraide", {"p_message_id": str(message_id)}, _MESSAGES)
