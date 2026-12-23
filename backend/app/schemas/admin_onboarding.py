"""Schémas pour l'inscription et l'approbation des admins établissement."""
from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

FonctionDirection = Literal["directeur", "censeur", "surveillant"]


class CreationEtablissementAdmin(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nom: str = Field(min_length=2, max_length=160)
    ville: str = Field(min_length=2, max_length=120)
    type_etablissement: str = Field(min_length=2, max_length=40)
    nom_classe: str = Field(min_length=1, max_length=80)
    niveau_classe: str = Field(min_length=1, max_length=80)
    annee_scolaire: str | None = Field(default=None, max_length=20)
    calendrier: Literal["trimestre", "semestre"] = "trimestre"
    departement: str | None = Field(default=None, max_length=80)
    commune: str | None = Field(default=None, max_length=80)
    serie_classe: str | None = Field(default=None, max_length=10)

    @field_validator(
        "nom",
        "ville",
        "type_etablissement",
        "nom_classe",
        "niveau_classe",
        "annee_scolaire",
        "departement",
        "commune",
        "serie_classe",
    )
    @classmethod
    def nettoyer_texte(cls, valeur: str | None) -> str | None:
        return valeur.strip() if valeur is not None else None


class EtablissementAdminCree(BaseModel):
    etablissement_id: UUID
    classe_id: UUID
    referentiel_prerempli: int = 0


class EtablissementDisponible(BaseModel):
    id: UUID
    nom: str
    ville: str


class DemandeAdminScolaire(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    etablissement_id: UUID
    etablissement_nom: str
    ville: str
    statut: str
    created_at: datetime


class DemandeAdminAExaminer(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    etablissement_id: UUID
    etablissement_nom: str
    utilisateur_id: UUID
    email: str
    nom: str
    prenom: str
    created_at: datetime


class DecisionDemandeAdmin(BaseModel):
    model_config = ConfigDict(extra="forbid")

    approuver: bool
    fonction: FonctionDirection | None = None

    @model_validator(mode="after")
    def exiger_fonction(self) -> DecisionDemandeAdmin:
        if self.approuver and self.fonction is None:
            raise ValueError("Choisissez la fonction de la personne acceptée.")
        return self
