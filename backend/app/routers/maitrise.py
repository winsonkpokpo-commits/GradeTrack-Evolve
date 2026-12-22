"""Maîtrise par matière et objectifs de moyenne (AI-5).

Relie les notes de l'élève à ses carnets : moyenne actuelle, note
nécessaire au prochain devoir pour l'objectif fixé, fiches maîtrisées et
à réviser, dernier score de quiz. Toutes les lectures passent par la RLS.
"""
from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, HTTPException, Response, status

from app.dependencies.auth import CurrentUserId, DataClient
from app.schemas.maitrise import MaitriseMatiereRead, ObjectifRead, ObjectifUpdate
from app.services.eleve import get_profil_eleve
from app.services.maitrise import construire_maitrise, date_benin

router = APIRouter(tags=["maitrise"])


@router.get("/maitrise", response_model=list[MaitriseMatiereRead], summary="Maîtrise par matière")
def get_maitrise(client: DataClient, current_user_id: CurrentUserId) -> list[MaitriseMatiereRead]:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    filtre = {"eleve_id": eleve_id}
    lignes = construire_maitrise(
        matieres=client.select_many("matiere", columns="id,nom"),
        notes=client.select_many("note", columns="matiere_id,valeur,coefficient", filters=filtre),
        objectifs=client.select_many("objectif_matiere", columns="matiere_id,moyenne_visee", filters=filtre),
        carnets=client.select_many("carnet", columns="id,titre,matiere_id", filters=filtre),
        fiches=client.select_many("fiche", columns="carnet_id,boite,prochaine_revision", filters=filtre),
        tentatives=client.select_many(
            "tentative_quiz", columns="carnet_id,nb_questions,nb_correctes,created_at", filters=filtre
        ),
        aujourd_hui=date_benin(),
    )
    return [MaitriseMatiereRead.model_validate(ligne) for ligne in lignes]


@router.put(
    "/objectifs/{matiere_id}",
    response_model=ObjectifRead,
    summary="Fixer la moyenne visée dans une matière",
)
def put_objectif(
    matiere_id: UUID, donnees: ObjectifUpdate, client: DataClient, current_user_id: CurrentUserId
) -> ObjectifRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    if client.select_one("matiere", columns="id", filters={"id": str(matiere_id)}) is None:
        raise HTTPException(status_code=404, detail="Matière introuvable.")
    filtres = {"eleve_id": eleve_id, "matiere_id": str(matiere_id)}
    valeur = round(donnees.moyenne_visee, 2)
    if client.select_one("objectif_matiere", columns="matiere_id", filters=filtres) is None:
        client.insert_one("objectif_matiere", filtres | {"moyenne_visee": valeur})
    else:
        client.update_rows("objectif_matiere", {"moyenne_visee": valeur}, filters=filtres)
    return ObjectifRead(matiere_id=matiere_id, moyenne_visee=valeur)


@router.delete(
    "/objectifs/{matiere_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Retirer l'objectif d'une matière",
)
def delete_objectif(matiere_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> Response:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    client.delete_rows("objectif_matiere", filters={"eleve_id": eleve_id, "matiere_id": str(matiere_id)})
    return Response(status_code=status.HTTP_204_NO_CONTENT)
