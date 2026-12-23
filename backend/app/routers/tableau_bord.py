"""Tableau de bord de l'établissement (0041). Calculs et règles d'accès en SQL."""
from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import BaseModel

from app.dependencies.auth import CurrentUserId, DataClient
from app.services.equipe import MESSAGES_EQUIPE
from app.services.rpc_ecole import appeler_liste

router = APIRouter(prefix="/etablissements/{etablissement_id}/tableau-de-bord", tags=["tableau-bord"])


class PeriodeTableau(BaseModel):
    rang: int
    nom: str


class ClasseTableau(BaseModel):
    classe_id: UUID
    nom: str
    niveau: str | None = None
    serie: str | None = None
    effectif: int
    a_rejoindre: int
    # Absent pour le surveillant général, qui ne voit pas les demandes d'entrée.
    demandes: int | None = None
    professeur_principal: str | None = None
    nb_professeurs: int
    nb_matieres: int
    matieres_sans_note: list[str]
    nb_notes: int
    eleves_notes: int
    sous_moyenne: int
    moyenne: float | None = None
    # Élèves dont la moyenne n'est pas définitive.
    provisoires: int = 0
    matieres_incompletes: list[str] = []


class TableauBordRead(BaseModel):
    annee: str | None = None
    periodes: list[PeriodeTableau]
    classes: list[ClasseTableau]


@router.get("", response_model=TableauBordRead, summary="Suivre les classes de l'établissement")
def lire(
    etablissement_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
    periode: Annotated[int | None, Query(ge=1, le=3)] = None,
) -> TableauBordRead:
    parametres = {"p_etablissement_id": str(etablissement_id)}
    classes = appeler_liste(
        client, "tableau_bord_etablissement", parametres | {"p_rang": periode}, MESSAGES_EQUIPE
    )
    annees = appeler_liste(client, "lister_annees_scolaires", parametres, MESSAGES_EQUIPE)
    en_cours = next((a for a in annees if a.get("statut") == "en_cours"), None)
    return TableauBordRead(
        annee=en_cours["libelle"] if en_cours else None,
        periodes=[
            PeriodeTableau(rang=rang, nom=p["nom"])
            for rang, p in enumerate(en_cours["periodes"] if en_cours else [], start=1)
        ],
        classes=[ClasseTableau.model_validate(c) for c in classes],
    )
