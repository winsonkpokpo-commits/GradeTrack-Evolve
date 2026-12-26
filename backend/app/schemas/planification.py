"""Schémas de validation des plans, disponibilités et séances d'étude."""
from __future__ import annotations

from datetime import date, time
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


TypePeriode = Literal["journalier", "hebdomadaire", "mensuel", "semestriel", "personnalise"]
TypeRecurrence = Literal["hebdomadaire", "ponctuelle"]
StatutSeance = Literal["prevue", "terminee", "annulee"]


class PlanEtudeCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    titre: str = Field(min_length=1, max_length=120)
    type_periode: TypePeriode
    date_debut: date
    date_fin: date | None = None
    contenu: str | None = Field(default=None, max_length=5000)

    @model_validator(mode="after")
    def dates_coherentes(self) -> PlanEtudeCreate:
        if self.date_fin is not None and self.date_fin < self.date_debut:
            raise ValueError("La date de fin doit être égale ou postérieure à la date de début.")
        return self


class PlanEtudeRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    eleve_id: UUID
    titre: str
    type_periode: TypePeriode
    date_debut: date
    date_fin: date | None = None
    contenu: str | None = None
    statut: Literal["actif", "termine", "archive"]


class DisponibiliteCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type_recurrence: TypeRecurrence
    jour_semaine: int | None = Field(default=None, ge=1, le=7)
    date_disponible: date | None = None
    heure_debut: time
    heure_fin: time

    @model_validator(mode="after")
    def creneau_coherent(self) -> DisponibiliteCreate:
        if self.heure_debut >= self.heure_fin:
            raise ValueError("L'heure de fin doit être postérieure à l'heure de début.")
        if self.type_recurrence == "hebdomadaire":
            if self.jour_semaine is None or self.date_disponible is not None:
                raise ValueError("Un créneau hebdomadaire exige un jour et aucune date ponctuelle.")
        elif self.date_disponible is None or self.jour_semaine is not None:
            raise ValueError("Un créneau ponctuel exige une date et aucun jour récurrent.")
        return self


class DisponibiliteRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    eleve_id: UUID
    type_recurrence: TypeRecurrence
    jour_semaine: int | None = None
    date_disponible: date | None = None
    heure_debut: time
    heure_fin: time


class SeanceCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    titre: str = Field(min_length=1, max_length=120)
    objectif: str | None = Field(default=None, max_length=2000)
    date_session: date
    heure_debut: time
    heure_fin: time

    @model_validator(mode="after")
    def creneau_coherent(self) -> SeanceCreate:
        if self.heure_debut >= self.heure_fin:
            raise ValueError("L'heure de fin doit être postérieure à l'heure de début.")
        return self



class SeanceValidee(SeanceCreate):
    """Séance d'une semaine proposée, gardée par l'élève."""

    lien: str | None = Field(default=None, max_length=300, pattern=r"^/dashboard/[A-Za-z0-9/?=&%._~+-]+$")
    # La séance manquée dont celle-ci prend la place.
    remplace: UUID | None = None


class SeanceRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    plan_etude_id: UUID
    titre: str
    objectif: str | None = None
    date_session: date
    heure_debut: time
    heure_fin: time
    statut: StatutSeance
    lien: str | None = None


class SeanceStatutUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    statut: Literal["terminee", "annulee"]
