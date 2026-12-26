"""Liste d'élèves d'une classe (0039). Règles d'accès dans les fonctions SQL."""
from __future__ import annotations

from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, status
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.core.errors import UpstreamError
from app.dependencies.auth import ActionLourde, CurrentUserId, DataClient
from app.services.rpc_ecole import appeler, appeler_liste

router = APIRouter(prefix="/classes/{classe_id}/liste", tags=["liste-classe"])

_MESSAGES = {
    "classe_non_geree": "Vous n'êtes pas autorisé à gérer cette classe.",
    "liste_reservee": "Réservé à l'administration et au professeur principal de la classe.",
    "liste_invalide": "Une ligne de la liste est invalide. Vérifiez les noms et les dates de naissance.",
    "eleve_hors_classe": "Cet élève n'est plus inscrit dans la classe.",
    "eleve_deja_rattache": "Cet élève est déjà rattaché à une autre ligne.",
    "annee_close": "L'année de cette classe est close : elle se consulte, mais ne se modifie plus.",
}

Nom = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class LigneListe(BaseModel):
    id: UUID
    nom: str
    prenom: str
    date_naissance: date | None = None
    inscription_id: UUID | None = None
    statut: Literal["a_rejoindre", "inscrit", "parti"]


class ListeRead(BaseModel):
    peut_gerer: bool
    lignes: list[LigneListe]


class EleveImport(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nom: Nom
    prenom: Nom
    date_naissance: date | None = None
    matricule: Annotated[str, StringConstraints(strip_whitespace=True, max_length=30)] | None = None


class ImportCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    eleves: list[EleveImport] = Field(min_length=1, max_length=200)


class ImportRead(BaseModel):
    ajoutes: int
    doublons: int
    rattaches: int


class Rattachement(BaseModel):
    model_config = ConfigDict(extra="forbid")

    inscription_id: UUID | None


@router.get("", response_model=ListeRead, summary="Lire la liste d'une classe gérée")
def lire(classe_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> ListeRead:
    parametres = {"p_classe_id": str(classe_id)}
    lignes = appeler_liste(client, "lister_liste_classe", parametres, _MESSAGES)
    peut_gerer = appeler(client, "peut_valider_entree_classe", parametres, _MESSAGES) is True
    return ListeRead(peut_gerer=peut_gerer, lignes=[LigneListe.model_validate(l) for l in lignes])


@router.post("", dependencies=[ActionLourde], response_model=ImportRead, summary="Ajouter des élèves à la liste")
def importer(
    classe_id: UUID, donnees: ImportCreate, client: DataClient, current_user_id: CurrentUserId
) -> ImportRead:
    lignes = appeler_liste(
        client,
        "importer_liste_classe",
        {
            "p_classe_id": str(classe_id),
            "p_eleves": [e.model_dump(mode="json") for e in donnees.eleves],
        },
        _MESSAGES,
    )
    if len(lignes) != 1:
        raise UpstreamError("La RPC importer_liste_classe a renvoyé un résultat inattendu.")
    return ImportRead.model_validate(lignes[0])


@router.put(
    "/{ligne_id}/inscription",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Rattacher une ligne à un élève inscrit, ou la détacher",
)
def rattacher(
    classe_id: UUID,
    ligne_id: UUID,
    donnees: Rattachement,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    appeler(
        client,
        "rattacher_ligne_liste",
        {
            "p_ligne_id": str(ligne_id),
            "p_inscription_id": str(donnees.inscription_id) if donnees.inscription_id else None,
        },
        _MESSAGES,
    )


@router.delete(
    "/{ligne_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Retirer une ligne de la liste"
)
def supprimer(
    classe_id: UUID, ligne_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> None:
    appeler(client, "supprimer_ligne_liste", {"p_ligne_id": str(ligne_id)}, _MESSAGES)
