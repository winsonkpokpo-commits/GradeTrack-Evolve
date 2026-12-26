"""Exports Excel d'une classe et journal des téléchargements (0051). Droits et trace en SQL."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, Field

from app.core.errors import UpstreamError
from app.dependencies.auth import ActionLourde, CurrentUserId, DataClient
from app.services.classeur import TYPE_MIME, creer_classeur
from app.services.rpc_ecole import appeler, appeler_liste

router = APIRouter(tags=["exports"])

_MESSAGES = {
    "classe_non_geree": "Vous n'avez pas accès à cette classe.",
    "export_invalide": "Ce fichier n'existe pas.",
    "export_reserve": "Ce fichier est réservé à la direction, ou au professeur de la matière pour ses notes.",
    "matiere_invalide": "Cette matière n'est pas au programme de la classe.",
    "periode_invalide": "Cette période n'existe pas dans la classe.",
    "journal_reserve": "Seul le directeur lit le journal des téléchargements.",
}
_TITRES = {"liste": "Liste", "notes": "Notes", "moyennes": "Moyennes", "absences": "Absences"}


class MatiereExport(BaseModel):
    id: UUID
    nom: str


class PeriodeExport(BaseModel):
    rang: int
    nom: str


class ExportsRead(BaseModel):
    # True : toutes les matières, les moyennes et les absences.
    direction: bool
    matieres: list[MatiereExport]
    periodes: list[PeriodeExport]


class ExportDemande(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["liste", "notes", "moyennes", "absences"]
    matiere_id: UUID | None = None
    # 0 : l'année entière.
    rang: int | None = Field(default=None, ge=0, le=3)


class ExportJournal(BaseModel):
    id: int
    type: str
    detail: str | None = None
    classe: str
    nb_lignes: int
    le: datetime
    auteur: str | None = None


def _dictionnaire(resultat: Any, nom: str) -> dict[str, Any]:
    if not isinstance(resultat, dict):
        raise UpstreamError(f"La RPC {nom} a renvoyé un résultat inattendu.")
    return resultat


@router.get("/classes/{classe_id}/exports", response_model=ExportsRead, summary="Fichiers disponibles")
def disponibles(classe_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> ExportsRead:
    resultat = appeler(client, "exports_classe", {"p_classe_id": str(classe_id)}, _MESSAGES)
    return ExportsRead.model_validate(_dictionnaire(resultat, "exports_classe"))


# POST : chaque appel laisse une trace.
@router.post("/classes/{classe_id}/exports", dependencies=[ActionLourde], response_class=Response, summary="Télécharger un fichier Excel")
def telecharger(
    classe_id: UUID, demande: ExportDemande, client: DataClient, current_user_id: CurrentUserId
) -> Response:
    parametres = {
        "p_classe_id": str(classe_id),
        "p_type": demande.type,
        "p_matiere_id": str(demande.matiere_id) if demande.matiere_id else None,
        "p_rang": demande.rang,
    }
    table = _dictionnaire(appeler(client, "exporter_classe", parametres, _MESSAGES), "exporter_classe")
    feuille = _TITRES[demande.type]
    titre = " · ".join(x for x in (table["classe"], feuille, table.get("detail")) if x)
    return Response(
        content=creer_classeur(feuille, titre, table["colonnes"], table["lignes"]),
        media_type=TYPE_MIME,
        headers={"Cache-Control": "no-store"},
    )


@router.get(
    "/etablissements/{etablissement_id}/exports",
    response_model=list[ExportJournal],
    summary="Journal des téléchargements",
)
def journal(etablissement_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> list[ExportJournal]:
    lignes = appeler_liste(client, "lister_exports", {"p_etablissement_id": str(etablissement_id)}, _MESSAGES)
    return [ExportJournal.model_validate(x) for x in lignes]
