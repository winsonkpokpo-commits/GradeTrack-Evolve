"""Génération IA de fiches et de questions depuis une source du carnet.

Déroulé : vérifier que la source appartient à l'élève, réserver une
génération du quota du jour (0030), appeler l'IA avec le seul texte de la
source, garder ce qui passe les validations, puis tout insérer d'un coup
avec le jeton de l'élève (RLS). Si l'IA échoue ou ne produit rien, la
génération réservée est rendue.
"""
from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.errors import AppError, UpstreamError
from app.db.rest_client import SupabaseRestClient
from app.dependencies.auth import CurrentUserId, DataClient
from app.schemas.etude import GenerationRead
from app.services.carnet_acces import carnet_ou_404, traduire_erreur
from app.services.eleve import get_profil_eleve
from app.services.ia import (
    GENERATIONS_PAR_JOUR,
    ClientIa,
    IaIndisponibleError,
    QuotaIaError,
    client_ia_depuis_env,
    generer,
)

router = APIRouter(tags=["etude"])


def get_client_ia() -> ClientIa | None:
    return client_ia_depuis_env()


ClientIaDep = Annotated[ClientIa | None, Depends(get_client_ia)]


def _reserver(client: SupabaseRestClient) -> int:
    try:
        restantes = client.rpc("reserver_generation_ia", {"p_limite": GENERATIONS_PAR_JOUR})
    except UpstreamError as exc:
        if (exc.details or {}).get("upstream_code") == "PT429":
            raise QuotaIaError(
                f"Vous avez utilisé vos {GENERATIONS_PAR_JOUR} générations du jour. "
                "Elles reviennent demain."
            ) from exc
        raise
    return int(restantes)


def _rendre(client: SupabaseRestClient) -> None:
    client.rpc("annuler_generation_ia", {})


@router.post(
    "/carnets/{carnet_id}/sources/{source_id}/generer",
    response_model=GenerationRead,
    status_code=status.HTTP_201_CREATED,
    summary="Générer fiches et questions depuis une source (IA)",
)
def generer_depuis_source(
    carnet_id: UUID,
    source_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
    client_ia: ClientIaDep,
) -> GenerationRead:
    if client_ia is None:
        raise IaIndisponibleError("La génération automatique n'est pas encore activée sur ce serveur.")
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    carnet_ou_404(client, carnet_id, eleve_id)
    source = client.select_one(
        "carnet_source",
        columns="id,titre",
        filters={"id": str(source_id), "carnet_id": str(carnet_id), "eleve_id": eleve_id},
    )
    if source is None:
        raise HTTPException(status_code=404, detail="Source introuvable.")
    passages = client.select_many(
        "carnet_passage",
        columns="id,ordre,texte",
        order="ordre.asc",
        filters={"source_id": str(source_id), "eleve_id": eleve_id},
    )
    if not passages:
        raise HTTPException(
            status_code=422,
            detail="Cette source n'a pas de texte. Ajoutez une note au lien, ou un cours en texte ou en PDF.",
        )

    restantes = _reserver(client)
    try:
        generation = generer(
            client_ia, str(source["titre"]), [(str(p["id"]), str(p["texte"])) for p in passages]
        )
    except AppError:
        _rendre(client)
        raise
    if not generation.fiches and not generation.questions:
        _rendre(client)
        raise IaIndisponibleError(
            "L'IA n'a rien produit d'exploitable pour cette source. Réessayez, ou ajoutez plus de texte."
        )

    commun = {"carnet_id": str(carnet_id), "eleve_id": eleve_id, "origine": "ia"}
    try:
        client.insert_many(
            "fiche", [commun | f.model_dump(mode="json") for f in generation.fiches]
        )
        client.insert_many(
            "question_quiz", [commun | q.model_dump(mode="json") for q in generation.questions]
        )
    except UpstreamError as exc:
        traduire_erreur(exc)
    return GenerationRead(
        nb_fiches=len(generation.fiches),
        nb_questions=len(generation.questions),
        generations_restantes=restantes,
    )
