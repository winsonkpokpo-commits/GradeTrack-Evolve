"""Onboarding admin établissement et demandes d'accès approuvées."""
from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Query, status

from app.core.errors import UpstreamError
from app.dependencies.auth import CurrentUserId, DataClient
from app.services.equipe import MESSAGES_EQUIPE
from app.services.modeles_referentiel import preremplir_referentiel
from app.services.rpc_ecole import appeler
from app.schemas.admin_onboarding import (
    CreationEtablissementAdmin,
    DemandeAdminAExaminer,
    DemandeAdminScolaire,
    DecisionDemandeAdmin,
    EtablissementAdminCree,
    EtablissementDisponible,
)

router = APIRouter(prefix="/admin-onboarding", tags=["admin-onboarding"])


def _rpc_liste(client: DataClient, nom: str, parametres: dict[str, str]) -> list[dict]:
    resultat = client.rpc(nom, parametres)
    if not isinstance(resultat, list):
        raise UpstreamError(f"La RPC {nom} a renvoyé un résultat inattendu.")
    return resultat


@router.post(
    "/establishments",
    response_model=EtablissementAdminCree,
    status_code=status.HTTP_201_CREATED,
    summary="Créer un établissement et sa première classe",
)
def create_establishment(
    donnees: CreationEtablissementAdmin,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> EtablissementAdminCree:
    resultat = _rpc_liste(
        client,
        "finaliser_creation_etablissement",
        {
            "p_nom": donnees.nom,
            "p_ville": donnees.ville,
            "p_type_etablissement": donnees.type_etablissement,
            "p_nom_classe": donnees.nom_classe,
            "p_niveau_classe": donnees.niveau_classe,
            "p_annee_scolaire": donnees.annee_scolaire or "",
            "p_calendrier": donnees.calendrier,
            "p_departement": donnees.departement or "",
            "p_commune": donnees.commune or "",
            "p_serie_classe": donnees.serie_classe or "",
        },
    )
    if len(resultat) != 1:
        raise UpstreamError("La création d’établissement a renvoyé un résultat inattendu.")
    cree = resultat[0]
    prerempli = preremplir_referentiel(
        client,
        classe_id=str(cree["classe_id"]),
        etablissement_id=str(cree["etablissement_id"]),
        niveau=donnees.niveau_classe,
        serie=donnees.serie_classe,
        annee_scolaire=donnees.annee_scolaire,
    )
    return EtablissementAdminCree.model_validate(cree | {"referentiel_prerempli": prerempli})


@router.get(
    "/establishments",
    response_model=list[EtablissementDisponible],
    summary="Rechercher un établissement existant",
)
def search_establishments(
    client: DataClient,
    current_user_id: CurrentUserId,
    q: str = Query(min_length=2, max_length=120),
) -> list[EtablissementDisponible]:
    rows = _rpc_liste(
        client,
        "lister_etablissements_pour_demande",
        {"p_recherche": q.strip()},
    )
    return [EtablissementDisponible.model_validate(row) for row in rows]


@router.post(
    "/requests/{etablissement_id}",
    response_model=dict[str, UUID],
    status_code=status.HTTP_201_CREATED,
    summary="Demander un accès admin à un établissement",
)
def request_admin_access(
    etablissement_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> dict[str, UUID]:
    resultat = client.rpc(
        "demander_acces_admin_etablissement",
        {"p_etablissement_id": str(etablissement_id)},
    )
    if not isinstance(resultat, str):
        raise UpstreamError("La demande d’accès admin a renvoyé un identifiant inattendu.")
    try:
        demande_id = UUID(resultat)
    except ValueError as exc:
        raise UpstreamError("La demande d’accès admin a renvoyé un identifiant invalide.") from exc
    return {"id": demande_id}


@router.get(
    "/requests/mine",
    response_model=list[DemandeAdminScolaire],
    summary="Lister mes demandes d'accès admin",
)
def list_my_admin_requests(
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[DemandeAdminScolaire]:
    rows = _rpc_liste(client, "lister_mes_demandes_admin_etablissement", {})
    return [DemandeAdminScolaire.model_validate(row) for row in rows]


@router.get(
    "/requests/pending",
    response_model=list[DemandeAdminAExaminer],
    summary="Lister les demandes à examiner pour ses établissements",
)
def list_pending_admin_requests(
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[DemandeAdminAExaminer]:
    rows = _rpc_liste(client, "lister_demandes_admin_a_traiter", {})
    return [DemandeAdminAExaminer.model_validate(row) for row in rows]


@router.post(
    "/requests/{demande_id}/decision",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Approuver ou refuser une demande admin",
)
def decide_admin_request(
    demande_id: UUID,
    donnees: DecisionDemandeAdmin,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    appeler(
        client,
        "traiter_demande_direction",
        {
            "p_demande_id": str(demande_id),
            "p_approuver": donnees.approuver,
            "p_fonction": donnees.fonction,
        },
        MESSAGES_EQUIPE,
    )
