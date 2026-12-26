"""Leçon pas à pas d'une source du carnet (0067) : préparée une fois, refaite sans IA."""
from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, HTTPException, status

from app.dependencies.auth import CurrentUserId, DataClient
from app.routers.generation import ClientIaDep, _preparations, _preparer
from app.schemas.lecon import LeconRead, ResultatLecon
from app.services.carnet_acces import carnet_ou_404
from app.services.eleve import get_profil_eleve
from app.services.langue_vivante import langue_etudiee
from app.services.lecon import ecrire_lecon
from app.services.niveau import lire_niveau

router = APIRouter(tags=["lecon"])

_COLONNES = "source_id,niveau,etapes,partiel,bonnes"


@router.get(
    "/carnets/{carnet_id}/lecons", response_model=list[LeconRead], summary="Les leçons pas à pas déjà préparées d'un carnet"
)
def lister_lecons(carnet_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> list[LeconRead]:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    return [LeconRead.model_validate(x) for x in _preparations(client, "carnet_lecon", _COLONNES, carnet_id, eleve_id)]


@router.post(
    "/carnets/{carnet_id}/sources/{source_id}/lecon",
    response_model=LeconRead,
    status_code=status.HTTP_201_CREATED,
    summary="Préparer la leçon pas à pas d'une source (IA)",
)
def creer_lecon(
    carnet_id: UUID, source_id: UUID, client: DataClient, current_user_id: CurrentUserId, client_ia: ClientIaDep
) -> LeconRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    matiere_id = carnet_ou_404(client, carnet_id, eleve_id).get("matiere_id")
    niveau = lire_niveau(client, str(carnet_id), matiere_id, eleve_id)["niveau"]
    langue = langue_etudiee(client, matiere_id)
    contenu = _preparer(
        client,
        client_ia,
        current_user_id,
        table="carnet_lecon",
        carnet_id=carnet_id,
        source_id=source_id,
        preparer=lambda ia, titre, passages: ecrire_lecon(ia, titre, passages, niveau, langue),
        echec="Eureka n'a pas réussi à vérifier assez d'étapes pour cette leçon. Réessayez, ou ajoutez plus de texte.",
    )
    return LeconRead(source_id=source_id, **contenu)


@router.put(
    "/carnets/{carnet_id}/sources/{source_id}/lecon/resultat",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Garder le résultat du dernier passage",
)
def noter_lecon(
    carnet_id: UUID, source_id: UUID, donnees: ResultatLecon, client: DataClient, current_user_id: CurrentUserId
) -> None:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    carnet_ou_404(client, carnet_id, eleve_id)
    cle = {"source_id": str(source_id), "eleve_id": eleve_id}
    lecon = client.select_one("carnet_lecon", columns="etapes", filters=cle)
    if lecon is None:
        raise HTTPException(status_code=404, detail="Cette leçon n'existe plus. Actualisez la page.")
    if donnees.bonnes > len(lecon["etapes"]):
        raise HTTPException(status_code=422, detail="Résultat invalide. Actualisez la page.")
    client.update_rows("carnet_lecon", {"bonnes": donnees.bonnes}, filters=cle)
