"""Les examens notés par l'élève : décompte et planning."""
from __future__ import annotations

from datetime import date, timedelta
from typing import Any
from uuid import UUID

from fastapi import APIRouter, HTTPException, Response, status
from pydantic import BaseModel, ConfigDict, Field

from app.core.errors import UpstreamError
from app.db.rest_client import SupabaseRestClient
from app.dependencies.auth import CurrentUserId, DataClient
from app.services.carnet_acces import traduire_erreur
from app.services.eleve import get_profil_eleve
from app.services.maitrise import date_benin

router = APIRouter(prefix="/examens", tags=["planification"])


class ExamenCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    titre: str = Field(min_length=1, max_length=80)
    date_examen: date
    matiere_id: UUID | None = None


class ExamenRead(BaseModel):
    id: UUID
    titre: str
    date_examen: date
    # Absente : l'examen porte sur toutes les matières.
    matiere_nom: str | None


def lire_examens(client: SupabaseRestClient, eleve_id: str, depuis: date) -> list[dict[str, Any]]:
    """Examens à partir de ce jour, le plus proche d'abord."""
    lignes = client.select_many(
        "examen_eleve",
        columns="id,titre,date_examen,matiere_id",
        order="date_examen.asc",
        filters={"eleve_id": eleve_id},
    )
    lignes = [l for l in lignes if date.fromisoformat(str(l["date_examen"])) >= depuis]
    ids = sorted({str(l["matiere_id"]) for l in lignes if l.get("matiere_id")})
    noms = {str(m["id"]): str(m["nom"]) for m in client.select_in("matiere", "id", ids, columns="id,nom")} if ids else {}
    return [l | {"matiere_nom": noms.get(str(l.get("matiere_id")))} for l in lignes]


@router.get("", response_model=list[ExamenRead], summary="Mes prochains examens")
def lister_examens(client: DataClient, current_user_id: CurrentUserId) -> list[ExamenRead]:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    return [ExamenRead.model_validate(l) for l in lire_examens(client, eleve_id, date_benin())]


@router.post("", response_model=ExamenRead, status_code=status.HTTP_201_CREATED, summary="Noter un examen")
def noter_examen(donnees: ExamenCreate, client: DataClient, current_user_id: CurrentUserId) -> ExamenRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    aujourd_hui = date_benin()
    if not aujourd_hui <= donnees.date_examen <= aujourd_hui + timedelta(days=730):
        raise HTTPException(status_code=422, detail="Choisissez une date à venir, dans les deux ans.")
    try:
        ligne = client.insert_one("examen_eleve", donnees.model_dump(mode="json") | {"eleve_id": eleve_id})
    except UpstreamError as exc:
        if (exc.details or {}).get("upstream_code") == "23505":
            raise HTTPException(status_code=409, detail="Cet examen est déjà noté à cette date.") from exc
        traduire_erreur(exc)
    trouves = [e for e in lire_examens(client, eleve_id, aujourd_hui) if str(e["id"]) == str(ligne["id"])]
    return ExamenRead.model_validate(trouves[0])


@router.delete("/{examen_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Retirer un examen")
def retirer_examen(examen_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> Response:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    client.delete_rows("examen_eleve", filters={"id": str(examen_id), "eleve_id": eleve_id})
    return Response(status_code=status.HTTP_204_NO_CONTENT)
