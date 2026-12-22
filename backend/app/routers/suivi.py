"""Routes lecture seule Phase 8 pour les comptes Parent."""
from __future__ import annotations

import logging
from typing import Any
from uuid import UUID

from fastapi import APIRouter

from app.core.errors import ForbiddenError, UpstreamError
from app.dependencies.auth import CurrentUserId, DataClient
from app.schemas.note import NoteSuiviRead

_LOGGER = logging.getLogger("gradetrack.suivi")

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


def _libelles(
    client: DataClient, eleve_id: str, lignes: list[dict[str, Any]]
) -> tuple[dict[str, str], dict[str, str]]:
    """Noms des matières et trimestres des notes de l'enfant (0035)."""
    try:
        libelles = client.rpc("lister_libelles_suivi", {"p_eleve_id": eleve_id}) or []
    except UpstreamError as exc:
        # 0035 absente : seuls les noms du catalogue sont lisibles sous RLS.
        _LOGGER.warning("lister_libelles_suivi indisponible : %s", exc)
        ids = sorted({str(l["matiere_id"]) for l in lignes})
        libelles = [
            {"genre": "matiere", "id": m["id"], "nom": m["nom"]}
            for m in client.select_in("matiere", "id", ids, columns="id,nom")
        ]
    matieres = {str(l["id"]): str(l["nom"]) for l in libelles if l.get("genre") == "matiere"}
    trimestres = {str(l["id"]): str(l["nom"]) for l in libelles if l.get("genre") == "trimestre"}
    return matieres, trimestres


@router.get("/enfants/{eleve_id}/notes", response_model=list[NoteSuiviRead])
def lister_notes_enfant(
    eleve_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[NoteSuiviRead]:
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
    matieres, trimestres = _libelles(client, str(eleve_id), lignes) if lignes else ({}, {})
    return [
        NoteSuiviRead.model_validate(
            ligne
            | {
                "matiere_nom": matieres.get(str(ligne["matiere_id"])),
                "trimestre_nom": trimestres.get(str(ligne.get("trimestre_id"))),
            }
        )
        for ligne in lignes
    ]
