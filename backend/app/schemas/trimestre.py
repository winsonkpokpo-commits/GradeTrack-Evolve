"""Schémas Pydantic des périodes de classe et périodes personnelles.

Les périodes personnelles sont rattachées à un élève ; les périodes de
classe restent gérées par l'établissement.
"""
from __future__ import annotations

from datetime import date
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class TrimestreRead(BaseModel):
    """Période d'un élève ou d'une classe (table ``public.trimestre``)."""

    model_config = ConfigDict(extra="ignore")

    id: UUID
    classe_id: UUID | None = None
    nom: str
    date_debut: date | None = None
    date_fin: date | None = None


class TrimestreCreate(BaseModel):
    """Corps attendu pour créer une période personnelle."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    nom: str = Field(min_length=1, max_length=80)
    date_debut: date | None = None
    date_fin: date | None = None

    @model_validator(mode="after")
    def dates_coherentes(self) -> TrimestreCreate:
        if (
            self.date_debut is not None
            and self.date_fin is not None
            and self.date_debut > self.date_fin
        ):
            raise ValueError("La date de début doit précéder ou égaler la date de fin.")
        return self
