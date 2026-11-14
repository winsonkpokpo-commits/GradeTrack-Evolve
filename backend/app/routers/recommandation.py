"""API de recommandations déterministes, limitées aux données de l'élève."""
from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, HTTPException

from app.core.errors import ForbiddenError
from app.dependencies.auth import CurrentUserId, DataClient
from app.schemas.recommandation import RecommandationRead
from app.services.eleve import get_profil_eleve
from app.services.recommandation import construire_recommandations

router = APIRouter(prefix="/recommandations", tags=["recommandations"])

_RECOMMANDATION_COLUMNS = (
    "id,eleve_id,type,titre,contenu,priorite,statut,created_at"
)


def _est_admin_systeme(client: DataClient, utilisateur_id: str) -> bool:
    utilisateur = client.select_one(
        "utilisateur",
        columns="role",
        filters={"id": utilisateur_id},
    )
    return utilisateur is not None and utilisateur.get("role") == "admin_systeme"


@router.get(
    "",
    response_model=list[RecommandationRead],
    summary="Lister les recommandations accessibles",
)
def list_recommandations(
    client: DataClient,
    current_user_id: CurrentUserId,
    eleve_id: UUID | None = None,
) -> list[RecommandationRead]:
    """Un élève voit les siennes ; un admin doit préciser l'élève ciblé."""
    if _est_admin_systeme(client, current_user_id):
        if eleve_id is None:
            raise HTTPException(
                status_code=422,
                detail="Un admin système doit préciser l'identifiant de l'élève.",
            )
        eleve_id_cible = str(eleve_id)
    else:
        eleve = get_profil_eleve(client, current_user_id)
        if eleve_id is not None and str(eleve_id) != str(eleve["id"]):
            raise ForbiddenError("Vous ne pouvez consulter que vos recommandations.")
        eleve_id_cible = str(eleve["id"])

    lignes = client.select_many(
        "recommandation_ia",
        columns=_RECOMMANDATION_COLUMNS,
        order="created_at.desc",
        filters={"eleve_id": eleve_id_cible},
    )
    return [RecommandationRead.model_validate(ligne) for ligne in lignes]


@router.post(
    "/generer",
    response_model=list[RecommandationRead],
    summary="Générer des recommandations déterministes",
)
def generate_recommandations(
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[RecommandationRead]:
    """Calcule puis persiste les conseils du seul élève authentifié."""
    eleve = get_profil_eleve(client, current_user_id)
    eleve_id = str(eleve["id"])
    notes = client.select_many(
        "note",
        columns="matiere_id,valeur,coefficient",
        filters={"eleve_id": eleve_id},
    )
    if not notes:
        return []

    matieres = client.select_many("matiere", columns="id,nom")
    candidates = construire_recommandations(notes, matieres)
    existantes = client.select_many(
        "recommandation_ia",
        columns="type,titre,contenu",
        filters={"eleve_id": eleve_id},
    )
    cles_existantes = {
        (ligne["type"], ligne.get("titre"), ligne["contenu"])
        for ligne in existantes
    }

    creees: list[RecommandationRead] = []
    for candidate in candidates:
        cle = (candidate["type"], candidate["titre"], candidate["contenu"])
        if cle in cles_existantes:
            continue
        ligne = client.insert_one(
            "recommandation_ia",
            candidate | {"eleve_id": eleve_id},
        )
        cles_existantes.add(cle)
        creees.append(RecommandationRead.model_validate(ligne))
    return creees
