"""Schémas du Carnet : carnets, sources, passages et résultats de recherche."""
from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, field_validator


def _texte_non_vide(valeur: str) -> str:
    valeur = valeur.strip()
    if not valeur:
        raise ValueError("Ce champ est obligatoire.")
    return valeur


class CarnetCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    titre: str = Field(max_length=120)
    matiere_id: UUID | None = None
    description: str | None = Field(default=None, max_length=500)

    _titre = field_validator("titre")(_texte_non_vide)


class CarnetUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    titre: str | None = Field(default=None, max_length=120)
    matiere_id: UUID | None = None
    description: str | None = Field(default=None, max_length=500)

    @field_validator("titre")
    @classmethod
    def _titre(cls, valeur: str | None) -> str | None:
        return None if valeur is None else _texte_non_vide(valeur)


class CarnetRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    titre: str
    matiere_id: UUID | None = None
    description: str | None = None
    nb_sources: int = 0
    created_at: datetime | None = None
    updated_at: datetime | None = None


class NiveauUpdate(BaseModel):
    """null : laisser les règles décider."""

    model_config = ConfigDict(extra="forbid")

    niveau: Literal["bases", "consolider", "approfondir"] | None


class NiveauRead(BaseModel):
    niveau: Literal["bases", "consolider", "approfondir"]
    choisi: bool
    conseil: Literal["bases", "consolider", "approfondir"]
    raison: str


class SourceRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    carnet_id: UUID
    type: Literal["texte", "lien", "pdf"]
    titre: str
    url: str | None = None
    nb_caracteres: int = 0
    created_at: datetime | None = None


class CarnetDetailRead(CarnetRead):
    sources: list[SourceRead] = Field(default_factory=list)


class PassageRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    ordre: int
    texte: str


class SourceDetailRead(SourceRead):
    passages: list[PassageRead] = Field(default_factory=list)


class SourceTexteCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    titre: str = Field(max_length=200)
    contenu: str = Field(max_length=300_000)

    _titre = field_validator("titre")(_texte_non_vide)
    _contenu = field_validator("contenu")(_texte_non_vide)


class SourceLienCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    titre: str = Field(max_length=200)
    url: HttpUrl
    note: str | None = Field(default=None, max_length=20_000)

    _titre = field_validator("titre")(_texte_non_vide)


class SourceTitreUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    titre: str = Field(max_length=200)

    _titre = field_validator("titre")(_texte_non_vide)


class ResultatRechercheRead(BaseModel):
    """Un passage trouvé ; les termes reconnus sont encadrés par ⟦ et ⟧."""

    model_config = ConfigDict(extra="ignore")

    source_id: UUID
    source_titre: str
    source_type: Literal["texte", "lien", "pdf"]
    passage_id: UUID
    ordre: int
    extrait: str
    rang: float
