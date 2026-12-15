"""Routes lecture seule Phase 8 pour les comptes Parent."""
from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import APIRouter

from app.core.errors import ForbiddenError
from app.dependencies.auth import CurrentUserId, DataClient
from app.schemas.note import NoteRead

router = APIRouter(prefix="/suivi", tags=["suivi-parent"])


def _verifier_parent(client: DataClient, utilisateur_id: str) -> None:
    utilisateur = client.select_one(
        "utilisateur",
        columns="id,role",
        filters={"id": utilisateur_id},
    )
    if utilisateur is None or utilisateur.get("role") != "parent":
        raise ForbiddenError("Cette interface est reservee aux comptes Parent.")


def _lien_parent_actif(
    client: DataClient,
    utilisateur_id: str,
    eleve_id: str,
) -> dict[str, Any]:
    lien = client.select_one(
        "parent",
        columns="utilisateur_id,eleve_id,lien,statut,consenti_le",
        filters={
            "utilisateur_id": utilisateur_id,
            "eleve_id": eleve_id,
            "statut": "actif",
        },
    )
    if lien is None:
        raise ForbiddenError("Aucun lien Parent-eleve actif et consentant.")
    return lien


@router.get("/enfants")
def lister_enfants(
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[dict[str, Any]]:
    _verifier_parent(client, current_user_id)
    resultat = client.rpc("lister_eleves_parent", {})
    return resultat if isinstance(resultat, list) else []


@router.get("/enfants/{eleve_id}/notes", response_model=list[NoteRead])
def lister_notes_enfant(
    eleve_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[NoteRead]:
    _verifier_parent(client, current_user_id)
    _lien_parent_actif(client, current_user_id, str(eleve_id))

    lignes = client.select_many(
        "note",
        columns=(
            "id,eleve_id,matiere_id,trimestre_id,valeur,coefficient,"
            "date_evaluation,type_evaluation,commentaire,saisie_par_utilisateur_id"
        ),
        order="date_evaluation.desc",
        filters={"eleve_id": str(eleve_id)},
    )
    return [NoteRead.model_validate(ligne) for ligne in lignes]
