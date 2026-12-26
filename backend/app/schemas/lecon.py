"""Schémas de la leçon pas à pas (0067)."""
from __future__ import annotations

from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.exercice import NiveauTravail


class EtapeLecon(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    titre: str = Field(min_length=1, max_length=120)
    rappel: str = Field(min_length=1, max_length=1500)
    exemple: str = Field(min_length=1, max_length=2000)
    enonce: str = Field(min_length=1, max_length=500)
    choix: list[str] = Field(min_length=2, max_length=5)
    # Numéro du bon choix, à partir de 1 : l'écran corrige tout de suite.
    bonne: int = Field(ge=1, le=5)
    explication: str = Field(min_length=1, max_length=1000)


class LeconContenu(BaseModel):
    """Leçon telle qu'enregistrée dans ``carnet_lecon``."""

    niveau: NiveauTravail
    etapes: list[EtapeLecon] = Field(min_length=1, max_length=10)
    partiel: bool = False
    # Étapes réussies du premier coup ; null : pas encore faite. Une nouvelle leçon repart de null.
    bonnes: int | None = None


class LeconRead(LeconContenu):
    source_id: UUID


class ResultatLecon(BaseModel):
    model_config = ConfigDict(extra="forbid")

    bonnes: int = Field(ge=0, le=10)
