"""Schémas de la maîtrise par matière et des objectifs (AI-5)."""
from __future__ import annotations

from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ObjectifUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    moyenne_visee: float = Field(ge=0, le=20)


class ObjectifRead(BaseModel):
    matiere_id: UUID
    moyenne_visee: float


class CarnetLie(BaseModel):
    id: UUID
    titre: str


class DernierQuiz(BaseModel):
    nb_correctes: int
    nb_questions: int


class MaitriseMatiereRead(BaseModel):
    """État d'une matière : moyenne, objectif et révisions de ses carnets.

    ``note_necessaire`` : note minimale au prochain devoir de coefficient
    ``coefficient_prochain`` ; au-dessus de 20, l'objectif n'est pas
    atteignable en un seul devoir ; à 0 ou moins, il est déjà assuré.
    """

    matiere_id: UUID
    matiere_nom: str
    moyenne: float | None
    nb_notes: int
    coefficient_prochain: float
    objectif: float | None
    note_necessaire: float | None
    objectif_atteint: bool
    fiches_total: int
    fiches_maitrisees: int
    fiches_a_reviser: int
    dernier_quiz: DernierQuiz | None
    carnets: list[CarnetLie]
