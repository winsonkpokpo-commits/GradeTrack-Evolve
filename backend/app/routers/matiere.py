"""Router Matiere — catalogue partagé et matières personnelles."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.dependencies.auth import CurrentUserId, DataClient
from app.schemas.matiere import MatiereCreate, MatiereRead
from app.services.eleve import get_profil_eleve

router = APIRouter(prefix="/matieres", tags=["matieres"])


@router.get("", response_model=list[MatiereRead], summary="Lister les matières disponibles")
def list_matieres(client: DataClient, current_user_id: CurrentUserId) -> list[MatiereRead]:
    """Renvoie les matières visibles par l'utilisateur, triées par nom."""
    lignes = client.select_many(
        "matiere",
        columns="id,nom,code,description",
        order="nom.asc",
    )
    return [MatiereRead.model_validate(ligne) for ligne in lignes]


@router.post(
    "",
    response_model=MatiereRead,
    status_code=201,
    summary="Créer une matière personnelle",
)
def create_matiere(
    donnees: MatiereCreate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> MatiereRead:
    """Crée une matière réutilisable appartenant à l'élève connecté."""
    eleve = get_profil_eleve(client, current_user_id)
    nom_normalise = donnees.nom.casefold()
    existantes = client.select_many(
        "matiere",
        columns="nom",
        filters={"eleve_id": str(eleve["id"])},
    )
    if any(str(ligne["nom"]).strip().casefold() == nom_normalise for ligne in existantes):
        raise HTTPException(status_code=409, detail="Cette matière personnelle existe déjà.")

    ligne = client.insert_one(
        "matiere",
        {
            "nom": donnees.nom,
            "description": donnees.description,
            "eleve_id": str(eleve["id"]),
        },
    )
    return MatiereRead.model_validate(ligne)
