"""Schémas des exercices d'un cours (0060)."""
from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

NiveauTravail = Literal["bases", "consolider", "approfondir"]
NIVEAUX_TRAVAIL: tuple[NiveauTravail, ...] = ("bases", "consolider", "approfondir")

Bilan = Literal["reussi", "a_refaire"]
Verdict = Literal["juste", "presque", "faux", "absente"]


class QuestionExercice(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    enonce: str = Field(min_length=1, max_length=1500)
    # Du plus léger au plus précis ; l'écran les ouvre un par un.
    indices: list[str] = Field(default_factory=list, max_length=3)
    corrige: str = Field(min_length=1, max_length=3000)
    # Résultat final seul : c'est lui que la deuxième résolution doit retrouver.
    reponse: str = Field(min_length=1, max_length=500)
    passage_id: UUID | None = None


class ExerciceContenu(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    titre: str = Field(min_length=1, max_length=200)
    enonce: str = Field(min_length=1, max_length=4000)
    questions: list[QuestionExercice] = Field(min_length=1, max_length=8)


class ExerciceRead(ExerciceContenu):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    source_id: UUID
    niveau: NiveauTravail
    bilan: Bilan | None = None
    created_at: datetime | None = None


class ExercicesCrees(BaseModel):
    exercices: list[ExerciceRead]
    utilisations_restantes: int


class BilanUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    bilan: Bilan


class ReponseExercice(BaseModel):
    """Réponse de l'élève, écrite ou recopiée de ses photos. Elle n'est pas enregistrée."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    reponse: str = Field(min_length=1, max_length=12_000)


class RemarqueQuestion(BaseModel):
    verdict: Verdict
    remarque: str = Field(max_length=1500)


class CorrectionExercice(BaseModel):
    """Une remarque par question, dans l'ordre de l'exercice."""

    questions: list[RemarqueQuestion]
    bilan: Bilan
    utilisations_restantes: int
