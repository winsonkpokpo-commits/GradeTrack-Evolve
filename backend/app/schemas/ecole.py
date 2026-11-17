"""Schémas API du consentement scolaire."""
from __future__ import annotations

from datetime import datetime, timezone
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


class InvitationEtablissementCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    classe_id: UUID
    email_invite: str = Field(min_length=3, max_length=320)
    expire_le: datetime

    @field_validator("email_invite")
    @classmethod
    def normaliser_email(cls, valeur: str) -> str:
        email = valeur.strip().lower()
        if (
            email.count("@") != 1
            or email.startswith("@")
            or email.endswith("@")
            or any(caractere.isspace() for caractere in email)
        ):
            raise ValueError("Une adresse e-mail valide est requise.")
        return email

    @field_validator("expire_le")
    @classmethod
    def verifier_expiration_futur(cls, valeur: datetime) -> datetime:
        if valeur.tzinfo is None or valeur.utcoffset() is None:
            raise ValueError("La date d'expiration doit inclure un fuseau horaire.")
        if valeur <= datetime.now(timezone.utc):
            raise ValueError("La date d'expiration doit être dans le futur.")
        return valeur


class InvitationEtablissementRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    etablissement_id: UUID
    classe_id: UUID
    email_invite: str
    statut: str
    expire_le: datetime
    created_at: datetime


class InvitationScolaireDetailsRead(InvitationEtablissementRead):
    etablissement_nom: str
    classe_nom: str


class ClasseScolaireRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    etablissement_id: UUID
    etablissement_nom: str
    nom: str
    niveau: str
    annee_scolaire: str | None = None


class AcceptationInvitationRead(BaseModel):
    inscription_id: UUID


class LiaisonScolaireDetailsRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    etablissement_id: UUID
    etablissement_nom: str
    eleve_id: UUID
    eleve_nom: str | None = None
    eleve_prenom: str | None = None
    classe_id: UUID | None = None
    classe_nom: str | None = None
    statut: str
    date_debut: str | None = None
    can_revoke: bool = False
