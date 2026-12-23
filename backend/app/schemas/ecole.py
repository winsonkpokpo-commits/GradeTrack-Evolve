"""Schémas API du consentement scolaire et de la gestion de classe (Phase 7)."""
from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator


def _valider_email_normalise(valeur: str) -> str:
    email = valeur.strip().lower()
    if (
        email.count("@") != 1
        or email.startswith("@")
        or email.endswith("@")
        or any(caractere.isspace() for caractere in email)
    ):
        raise ValueError("Une adresse e-mail valide est requise.")
    return email


class InvitationEtablissementCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    classe_id: UUID
    email_invite: str = Field(min_length=3, max_length=320)
    expire_le: datetime

    @field_validator("email_invite")
    @classmethod
    def normaliser_email(cls, valeur: str) -> str:
        return _valider_email_normalise(valeur)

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
    serie: str | None = None
    annee_close: bool = False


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
    can_quit: bool = False


class EtablissementAdminRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    nom: str
    ville: str
    type_etablissement: str | None = None
    pays: str | None = None
    departement: str | None = None
    commune: str | None = None
    calendrier: Literal["trimestre", "semestre"] = "trimestre"
    fonction: Literal["directeur", "censeur", "surveillant"] = "directeur"


class ProfilEtablissementUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nom: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=160)]
    ville: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
    type_etablissement: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=40)]
    departement: Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)] = ""
    commune: Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)] = ""
    calendrier: Literal["trimestre", "semestre"]


class ClasseScolaireCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    etablissement_id: UUID
    nom: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    niveau: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    annee_scolaire: Annotated[str, StringConstraints(strip_whitespace=True, max_length=20)] | None = None
    serie: Annotated[str, StringConstraints(strip_whitespace=True, max_length=10)] | None = None
    # Préremplit le référentiel d'après le niveau et la série.
    appliquer_modele: bool = True


class EleveClasseRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    inscription_id: UUID
    liaison_id: UUID
    eleve_id: UUID
    nom: str | None = None
    prenom: str | None = None
    email: str
    date_debut: date | None = None


class AffectationProfesseurCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = Field(min_length=3, max_length=320)
    specialite: Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)] | None = None
    # Matières de la classe dont il saisira les notes, dès l'acceptation s'il est invité.
    matieres: list[UUID] = Field(default_factory=list, max_length=60)

    @field_validator("email")
    @classmethod
    def normaliser_email(cls, valeur: str) -> str:
        return _valider_email_normalise(valeur)


class AffectationProfesseurRead(BaseModel):
    """« affecte » : membre de l'équipe ajouté à la classe ; « invite » : invitation envoyée."""

    model_config = ConfigDict(extra="ignore")

    resultat: Literal["affecte", "invite"]
    professeur_id: UUID | None = None
    invitation_id: UUID | None = None


class InvitationProfesseurClasseRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    email_invite: str
    specialite: str | None = None
    expire_le: str
    created_at: str


class InvitationProfesseurRecueRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    etablissement_id: UUID
    etablissement_nom: str
    classe_id: UUID
    classe_nom: str
    specialite: str | None = None
    expire_le: str


class AcceptationInvitationProfesseurRead(BaseModel):
    professeur_id: UUID


class MaquetteItemCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    matiere_id: UUID
    coefficient: float = Field(default=1.0, gt=0, le=20)
    objectifs: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)] | None = None
    annee_scolaire: Annotated[str, StringConstraints(strip_whitespace=True, max_length=20)] | None = None


class MaquetteItemRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    etablissement_id: UUID
    classe_id: UUID
    matiere_id: UUID
    matiere_nom: str | None = None
    coefficient: float
    objectifs: str | None = None
    annee_scolaire: str | None = None


class TrimestreClasseCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nom: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    date_debut: date | None = None
    date_fin: date | None = None

    @model_validator(mode="after")
    def verifier_dates(self) -> TrimestreClasseCreate:
        if self.date_debut and self.date_fin and self.date_fin < self.date_debut:
            raise ValueError("La date de fin doit être postérieure ou égale à la date de début.")
        return self


class EmploiDuTempsCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    matiere_id: UUID
    jour_semaine: int = Field(ge=1, le=7)
    heure_debut: str = Field(pattern=r"^\d{2}:\d{2}(:\d{2})?$")
    heure_fin: str = Field(pattern=r"^\d{2}:\d{2}(:\d{2})?$")
    salle: Annotated[str, StringConstraints(strip_whitespace=True, max_length=60)] | None = None

    @model_validator(mode="after")
    def verifier_horaire(self) -> EmploiDuTempsCreate:
        if self.heure_debut[:5] >= self.heure_fin[:5]:
            raise ValueError("L'heure de fin doit être postérieure à l'heure de début.")
        return self


class EmploiDuTempsRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    classe_id: UUID
    matiere_id: UUID | None = None
    matiere_nom: str | None = None
    jour_semaine: int
    heure_debut: str
    heure_fin: str
    salle: str | None = None


class EmploiDuTempsEleveRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    etablissement_id: UUID
    etablissement_nom: str
    classe_id: UUID
    classe_nom: str
    matiere_id: UUID | None = None
    matiere_nom: str | None = None
    jour_semaine: int
    heure_debut: str
    heure_fin: str
    salle: str | None = None
