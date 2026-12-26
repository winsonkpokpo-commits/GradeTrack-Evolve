"""Exercices d'un cours (0060) : créer, faire, corriger, refaire sans nouvel appel à l'IA."""
from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import APIRouter, HTTPException, status

from app.core.errors import AppError, UpstreamError
from app.db.rest_client import SupabaseRestClient
from app.dependencies.auth import CurrentUserId, DataClient
from app.routers.generation import ClientIaDep, _niveau, _rendre, _reserver, _source_et_passages
from app.schemas.exercice import (
    BilanUpdate,
    CorrectionExercice,
    ExerciceRead,
    ExercicesCrees,
    ReponseExercice,
)
from app.services.carnet_acces import carnet_ou_404, traduire_erreur
from app.services.eleve import get_profil_eleve
from app.services.exercice import corriger_reponse, ecrire_exercices
from app.services.ia import IaIndisponibleError
from app.services.langue_vivante import langue_etudiee

router = APIRouter(tags=["exercices"])

_COLONNES = "id,source_id,niveau,titre,enonce,questions,bilan,created_at"
# Assez pour ne pas répéter les derniers, sans allonger la demande.
_DEJA_FAITS = 10


def _exercice_ou_404(client: SupabaseRestClient, exercice_id: UUID, eleve_id: str) -> dict[str, Any]:
    ligne = client.select_one(
        "exercice", columns=_COLONNES, filters={"id": str(exercice_id), "eleve_id": eleve_id}
    )
    if ligne is None:
        raise HTTPException(status_code=404, detail="Exercice introuvable.")
    return ligne


@router.get(
    "/carnets/{carnet_id}/exercices",
    response_model=list[ExerciceRead],
    summary="Les exercices d'un carnet, du plus récent au plus ancien",
)
def lister_exercices(carnet_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> list[ExerciceRead]:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    sources = client.select_many(
        "carnet_source", columns="id", filters={"carnet_id": str(carnet_id), "eleve_id": eleve_id}
    )
    lignes = client.select_in(
        "exercice", "source_id", [str(s["id"]) for s in sources], columns=_COLONNES, filters={"eleve_id": eleve_id}
    )
    lignes.sort(key=lambda e: str(e.get("created_at") or ""), reverse=True)
    return [ExerciceRead.model_validate(e) for e in lignes]


@router.post(
    "/carnets/{carnet_id}/sources/{source_id}/exercices",
    response_model=ExercicesCrees,
    status_code=status.HTTP_201_CREATED,
    summary="Écrire et vérifier des exercices depuis une source (IA)",
)
def creer_exercices(
    carnet_id: UUID,
    source_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
    client_ia: ClientIaDep,
) -> ExercicesCrees:
    if client_ia is None:
        raise IaIndisponibleError("La création d'exercices n'est pas encore activée sur ce serveur.")
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    titre, passages = _source_et_passages(client, carnet_id, source_id, eleve_id)
    niveau = _niveau(client, carnet_id, eleve_id)
    langue = langue_etudiee(client, carnet_ou_404(client, carnet_id, eleve_id).get("matiere_id"))
    # Lu avant l'appel : si la table manque, l'échec ne coûte pas d'IA.
    existants = client.select_many(
        "exercice",
        columns="enonce,created_at",
        order="created_at.desc",
        filters={"source_id": str(source_id), "eleve_id": eleve_id},
    )

    restantes = _reserver(client)
    try:
        exercices = ecrire_exercices(
            client_ia, titre, passages, niveau, [str(e["enonce"]) for e in existants[:_DEJA_FAITS]], langue
        )
    except AppError:
        _rendre(client)
        raise
    if not exercices:
        _rendre(client)
        raise IaIndisponibleError(
            "Eureka a refait l'exercice pour vérifier le corrigé et n'a pas trouvé le même résultat. "
            "Il n'est donc pas proposé. Réessayez."
        )
    commun = {"source_id": str(source_id), "eleve_id": eleve_id, "niveau": niveau}
    try:
        lignes = client.insert_many("exercice", [commun | e.model_dump(mode="json") for e in exercices])
    except UpstreamError as exc:
        _rendre(client)
        traduire_erreur(exc)
    return ExercicesCrees(
        exercices=[ExerciceRead.model_validate(ligne) for ligne in lignes], utilisations_restantes=restantes
    )


@router.put(
    "/exercices/{exercice_id}/bilan",
    response_model=ExerciceRead,
    summary="Dire si l'exercice est réussi ou à refaire",
)
def noter_bilan(
    exercice_id: UUID, donnees: BilanUpdate, client: DataClient, current_user_id: CurrentUserId
) -> ExerciceRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    ligne = _exercice_ou_404(client, exercice_id, eleve_id)
    client.update_rows("exercice", {"bilan": donnees.bilan}, filters={"id": str(exercice_id), "eleve_id": eleve_id})
    return ExerciceRead.model_validate(ligne | {"bilan": donnees.bilan})


@router.post(
    "/exercices/{exercice_id}/corriger",
    response_model=CorrectionExercice,
    summary="Comparer la réponse de l'élève au corrigé (IA) ; la réponse n'est pas gardée",
)
def corriger_exercice(
    exercice_id: UUID,
    donnees: ReponseExercice,
    client: DataClient,
    current_user_id: CurrentUserId,
    client_ia: ClientIaDep,
) -> CorrectionExercice:
    if client_ia is None:
        raise IaIndisponibleError("La correction par Eureka n'est pas encore activée sur ce serveur.")
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    exercice = ExerciceRead.model_validate(_exercice_ou_404(client, exercice_id, eleve_id))
    restantes = _reserver(client)
    try:
        remarques = corriger_reponse(client_ia, exercice, donnees.reponse)
    except AppError:
        _rendre(client)
        raise
    if remarques is None:
        _rendre(client)
        raise IaIndisponibleError("Eureka n'a pas su corriger cette réponse. Réessayez.")
    bilan = "reussi" if all(r.verdict == "juste" for r in remarques) else "a_refaire"
    client.update_rows("exercice", {"bilan": bilan}, filters={"id": str(exercice_id), "eleve_id": eleve_id})
    return CorrectionExercice(questions=remarques, bilan=bilan, utilisations_restantes=restantes)


@router.delete(
    "/exercices/{exercice_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Supprimer un exercice"
)
def supprimer_exercice(exercice_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> None:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    client.delete_rows("exercice", filters={"id": str(exercice_id), "eleve_id": eleve_id})
