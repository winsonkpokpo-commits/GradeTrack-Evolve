"""Router des périodes de classe et périodes personnelles de l'élève."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, HTTPException

from app.dependencies.auth import CurrentUserId, DataClient
from app.schemas.trimestre import CalendrierChoix, TrimestreCreate, TrimestreRead
from app.services.eleve import get_profil_eleve
from app.services.rpc_ecole import appeler

router = APIRouter(prefix="/trimestres", tags=["trimestres"])

_TRIMESTRE_COLUMNS = "id,classe_id,eleve_id,nom,date_debut,date_fin,calendrier,annee,rang"

_REFUS_CALENDRIER = {
    "eleve_requis": "Ce choix est réservé à l’élève.",
    "calendrier_invalide": "Choisissez trimestres ou semestres.",
    "ecole_active": "Votre établissement choisit déjà entre trimestres et semestres.",
}


def _annee_en_cours() -> str:
    """Année scolaire du jour : elle commence en août, comme dans la base."""
    jour = datetime.now(timezone(timedelta(hours=1)))
    debut = jour.year if jour.month >= 8 else jour.year - 1
    return f"{debut}-{debut + 1}"


def _periodes_eleve(client: DataClient, eleve_id: str, sans_ecole: bool) -> list[dict[str, Any]]:
    """Périodes de l'élève : celles créées à la main, et celles d'office qui lui servent.

    Sans école, les périodes de l'année sont préparées au premier passage. Une ancienne
    période d'office ne reste visible, avec son année, que si une note l'utilise.
    """

    def lire() -> list[dict[str, Any]]:
        return client.select_many(
            "trimestre", columns=_TRIMESTRE_COLUMNS, filters={"eleve_id": eleve_id}
        )

    lignes = lire()
    en_cours: tuple[str, str] | None = None
    if sans_ecole:
        eleve = client.select_one("eleve", columns="calendrier", filters={"id": eleve_id})
        calendrier = str((eleve or {}).get("calendrier") or "trimestre")
        en_cours = (_annee_en_cours(), calendrier)
        if not any((p.get("annee"), p.get("calendrier")) == en_cours for p in lignes):
            appeler(client, "choisir_calendrier", {"p_calendrier": None}, _REFUS_CALENDRIER)
            lignes = lire()

    gardees = []
    anciennes = []
    for ligne in lignes:
        if not ligne.get("calendrier") or (ligne["annee"], ligne["calendrier"]) == en_cours:
            gardees.append(ligne)
        else:
            anciennes.append(ligne)
    if anciennes:
        notes = client.select_many("note", columns="trimestre_id", filters={"eleve_id": eleve_id})
        utilisees = {str(n["trimestre_id"]) for n in notes if n.get("trimestre_id")}
        gardees.extend(
            ligne | {"nom": f"{ligne['nom']} {ligne['annee']}", "calendrier": None, "rang": None}
            for ligne in anciennes
            if str(ligne["id"]) in utilisees
        )
    return gardees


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
    classe_ids: list[str] = []
    ma_classe_id = eleve.get("classe_id")
    if ma_classe_id is not None:
        classe_ids.append(str(ma_classe_id))

    liaisons_actives = client.select_many(
        "liaison_eleve_etablissement",
        columns="id",
        filters={"eleve_id": str(eleve["id"]), "statut": "actif"},
    )
    if liaisons_actives:
        liaison_ids = {str(l["id"]) for l in liaisons_actives if "id" in l}
        inscriptions = client.select_many(
            "inscription_eleve_classe",
            columns="liaison_id,classe_id,statut",
            filters={"statut": "actif"},
        )
        for insc in inscriptions:
            if str(insc.get("liaison_id")) in liaison_ids and insc.get("classe_id"):
                cid = str(insc["classe_id"])
                if cid not in classe_ids:
                    classe_ids.append(cid)

    lignes = []
    for cid in classe_ids:
        lignes.extend(
            client.select_many(
                "trimestre",
                columns=_TRIMESTRE_COLUMNS,
                filters={"classe_id": cid},
            )
        )
    lignes.extend(
        _periodes_eleve(
            client, str(eleve["id"]), sans_ecole=not liaisons_actives and not classe_ids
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


@router.put(
    "/calendrier",
    response_model=list[TrimestreRead],
    summary="Choisir trimestres ou semestres",
)
def choisir_calendrier(
    donnees: CalendrierChoix,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[TrimestreRead]:
    """Change le découpage de l'année d'un élève sans école et reclasse ses notes."""
    appeler(client, "choisir_calendrier", {"p_calendrier": donnees.calendrier}, _REFUS_CALENDRIER)
    return list_trimestres(client, current_user_id)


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
    existantes = [
        periode
        for periode in list_trimestres(client, current_user_id)
        if periode.classe_id is None
    ]
    if any(periode.nom.strip().casefold() == nom_normalise for periode in existantes):
        raise HTTPException(status_code=409, detail="Cette période existe déjà.")

    ligne = client.insert_one(
        "trimestre",
        donnees.model_dump(mode="json")
        | {"classe_id": None, "eleve_id": str(eleve["id"])},
    )
    return TrimestreRead.model_validate(ligne)
