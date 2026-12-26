"""Gestion privée des disponibilités, plans et séances d'étude."""
from __future__ import annotations

from datetime import date, time
from typing import Any
from uuid import UUID

from fastapi import APIRouter, HTTPException, Response, status

from app.dependencies.auth import CurrentUserId, DataClient
from app.schemas.planification import (
    DisponibiliteCreate,
    DisponibiliteRead,
    PlanEtudeCreate,
    PlanEtudeRead,
    SeanceCreate,
    SeanceRead,
    SeanceStatutUpdate,
)
from app.services.eleve import get_profil_eleve

router = APIRouter(prefix="", tags=["planification"])

_PLAN_COLUMNS = "id,eleve_id,titre,type_periode,date_debut,date_fin,contenu,statut"
_DISPONIBILITE_COLUMNS = (
    "id,eleve_id,type_recurrence,jour_semaine,date_disponible,heure_debut,heure_fin"
)
_SEANCE_COLUMNS = (
    "id,plan_etude_id,titre,objectif,date_session,heure_debut,heure_fin,statut,lien"
)
_JOURS_ISO = {
    1: "Lundi",
    2: "Mardi",
    3: "Mercredi",
    4: "Jeudi",
    5: "Vendredi",
    6: "Samedi",
    7: "Dimanche",
}


def _heure(value: Any) -> time:
    return value if isinstance(value, time) else time.fromisoformat(str(value))


def _date(value: Any) -> date:
    return value if isinstance(value, date) else date.fromisoformat(str(value))


def _disponibilites_eleve(client: DataClient, eleve_id: str) -> list[dict[str, Any]]:
    return client.select_many(
        "disponibilite_eleve",
        columns=_DISPONIBILITE_COLUMNS,
        filters={"eleve_id": eleve_id},
    )


def _valider_disponibilite(
    donnees: DisponibiliteCreate,
    existantes: list[dict[str, Any]],
) -> None:
    for ligne in existantes:
        if ligne["type_recurrence"] != donnees.type_recurrence:
            continue
        meme_periode = (
            ligne.get("jour_semaine") is not None
            and ligne.get("jour_semaine") == donnees.jour_semaine
            if donnees.type_recurrence == "hebdomadaire"
            else ligne.get("date_disponible") is not None
            and _date(ligne["date_disponible"]) == donnees.date_disponible
        )
        if (
            meme_periode
            and _heure(ligne["heure_debut"]) < donnees.heure_fin
            and _heure(ligne["heure_fin"]) > donnees.heure_debut
        ):
            raise HTTPException(
                status_code=409,
                detail="Ce créneau chevauche une disponibilité déjà enregistrée.",
            )


def _plan_eleve(
    client: DataClient,
    plan_id: UUID,
    eleve_id: str,
) -> dict[str, Any]:
    plan = client.select_one(
        "plan_etude",
        columns=_PLAN_COLUMNS,
        filters={"id": str(plan_id), "eleve_id": eleve_id},
    )
    if plan is None:
        raise HTTPException(status_code=404, detail="Plan d'étude introuvable.")
    return plan


def _valider_seance(
    donnees: SeanceCreate,
    plan: dict[str, Any],
    disponibilites: list[dict[str, Any]],
    seances_existantes: list[dict[str, Any]],
    plans_eleve: list[dict[str, Any]],
    *,
    seance_id_ignoree: str | None = None,
) -> None:
    if plan["statut"] != "actif":
        raise HTTPException(status_code=409, detail="Ce plan n'est pas actif.")
    date_debut = _date(plan["date_debut"])
    date_fin = _date(plan["date_fin"]) if plan.get("date_fin") else None
    if donnees.date_session < date_debut or (
        date_fin is not None and donnees.date_session > date_fin
    ):
        raise HTTPException(
            status_code=422,
            detail="La séance doit être comprise dans les dates du plan.",
        )
    jour = donnees.date_session.isoweekday()
    disponible = any(
        _heure(ligne["heure_debut"]) <= donnees.heure_debut
        and _heure(ligne["heure_fin"]) >= donnees.heure_fin
        and (
            (
                ligne["type_recurrence"] == "hebdomadaire"
                and ligne.get("jour_semaine") == jour
            )
            or (
                ligne["type_recurrence"] == "ponctuelle"
                and ligne.get("date_disponible") is not None
                and _date(ligne["date_disponible"]) == donnees.date_session
            )
        )
        for ligne in disponibilites
    )
    if not disponible:
        raise HTTPException(
            status_code=422,
            detail="La séance doit tenir entièrement dans un de vos créneaux disponibles.",
        )

    plans_ids = {str(ligne["id"]) for ligne in plans_eleve}
    for seance in seances_existantes:
        if (
            str(seance.get("id")) == seance_id_ignoree
            or str(seance.get("plan_etude_id")) not in plans_ids
            or str(seance.get("statut", "prevue")) == "annulee"
            or _date(seance["date_session"]) != donnees.date_session
        ):
            continue
        if (
            _heure(seance["heure_debut"]) < donnees.heure_fin
            and _heure(seance["heure_fin"]) > donnees.heure_debut
        ):
            raise HTTPException(
                status_code=409,
                detail="Une autre séance est déjà prévue sur ce créneau.",
            )


@router.get(
    "/disponibilites",
    response_model=list[DisponibiliteRead],
    summary="Lister mes créneaux de disponibilité",
)
def list_disponibilites(
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[DisponibiliteRead]:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    lignes = _disponibilites_eleve(client, eleve_id)
    lignes.sort(
        key=lambda ligne: (
            ligne["type_recurrence"],
            ligne.get("jour_semaine") or 0,
            str(ligne.get("date_disponible") or ""),
            str(ligne["heure_debut"]),
        )
    )
    return [DisponibiliteRead.model_validate(ligne) for ligne in lignes]


@router.post(
    "/disponibilites",
    response_model=DisponibiliteRead,
    status_code=status.HTTP_201_CREATED,
    summary="Ajouter un créneau récurrent ou ponctuel",
)
def create_disponibilite(
    donnees: DisponibiliteCreate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> DisponibiliteRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    existantes = _disponibilites_eleve(client, eleve_id)
    _valider_disponibilite(donnees, existantes)
    ligne = client.insert_one(
        "disponibilite_eleve",
        donnees.model_dump(mode="json") | {"eleve_id": eleve_id},
    )
    return DisponibiliteRead.model_validate(ligne)


@router.delete(
    "/disponibilites/{disponibilite_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Supprimer un créneau de disponibilité",
)
def delete_disponibilite(
    disponibilite_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> Response:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    ligne = client.select_one(
        "disponibilite_eleve",
        columns="id",
        filters={"id": str(disponibilite_id), "eleve_id": eleve_id},
    )
    if ligne is None:
        raise HTTPException(status_code=404, detail="Créneau de disponibilité introuvable.")
    client.delete_rows(
        "disponibilite_eleve",
        filters={"id": str(disponibilite_id), "eleve_id": eleve_id},
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/plans-etude",
    response_model=list[PlanEtudeRead],
    summary="Lister mes plans d'étude",
)
def list_plans(
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[PlanEtudeRead]:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    lignes = client.select_many(
        "plan_etude",
        columns=_PLAN_COLUMNS,
        order="date_debut.asc",
        filters={"eleve_id": eleve_id},
    )
    return [PlanEtudeRead.model_validate(ligne) for ligne in lignes]


@router.post(
    "/plans-etude",
    response_model=PlanEtudeRead,
    status_code=status.HTTP_201_CREATED,
    summary="Créer un plan d'étude personnel",
)
def create_plan(
    donnees: PlanEtudeCreate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> PlanEtudeRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    ligne = client.insert_one(
        "plan_etude",
        donnees.model_dump(mode="json")
        | {"eleve_id": eleve_id, "statut": "actif"},
    )
    return PlanEtudeRead.model_validate(ligne)


@router.delete(
    "/plans-etude/{plan_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Supprimer un plan d'étude",
)
def delete_plan(
    plan_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> Response:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    _plan_eleve(client, plan_id, eleve_id)
    client.delete_rows("plan_etude", filters={"id": str(plan_id), "eleve_id": eleve_id})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/plans-etude/{plan_id}/seances",
    response_model=list[SeanceRead],
    summary="Lister les séances d'un plan",
)
def list_seances(
    plan_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[SeanceRead]:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    _plan_eleve(client, plan_id, eleve_id)
    lignes = client.select_many(
        "seance_etude",
        columns=_SEANCE_COLUMNS,
        order="date_session.asc",
        filters={"plan_etude_id": str(plan_id)},
    )
    lignes.sort(key=lambda ligne: (str(ligne["date_session"]), str(ligne["heure_debut"])))
    return [SeanceRead.model_validate(ligne) for ligne in lignes]


@router.post(
    "/plans-etude/{plan_id}/seances",
    response_model=SeanceRead,
    status_code=status.HTTP_201_CREATED,
    summary="Ajouter une séance dans un créneau disponible",
)
def create_seance(
    plan_id: UUID,
    donnees: SeanceCreate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> SeanceRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    plan = _plan_eleve(client, plan_id, eleve_id)
    disponibilites = _disponibilites_eleve(client, eleve_id)
    plans_eleve = client.select_many(
        "plan_etude",
        columns="id",
        filters={"eleve_id": eleve_id},
    )
    seances = client.select_many("seance_etude", columns=_SEANCE_COLUMNS)
    _valider_seance(donnees, plan, disponibilites, seances, plans_eleve)
    ligne = client.insert_one(
        "seance_etude",
        donnees.model_dump(mode="json")
        | {"plan_etude_id": str(plan_id), "statut": "prevue"},
    )
    return SeanceRead.model_validate(ligne)


@router.patch(
    "/plans-etude/{plan_id}/seances/{seance_id}",
    response_model=SeanceRead,
    summary="Modifier le statut d'une séance",
)
def update_seance_statut(
    plan_id: UUID,
    seance_id: UUID,
    donnees: SeanceStatutUpdate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> SeanceRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    _plan_eleve(client, plan_id, eleve_id)
    ligne = client.select_one(
        "seance_etude",
        columns=_SEANCE_COLUMNS,
        filters={"id": str(seance_id), "plan_etude_id": str(plan_id)},
    )
    if ligne is None:
        raise HTTPException(status_code=404, detail="Séance introuvable.")
    mises_a_jour = client.update_rows(
        "seance_etude",
        {"statut": donnees.statut},
        filters={"id": str(seance_id), "plan_etude_id": str(plan_id)},
    )
    if not mises_a_jour:
        raise HTTPException(status_code=404, detail="Séance introuvable.")
    return SeanceRead.model_validate(mises_a_jour[0])
