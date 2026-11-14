"""Schémas Pydantic de l'entité Matiere."""
from __future__ import annotations

from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class MatiereRead(BaseModel):
    """Matière globale ou personnelle."""

    model_config = ConfigDict(extra="ignore")

    id: UUID
    nom: str
    code: str | None = None
    description: str | None = None


class MatiereCreate(BaseModel):
    """Corps attendu pour créer une matière personnelle."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    nom: str = Field(min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=500)
