"""Schémas du catalogue de ressources et de son feedback."""
from __future__ import annotations

from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, HttpUrl


class RessourceRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    titre: str
    url: HttpUrl
    categorie: str | None = None
    description: str | None = None
    matiere_id: UUID | None = None
    tags: list[str] = Field(default_factory=list)
    feedback_utile: bool | None = None


class FeedbackRessourceCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    utile: bool


class FeedbackRessourceRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    ressource_id: UUID
    utile: bool
