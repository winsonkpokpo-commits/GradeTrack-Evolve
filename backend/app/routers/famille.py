"""Demandes de lien Parent-élève et consentement de l'élève."""
from __future__ import annotations

from typing import Literal
from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

from app.core.errors import ConflictError, ForbiddenError, NotFoundError, UpstreamError
from app.dependencies.auth import CurrentUserId, DataClient
from app.services.eleve import get_profil_eleve

router = APIRouter(prefix="/famille", tags=["liens-familiaux"])


class DemandeLienParent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    parent_email: str = Field(
        min_length=3,
        max_length=254,
        pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$",
    )
    lien: Literal["pere", "mere", "tuteur", "autre"]


def _verifier_eleve(client: DataClient, utilisateur_id: str) -> None:
    utilisateur = client.select_one(
        "utilisateur",
        columns="id,role",
        filters={"id": utilisateur_id},
    )
    if utilisateur is None or utilisateur.get("role") != "eleve":
        raise ForbiddenError("Cette action est reservee aux comptes Eleve.")


def _role_utilisateur(client: DataClient, utilisateur_id: str) -> str:
    utilisateur = client.select_one(
        "utilisateur",
        columns="id,role",
        filters={"id": utilisateur_id},
    )
    if utilisateur is None:
        raise ForbiddenError("Profil utilisateur introuvable.")
    role = str(utilisateur.get("role"))
    if role not in {"eleve", "parent"}:
        raise ForbiddenError("Cette action est reservee aux comptes Eleve ou Parent.")
    return role


@router.get("/demandes")
def lister_demandes_parent(
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[dict]:
    _verifier_eleve(client, current_user_id)
    resultat = client.rpc("lister_demandes_parent_eleve", {})
    return resultat if isinstance(resultat, list) else []


@router.post("/demandes", status_code=202)
def creer_demande_parent(
    donnees: DemandeLienParent,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> dict[str, str]:
    _verifier_eleve(client, current_user_id)
    client.rpc(
        "creer_demande_lien_parent",
        {
            "p_parent_email": donnees.parent_email,
            "p_lien": donnees.lien,
        },
    )
    return {
        "message": (
            "Si une invitation est disponible pour cette adresse, son titulaire "
            "pourra se connecter avec Google et réclamer le lien. Les résultats "
            "resteront inaccessibles jusqu'à ton acceptation."
        )
    }


@router.post("/demandes/{parent_utilisateur_id}/accepter")
def accepter_demande_parent(
    parent_utilisateur_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> dict[str, str]:
    _verifier_eleve(client, current_user_id)
    eleve = get_profil_eleve(client, current_user_id)
    acceptee = client.rpc(
        "activer_lien_parent",
        {
            "p_eleve_id": str(eleve["id"]),
            "p_utilisateur_parent_id": str(parent_utilisateur_id),
        },
    )
    if not acceptee:
        raise NotFoundError("Cette demande Parent n'est plus en attente.")
    return {"message": "Le lien Parent est maintenant actif."}


@router.get("/parents")
def lister_parents(
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[dict]:
    """Parents en attente ou actifs de l'élève connecté."""
    _verifier_eleve(client, current_user_id)
    resultat = client.rpc("lister_parents_eleve", {})
    return resultat if isinstance(resultat, list) else []


@router.post("/parents/{parent_utilisateur_id}/revoquer")
def revoquer_parent(
    parent_utilisateur_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> dict[str, str]:
    """L'élève retire l'accès d'un seul parent ; le lien reste dans l'historique."""
    _verifier_eleve(client, current_user_id)
    eleve = get_profil_eleve(client, current_user_id)
    revoque = client.rpc(
        "revoquer_lien_parent",
        {
            "p_eleve_id": str(eleve["id"]),
            "p_utilisateur_parent_id": str(parent_utilisateur_id),
        },
    )
    if not revoque:
        raise NotFoundError("Ce lien Parent n'est plus actif.")
    return {"message": "Ce parent n'a plus accès à tes résultats."}


@router.get("/invitations-parent")
def compter_invitations_parent(
    client: DataClient,
    current_user_id: CurrentUserId,
) -> dict[str, int]:
    _role_utilisateur(client, current_user_id)
    resultat = client.rpc("lister_invitations_parent_a_reclamer", {})
    return {"nombre": int(resultat or 0)}


@router.post("/invitations-parent/reclamer")
def reclamer_invitations_parent(
    client: DataClient,
    current_user_id: CurrentUserId,
) -> dict[str, int | bool]:
    role_avant = _role_utilisateur(client, current_user_id)
    try:
        resultat = client.rpc("reclamer_invitations_parent", {})
    except UpstreamError as exc:
        details = exc.details or {}
        if (
            # PT409 depuis 0024 (HTTP 409) ; PT001 tant que 0024 n'est pas appliquee.
            details.get("upstream_code") in {"PT409", "PT001"}
            and details.get("upstream_details")
            == "parent_conversion_requires_distinct_email"
        ):
            raise ConflictError(
                "Ce compte Élève contient déjà des données scolaires. "
                "Utilisez une adresse e-mail distincte pour le compte Parent."
            ) from exc
        raise
    nombre = int(resultat or 0)
    return {
        "nombre_invitations": nombre,
        "compte_converti": role_avant == "eleve" and nombre > 0,
    }
