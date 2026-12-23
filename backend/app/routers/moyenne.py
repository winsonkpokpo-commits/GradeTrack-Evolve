"""Moyennes officielles d'une classe (0044). Règle de calcul et accès en SQL."""
from __future__ import annotations

from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import BaseModel

from app.core.errors import UpstreamError
from app.dependencies.auth import CurrentUserId, DataClient
from app.services.rpc_ecole import appeler

router = APIRouter(prefix="/classes/{classe_id}/moyennes", tags=["moyennes"])

_MESSAGES = {"classe_non_geree": "Vous n'avez pas accès aux moyennes de cette classe."}

# provisoire : valeur non définitive ; incomplete : pas de valeur ; dispense : rien à compter.
Etat = Literal["complete", "provisoire", "incomplete", "dispense"]


class PeriodeMoyennes(BaseModel):
    rang: int
    trimestre_id: UUID
    nom: str
    date_debut: date | None = None
    date_fin: date | None = None


class MatiereMoyennes(BaseModel):
    matiere_id: UUID
    nom: str
    coefficient: float
    moyenne: float | None = None
    min: float | None = None
    max: float | None = None
    nb_eleves: int
    nb_sous_moyenne: int


class MoyenneMatiere(BaseModel):
    matiere_id: UUID
    interrogations: float | None = None
    devoirs: list[float]
    composition: float | None = None
    moyenne: float | None = None
    rang: int | None = None
    ex_aequo: bool
    etat: Etat


class MoyenneEleve(BaseModel):
    eleve_id: UUID
    nom: str | None = None
    prenom: str | None = None
    moyenne: float | None = None
    rang: int | None = None
    ex_aequo: bool
    etat: Etat
    matieres: list[MoyenneMatiere]


class AnomalieMoyenne(BaseModel):
    rang: int
    matiere_id: UUID
    matiere: str
    # « note » : la conduite n'a besoin que d'une seule note (0045).
    manque: list[Literal["interrogation", "devoir", "composition", "note"]]
    eleves_sans_saisie: int


class MoyennesClasseRead(BaseModel):
    calendrier: Literal["trimestre", "semestre"]
    periodes: list[PeriodeMoyennes]
    matieres: list[MatiereMoyennes]
    # Dans l'ordre du classement, puis les élèves sans moyenne.
    eleves: list[MoyenneEleve]
    anomalies: list[AnomalieMoyenne]
    # Notes saisies avant les évaluations : sans type, elles ne comptent pas.
    notes_isolees: int


@router.get("", response_model=MoyennesClasseRead, summary="Lire les moyennes officielles d'une classe")
def lire(
    classe_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
    periode: Annotated[int | None, Query(ge=1, le=3)] = None,
) -> MoyennesClasseRead:
    resultat = appeler(
        client, "moyennes_classe", {"p_classe_id": str(classe_id), "p_rang": periode}, _MESSAGES
    )
    if not isinstance(resultat, dict):
        raise UpstreamError("La RPC moyennes_classe a renvoyé un résultat inattendu.")
    return MoyennesClasseRead.model_validate(resultat)
