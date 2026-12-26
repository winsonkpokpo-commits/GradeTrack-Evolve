"""Bilan d'un élève (0068), pour ses parents ou pour l'école. Droits en SQL, règles dans le service."""
from __future__ import annotations

from datetime import date
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel

from app.core.errors import UpstreamError
from app.dependencies.auth import CurrentUserId, DataClient
from app.services.bilan import construire_bilan
from app.services.rpc_ecole import appeler

router = APIRouter(tags=["bilan"])

_MESSAGES = {
    "parent_link_required": "Aucun lien actif avec cet élève.",
    "classe_non_geree": "Vous n'avez pas accès à cette classe.",
    "eleve_introuvable": "Cet élève n'est plus dans la classe. Actualisez la page.",
}


class PointBilan(BaseModel):
    genre: Literal["progres", "point_fort", "assidu", "baisse", "faible", "absences", "evaluations_manquees"]
    matiere: str | None = None
    # Moyenne des notes plus anciennes, puis des deux dernières.
    avant: float | None = None
    apres: float | None = None
    moyenne: float | None = None
    nombre: int | None = None
    non_justifiees: int | None = None


class ActionBilan(BaseModel):
    genre: Literal[
        "justifier", "reprendre", "seances", "rattraper", "travaux", "envoyes", "viser", "feliciter", "carnet",
        "famille", "professeur", "soutien", "justificatifs", "rien",
        # Sport, arts et conduite.
        "bouger", "pratiquer", "dialoguer", "comprendre", "ecouter",
    ]
    matiere: str | None = None
    nombre: int | None = None
    cible: float | None = None


class BilanRead(BaseModel):
    nom: str | None = None
    prenom: str | None = None
    classe: str | None = None
    etablissement: str | None = None
    jour: date
    verdict: Literal["progres", "stable", "partage", "attention", "depart"]
    va_bien: list[PointBilan]
    attention: list[PointBilan]
    maison: list[ActionBilan]
    # Vide pour les parents.
    ecole: list[ActionBilan]


def _bilan(client: Any, eleve_id: UUID, classe_id: UUID | None) -> BilanRead:
    faits = appeler(
        client,
        "bilan_eleve",
        {"p_eleve_id": str(eleve_id), "p_classe_id": str(classe_id) if classe_id else None},
        _MESSAGES,
    )
    if not isinstance(faits, dict):
        raise UpstreamError("La RPC bilan_eleve a renvoyé un résultat inattendu.")
    return BilanRead.model_validate(construire_bilan(faits, ecole=classe_id is not None))


@router.get("/suivi/enfants/{eleve_id}/bilan", response_model=BilanRead, summary="Le bilan de mon enfant")
def bilan_enfant(eleve_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> BilanRead:
    return _bilan(client, eleve_id, None)


@router.get(
    "/classes/{classe_id}/eleves/{eleve_id}/bilan", response_model=BilanRead, summary="Le bilan d'un élève de la classe"
)
def bilan_classe(
    classe_id: UUID, eleve_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> BilanRead:
    return _bilan(client, eleve_id, classe_id)
