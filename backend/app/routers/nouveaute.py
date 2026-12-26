"""Fil de nouveautés de l'élève et de ses parents (0047 à 0049, 0066), calculé en SQL."""
from __future__ import annotations

from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, status
from pydantic import BaseModel, ConfigDict, Field

from app.core.errors import UpstreamError
from app.dependencies.auth import CurrentUserId, DataClient
from app.services.rpc_ecole import appeler

router = APIRouter(prefix="/nouveautes", tags=["nouveautes"])

_MESSAGES = {"connexion_requise": "Reconnectez-vous pour voir les nouveautés."}


class _Element(BaseModel):
    eleve_id: UUID
    prenom: str | None = None
    # Publication, dernière correction ou signalement.
    le: datetime


class NoteNouvelle(_Element):
    type: Literal["note"]
    matiere: str
    evaluation: Literal["interrogation", "devoir", "composition"]
    titre: str
    statut: Literal["note", "absent", "dispense"]
    valeur: float | None = None
    bareme: float
    corrigee: bool


class AbsenceNouvelle(_Element):
    type: Literal["absence"]
    jour: date
    justifie: bool
    absences: int
    retards: int
    matieres: list[str]


class BulletinNouveau(_Element):
    type: Literal["bulletin"]
    periode: str | None = None
    moyenne: float | None = None
    rang: int | None = None
    ex_aequo: bool | None = None


class TravailNouveau(_Element):
    type: Literal["travail"]
    matiere: str
    travail: str
    a_rendre_le: date


class QuizNouveau(_Element):
    type: Literal["quiz"]
    matiere: str
    titre: str


class CoursNouveau(_Element):
    type: Literal["cours"]
    matiere: str
    titre: str


class ExerciceNouveau(_Element):
    type: Literal["exercice"]
    matiere: str
    titre: str


class RattrapageNouveau(_Element):
    # Pour l'élève concerné seulement, jamais pour ses parents.
    type: Literal["rattrapage"]
    matiere: str
    titre: str


class AnnonceNouvelle(_Element):
    # Une seule fois pour toute la famille : sans prénom.
    type: Literal["annonce"]
    titre: str
    message: str
    etablissement: str


Nouveaute = Annotated[
    NoteNouvelle | AbsenceNouvelle | BulletinNouveau | TravailNouveau | QuizNouveau | CoursNouveau
    | ExerciceNouveau | RattrapageNouveau | AnnonceNouvelle,
    Field(discriminator="type"),
]


class FilRead(BaseModel):
    # null : première visite.
    lu_le: datetime | None = None
    # À renvoyer pour marquer ce fil comme lu.
    maintenant: datetime
    nouveautes: list[Nouveaute]


class TravauxRead(BaseModel):
    exercices: int
    quiz: int
    rattrapages: int


class LectureUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    jusqua: datetime


@router.get("", response_model=FilRead, summary="Nouveautés des 60 derniers jours")
def lire(client: DataClient, current_user_id: CurrentUserId) -> FilRead:
    resultat = appeler(client, "fil_nouveautes", {}, _MESSAGES)
    if not isinstance(resultat, dict):
        raise UpstreamError("La RPC fil_nouveautes a renvoyé un résultat inattendu.")
    return FilRead.model_validate(resultat)


@router.put("/lecture", status_code=status.HTTP_204_NO_CONTENT, summary="Marquer le fil comme lu")
def marquer_lu(donnees: LectureUpdate, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(client, "marquer_nouveautes_lues", {"p_jusqua": donnees.jusqua.isoformat()}, _MESSAGES)


@router.get("/a-faire", response_model=TravauxRead, summary="Travail des professeurs que l'élève n'a pas encore fait")
def travaux_a_faire(client: DataClient, current_user_id: CurrentUserId) -> TravauxRead:
    resultat = appeler(client, "mes_travaux_a_faire", {}, _MESSAGES)
    if not isinstance(resultat, dict):
        raise UpstreamError("La RPC mes_travaux_a_faire a renvoyé un résultat inattendu.")
    return TravauxRead.model_validate(resultat)
