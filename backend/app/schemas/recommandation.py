"""Schémas API des recommandations persistées."""
from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict

TypeRecommandation = Literal["rappel", "conseil", "ressource", "alerte"]
PrioriteRecommandation = Literal["basse", "normale", "haute"]
StatutRecommandation = Literal["non_lue", "lue", "archivee"]


class RecommandationRead(BaseModel):
    """Recommandation renvoyée par l'API."""

    model_config = ConfigDict(extra="ignore")

    id: UUID
    eleve_id: UUID
    type: TypeRecommandation
    titre: str | None = None
    contenu: str
    priorite: PrioriteRecommandation = "normale"
    statut: StatutRecommandation = "non_lue"
    created_at: datetime | None = None
