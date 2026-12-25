"""Schémas de la recherche dans les cours, les ressources et les encyclopédies libres."""
from __future__ import annotations

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ThemeRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    theme: str
    matiere: str
    niveaux: list[str]


class CoursTrouve(BaseModel):
    model_config = ConfigDict(extra="ignore")

    # « carnet » : un cours de l'élève ; « classe » : un document partagé par un professeur.
    origine: Literal["carnet", "classe"]
    carnet_id: UUID | None = None
    carnet_titre: str | None = None
    source_id: UUID | None = None
    passage_id: UUID | None = None
    matiere: str | None = None
    titre: str
    extrait: str | None = None


class LienTrouve(BaseModel):
    model_config = ConfigDict(extra="ignore")

    titre: str
    url: str
    theme: str | None = None
    description: str | None = None
    matieres: list[str] = Field(default_factory=list)
    niveaux: list[str] = Field(default_factory=list)


class RechercheRead(BaseModel):
    # Les mots réellement cherchés quand une faute a été corrigée.
    correction: str | None
    cours: list[CoursTrouve]
    ressources: list[LienTrouve]


class RechercheEurekaCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    demande: str = Field(min_length=3, max_length=200)


class PageConseillee(BaseModel):
    titre: str
    url: str
    site: str
    raison: str


class RechercheEurekaRead(BaseModel):
    pages: list[PageConseillee]
    restantes: int


class BlocArticle(BaseModel):
    type: Literal["titre", "sous_titre", "paragraphe", "puce", "image"]
    texte: str
    url: str | None = None


class ArticleRead(BaseModel):
    titre: str
    site: str
    url: str
    blocs: list[BlocArticle]
