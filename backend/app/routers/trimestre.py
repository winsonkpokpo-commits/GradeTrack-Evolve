"""Router des périodes de classe et périodes personnelles de l'élève."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.dependencies.auth import CurrentUserId, DataClient
from app.schemas.trimestre import TrimestreCreate, TrimestreRead
from app.services.eleve import get_profil_eleve

router = APIRouter(prefix="/trimestres", tags=["trimestres"])

_TRIMESTRE_COLUMNS = "id,classe_id,eleve_id,nom,date_debut,date_fin"


@router.get(
    "",
    response_model=list[TrimestreRead],
    summary="Lister les périodes disponibles",
)
def list_trimestres(
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[TrimestreRead]:
    """Périodes de classe visibles et périodes personnelles de l'élève."""
    eleve = get_profil_eleve(client, current_user_id)
    ma_classe_id = eleve.get("classe_id")
    lignes = []
    if ma_classe_id is not None:
        lignes.extend(
            client.select_many(
                "trimestre",
                columns=_TRIMESTRE_COLUMNS,
                filters={"classe_id": str(ma_classe_id)},
            )
        )
    lignes.extend(
        client.select_many(
            "trimestre",
            columns=_TRIMESTRE_COLUMNS,
            filters={"eleve_id": str(eleve["id"])},
        )
    )
    lignes.sort(
        key=lambda ligne: (
            ligne.get("date_debut") is None,
            str(ligne.get("date_debut") or ""),
            str(ligne.get("nom", "")).casefold(),
        )
    )
    return [TrimestreRead.model_validate(ligne) for ligne in lignes]


@router.post(
    "",
    response_model=TrimestreRead,
    status_code=201,
    summary="Créer une période personnelle",
)
def create_trimestre(
    donnees: TrimestreCreate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> TrimestreRead:
    """Crée une période privée appartenant à l'élève connecté."""
    eleve = get_profil_eleve(client, current_user_id)
    nom_normalise = donnees.nom.casefold()
    existantes = client.select_many(
        "trimestre",
        columns="nom",
        filters={"eleve_id": str(eleve["id"])},
    )
    if any(
        str(ligne["nom"]).strip().casefold() == nom_normalise
        for ligne in existantes
    ):
        raise HTTPException(status_code=409, detail="Cette période existe déjà.")

    ligne = client.insert_one(
        "trimestre",
        donnees.model_dump(mode="json")
        | {"classe_id": None, "eleve_id": str(eleve["id"])},
    )
    return TrimestreRead.model_validate(ligne)
