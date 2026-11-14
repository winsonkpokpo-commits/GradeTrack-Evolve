"""Catalogue de ressources extrascolaires et feedback privé."""
from __future__ import annotations

import unicodedata
from typing import Any
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status

from app.dependencies.auth import CurrentUserId, DataClient
from app.schemas.ressource import (
    FeedbackRessourceCreate,
    FeedbackRessourceRead,
    RessourceRead,
)
from app.services.eleve import get_profil_eleve

router = APIRouter(prefix="/ressources", tags=["ressources"])

_RESSOURCE_COLUMNS = "id,titre,url,categorie,description,matiere_id,tags"
_FEEDBACK_COLUMNS = "id,ressource_id,utile"


def _normaliser(texte: str) -> str:
    sans_accents = unicodedata.normalize("NFKD", texte)
    sans_marques = "".join(
        caractere
        for caractere in sans_accents
        if not unicodedata.combining(caractere)
    )
    return sans_marques.casefold()


@router.get(
    "",
    response_model=list[RessourceRead],
    summary="Lister les ressources et mes retours",
)
def list_ressources(
    client: DataClient,
    current_user_id: CurrentUserId,
    q: str | None = Query(default=None, max_length=100),
    tag: str | None = Query(default=None, max_length=50),
) -> list[RessourceRead]:
    """Liste les ressources publiques, en attachant uniquement le feedback courant."""
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    ressources = client.select_many(
        "ressource",
        columns=_RESSOURCE_COLUMNS,
        order="titre.asc",
    )
    feedbacks = client.select_many(
        "feedback_ressource",
        columns=_FEEDBACK_COLUMNS,
        filters={"eleve_id": eleve_id},
    )
    feedback_par_ressource = {
        str(ligne["ressource_id"]): ligne["utile"] for ligne in feedbacks
    }

    terme = _normaliser(q.strip()) if q and q.strip() else None
    tag_cible = _normaliser(tag.strip()) if tag and tag.strip() else None
    resultat: list[dict[str, Any]] = []
    for ligne in ressources:
        tags = ligne.get("tags") or []
        if tag_cible and not any(_normaliser(valeur) == tag_cible for valeur in tags):
            continue
        texte_recherche = _normaliser(
            " ".join(
                [
                    str(ligne.get("titre") or ""),
                    str(ligne.get("categorie") or ""),
                    str(ligne.get("description") or ""),
                    " ".join(tags),
                ]
            )
        )
        if terme and terme not in texte_recherche:
            continue
        resultat.append(
            dict(ligne)
            | {
                "tags": tags,
                "feedback_utile": feedback_par_ressource.get(str(ligne["id"])),
            }
        )
    return [RessourceRead.model_validate(ligne) for ligne in resultat]


@router.post(
    "/{ressource_id}/feedback",
    response_model=FeedbackRessourceRead,
    status_code=status.HTTP_200_OK,
    summary="Enregistrer mon avis sur une ressource",
)
def save_feedback(
    ressource_id: UUID,
    donnees: FeedbackRessourceCreate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> FeedbackRessourceRead:
    """Crée ou met à jour le feedback de l'élève sans accepter son identifiant."""
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    ressource = client.select_one(
        "ressource",
        columns="id",
        filters={"id": str(ressource_id)},
    )
    if ressource is None:
        raise HTTPException(status_code=404, detail="Ressource introuvable.")

    filtres = {"eleve_id": eleve_id, "ressource_id": str(ressource_id)}
    existant = client.select_one(
        "feedback_ressource",
        columns=_FEEDBACK_COLUMNS,
        filters=filtres,
    )
    if existant is None:
        ligne = client.insert_one(
            "feedback_ressource",
            filtres | donnees.model_dump(mode="json"),
        )
    else:
        mises_a_jour = client.update_rows(
            "feedback_ressource",
            donnees.model_dump(mode="json"),
            filters={"id": str(existant["id"]), "eleve_id": eleve_id},
        )
        if not mises_a_jour:
            raise HTTPException(status_code=404, detail="Feedback introuvable.")
        ligne = mises_a_jour[0]
    return FeedbackRessourceRead.model_validate(ligne)
