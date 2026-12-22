"""Schémas Pydantic de l'entité Note (autonome et officielle)."""
from __future__ import annotations

from datetime import date
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

NOTE_VALEUR_MIN = 0.0
NOTE_VALEUR_MAX = 20.0

TypeEvaluation = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=50),
]


class NoteBase(BaseModel):
    """Champs communs à la création et à la lecture d'une note."""

    model_config = ConfigDict(extra="ignore")

    matiere_id: UUID
    trimestre_id: UUID | None = None
    valeur: float = Field(..., ge=NOTE_VALEUR_MIN, le=NOTE_VALEUR_MAX)
    coefficient: float = Field(default=1.0, gt=0)
    date_evaluation: date = Field(default_factory=date.today)
    type_evaluation: TypeEvaluation = "devoir"
    commentaire: str | None = None


class NoteCreate(NoteBase):
    """Corps attendu pour POST /notes (l'élève est imposé côté serveur)."""


class NoteUpdate(BaseModel):
    """Corps attendu pour PATCH /notes/{id} — tous les champs optionnels."""

    model_config = ConfigDict(extra="ignore")

    matiere_id: UUID | None = None
    trimestre_id: UUID | None = None
    valeur: float | None = Field(default=None, ge=NOTE_VALEUR_MIN, le=NOTE_VALEUR_MAX)
    coefficient: float | None = Field(default=None, gt=0)
    date_evaluation: date | None = None
    type_evaluation: TypeEvaluation | None = None
    commentaire: str | None = None


class NoteRead(NoteBase):
    """Note telle que renvoyée par l'API (table ``public.note``)."""

    id: UUID
    eleve_id: UUID
    saisie_par_utilisateur_id: UUID | None = None


class NoteSuiviRead(NoteRead):
    """Note vue par un parent, avec les noms de sa matière et de son trimestre."""

    matiere_nom: str | None = None
    trimestre_nom: str | None = None


class NoteProvenanceRead(BaseModel):
    """Provenance d'une note officielle (inscription scolaire)."""

    model_config = ConfigDict(extra="ignore")

    note_id: UUID
    inscription_id: UUID


class NoteOfficielleCreate(NoteBase):
    """Saisie d'une note officielle par un professeur ou admin sur une inscription."""

    inscription_id: UUID


class NoteOfficielleRead(NoteRead):
    """Note officielle retournée pour une classe gérée."""

    inscription_id: UUID
