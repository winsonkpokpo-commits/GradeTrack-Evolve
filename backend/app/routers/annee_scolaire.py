"""Années scolaires et passage de classe (0038), réservés à l'admin de l'établissement."""
from __future__ import annotations

from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, status
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.core.errors import UpstreamError
from app.dependencies.auth import CurrentUserId, DataClient
from app.services.rpc_ecole import appeler, appeler_liste

router = APIRouter(prefix="/etablissements/{etablissement_id}/annees", tags=["annees-scolaires"])

_MESSAGES = {
    "annee_reservee_admin": "Réservé à l'administration de l'établissement.",
    "annee_en_cours": "Une année scolaire est déjà en cours.",
    "annee_deja_creee": "Choisissez une année postérieure à celles qui existent déjà.",
    "annee_invalide": "L'année doit s'écrire sous la forme 2026-2027.",
    "annee_close": "Cette année est close : elle se consulte, mais ne se modifie plus.",
    "aucune_annee_en_cours": "Ouvrez d'abord une année scolaire.",
    "periodes_invalides": (
        "Vérifiez les dates : chaque période finit après son début, commence après la "
        "précédente et reste dans l'année scolaire."
    ),
    "periodes_nombre": "Le nombre de périodes ne change pas en cours d'année.",
    "effectif_change": (
        "La liste des élèves a changé pendant la préparation. Rien n'a été modifié : "
        "recommencez le passage avec la liste à jour."
    ),
    "destination_invalide": "Une classe de destination n'appartient pas à l'année en cours.",
}

Libelle = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^20\d{2}-20\d{2}$")]


class Periode(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nom: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    date_debut: date
    date_fin: date


Periodes = Annotated[list[Periode], Field(min_length=2, max_length=3)]


class AnneeRead(BaseModel):
    id: UUID
    libelle: str
    statut: Literal["en_cours", "close"]
    nombre_classes: int
    periodes: list[Periode]


class AnneeCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    libelle: Libelle
    periodes: Periodes


class AnneeOuverte(BaseModel):
    classes_rattachees: int


class PeriodesUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    periodes: Periodes


class ElevePassage(BaseModel):
    inscription_id: UUID
    classe_id: UUID
    nom: str | None = None
    prenom: str | None = None
    email: str


class Destination(BaseModel):
    model_config = ConfigDict(extra="forbid")

    inscription_id: UUID
    classe_id: UUID | None


class PassageCreate(AnneeCreate):
    destinations: list[Destination] = Field(max_length=10_000)


class PassageRead(BaseModel):
    classes_reconduites: int
    eleves_inscrits: int
    eleves_sans_classe: int


def _json(periodes: list[Periode]) -> list[dict]:
    return [p.model_dump(mode="json") for p in periodes]


@router.get("", response_model=list[AnneeRead], summary="Lister les années scolaires")
def lister(etablissement_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> list[AnneeRead]:
    lignes = appeler_liste(
        client, "lister_annees_scolaires", {"p_etablissement_id": str(etablissement_id)}, _MESSAGES
    )
    return [AnneeRead.model_validate(ligne) for ligne in lignes]


@router.post(
    "",
    response_model=AnneeOuverte,
    status_code=status.HTTP_201_CREATED,
    summary="Ouvrir la première année et y rattacher les classes existantes",
)
def ouvrir(
    etablissement_id: UUID, donnees: AnneeCreate, client: DataClient, current_user_id: CurrentUserId
) -> AnneeOuverte:
    nombre = appeler(
        client,
        "ouvrir_annee_scolaire",
        {
            "p_etablissement_id": str(etablissement_id),
            "p_libelle": donnees.libelle,
            "p_periodes": _json(donnees.periodes),
        },
        _MESSAGES,
    )
    return AnneeOuverte(classes_rattachees=nombre)


@router.get("/passage", response_model=list[ElevePassage], summary="Élèves à répartir au passage")
def eleves_passage(
    etablissement_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> list[ElevePassage]:
    lignes = appeler_liste(
        client, "lister_eleves_passage", {"p_etablissement_id": str(etablissement_id)}, _MESSAGES
    )
    return [ElevePassage.model_validate(ligne) for ligne in lignes]


@router.post("/passage", response_model=PassageRead, summary="Clore l'année et ouvrir la suivante")
def passer(
    etablissement_id: UUID, donnees: PassageCreate, client: DataClient, current_user_id: CurrentUserId
) -> PassageRead:
    lignes = appeler_liste(
        client,
        "passer_annee_scolaire",
        {
            "p_etablissement_id": str(etablissement_id),
            "p_libelle": donnees.libelle,
            "p_periodes": _json(donnees.periodes),
            "p_destinations": [d.model_dump(mode="json") for d in donnees.destinations],
        },
        _MESSAGES,
    )
    if len(lignes) != 1:
        raise UpstreamError("La RPC passer_annee_scolaire a renvoyé un résultat inattendu.")
    return PassageRead.model_validate(lignes[0])


@router.put(
    "/{annee_id}/periodes",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Modifier les dates des périodes de l'année en cours",
)
def modifier_periodes(
    etablissement_id: UUID,
    annee_id: UUID,
    donnees: PeriodesUpdate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    appeler(
        client,
        "modifier_periodes_annee",
        {"p_annee_id": str(annee_id), "p_periodes": _json(donnees.periodes)},
        _MESSAGES,
    )
