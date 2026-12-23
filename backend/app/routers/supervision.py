"""Supervision du système (0052) : des nombres seulement. Le droit est vérifié en SQL."""
from __future__ import annotations

from datetime import date, datetime
from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel

from app.core.errors import UpstreamError
from app.dependencies.auth import CurrentUserId, DataClient
from app.services.rpc_ecole import appeler

router = APIRouter(tags=["supervision"])

_MESSAGES = {"supervision_reservee": "Cette page est réservée à l'administrateur système."}


class Comptes(BaseModel):
    eleves: int
    parents: int
    professeurs: int
    directions: int


class Ecole(BaseModel):
    id: UUID
    nom: str
    ville: str | None = None
    classes: int
    professeurs: int
    eleves: int


class Semaine(BaseModel):
    debut: date
    comptes: int


class JourIA(BaseModel):
    jour: date
    demandes: int


class DemandeEcole(BaseModel):
    ecole: str
    ville: str | None = None
    nb: int
    depuis: datetime


class SupervisionRead(BaseModel):
    comptes: Comptes
    ecoles: list[Ecole]
    semaines: list[Semaine]
    ia: list[JourIA]
    demandes: list[DemandeEcole]


@router.get("/supervision", response_model=SupervisionRead, summary="Nombres de tout le système")
def supervision(client: DataClient, current_user_id: CurrentUserId) -> SupervisionRead:
    resultat = appeler(client, "supervision_systeme", {}, _MESSAGES)
    if not isinstance(resultat, dict):
        raise UpstreamError("La RPC supervision_systeme a renvoyé un résultat inattendu.")
    return SupervisionRead.model_validate(resultat)
