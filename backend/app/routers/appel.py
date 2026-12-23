"""Appel et absences (0046). Droits, dates et verrous en SQL."""
from __future__ import annotations

from datetime import date, time
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, status
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.core.errors import UpstreamError
from app.dependencies.auth import CurrentUserId, DataClient
from app.db.rest_client import SupabaseRestClient
from app.services.rpc_ecole import appeler

router = APIRouter(tags=["appel"])

_MESSAGES = {
    "classe_non_geree": "Vous n'avez pas accès aux absences de cette classe.",
    "appel_non_autorise": "Seuls le professeur de cette matière et la vie scolaire font cet appel.",
    "matiere_hors_referentiel": "Cette matière ne fait pas partie du référentiel de la classe.",
    "date_invalide": "Date impossible : pas de date future, et 7 jours en arrière au plus pour un professeur.",
    "horaire_invalide": "L'heure de fin doit suivre l'heure de début.",
    "annee_close": "L'année de cette classe est close : elle se consulte, mais ne se modifie plus.",
    "periode_close": "Les bulletins de cette période sont clos : l'appel ne change plus.",
    "appel_invalide": "Appel invalide. Actualisez la page.",
    "appel_introuvable": "Cet appel n'existe plus. Actualisez la page.",
    "eleve_hors_classe": "Un élève n'est plus inscrit dans la classe. Actualisez la page.",
    "justification_invalide": "Justification invalide : motif de 200 caractères au plus.",
    "justification_reservee": "Seule la vie scolaire (directeur, censeur, surveillant) justifie une absence.",
    "parent_link_required": "Aucun lien actif avec cet élève.",
}

Statut = Literal["absent", "retard"]


class AbsenceSeance(BaseModel):
    inscription_id: UUID
    statut: Statut
    justifie: bool


class SeanceAppel(BaseModel):
    matiere_id: UUID
    matiere: str
    heure_debut: str
    heure_fin: str
    # null : l'appel n'est pas encore fait.
    appel_id: UUID | None = None
    auteur: str | None = None
    modifiable: bool
    absences: list[AbsenceSeance]


class MatiereAppel(BaseModel):
    matiere_id: UUID
    nom: str


class EleveAppel(BaseModel):
    inscription_id: UUID
    nom: str | None = None
    prenom: str | None = None


class AppelJour(BaseModel):
    ouvert: bool
    matieres: list[MatiereAppel]
    eleves: list[EleveAppel]
    seances: list[SeanceAppel]


class LigneAppel(BaseModel):
    model_config = ConfigDict(extra="forbid")

    inscription_id: UUID
    statut: Statut


class AppelSaisie(BaseModel):
    model_config = ConfigDict(extra="forbid")

    matiere_id: UUID
    jour: date
    heure_debut: time
    heure_fin: time
    # Absents et retards seulement ; vide : tous présents.
    absences: list[LigneAppel] = Field(max_length=300)


class AppelId(BaseModel):
    id: UUID


class AbsenceRead(BaseModel):
    appel_id: UUID
    inscription_id: UUID
    nom: str | None = None
    prenom: str | None = None
    classe_id: UUID
    classe: str
    jour: date
    heure_debut: str
    heure_fin: str
    matiere: str
    statut: Statut
    justifie: bool
    motif: str | None = None


class AbsenceFamille(BaseModel):
    jour: date
    heure_debut: str
    heure_fin: str
    matiere: str
    classe: str
    statut: Statut
    justifie: bool
    motif: str | None = None


class CleAbsence(BaseModel):
    model_config = ConfigDict(extra="forbid")

    appel_id: UUID
    inscription_id: UUID


class JustificationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    absences: list[CleAbsence] = Field(min_length=1, max_length=300)
    justifie: bool
    motif: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] | None = None


def _liste(client: SupabaseRestClient, nom: str, parametres: dict[str, Any]) -> list[Any]:
    """RPC jsonb qui renvoie un tableau : sans la limite de lignes de PostgREST."""
    resultat = appeler(client, nom, parametres, _MESSAGES)
    if not isinstance(resultat, list):
        raise UpstreamError(f"La RPC {nom} a renvoyé un résultat inattendu.")
    return resultat


@router.get("/classes/{classe_id}/appel", response_model=AppelJour, summary="Séances et élèves d'un jour")
def lire(classe_id: UUID, jour: date, client: DataClient, current_user_id: CurrentUserId) -> AppelJour:
    resultat = appeler(
        client, "lire_appel", {"p_classe_id": str(classe_id), "p_jour": jour.isoformat()}, _MESSAGES
    )
    if not isinstance(resultat, dict):
        raise UpstreamError("La RPC lire_appel a renvoyé un résultat inattendu.")
    return AppelJour.model_validate(resultat)


@router.put("/classes/{classe_id}/appel", response_model=AppelId, summary="Faire ou refaire l'appel d'une séance")
def enregistrer(
    classe_id: UUID, donnees: AppelSaisie, client: DataClient, current_user_id: CurrentUserId
) -> AppelId:
    resultat = appeler(
        client,
        "enregistrer_appel",
        {
            "p_classe_id": str(classe_id),
            "p_matiere_id": str(donnees.matiere_id),
            "p_jour": donnees.jour.isoformat(),
            "p_debut": donnees.heure_debut.isoformat(),
            "p_fin": donnees.heure_fin.isoformat(),
            "p_lignes": [ligne.model_dump(mode="json") for ligne in donnees.absences],
        },
        _MESSAGES,
    )
    return AppelId(id=resultat)


@router.delete("/appels/{appel_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Supprimer un appel")
def supprimer(appel_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(client, "supprimer_appel", {"p_appel_id": str(appel_id)}, _MESSAGES)


@router.get("/classes/{classe_id}/absences", response_model=list[AbsenceRead], summary="Absences d'une classe")
def absences_classe(
    classe_id: UUID, du: date, au: date, client: DataClient, current_user_id: CurrentUserId
) -> list[AbsenceRead]:
    lignes = _liste(
        client,
        "lister_absences",
        {"p_etablissement_id": None, "p_classe_id": str(classe_id), "p_du": du.isoformat(), "p_au": au.isoformat()},
    )
    return [AbsenceRead.model_validate(ligne) for ligne in lignes]


@router.get(
    "/etablissements/{etablissement_id}/absences",
    response_model=list[AbsenceRead],
    summary="Absences de toute l'école",
)
def absences_ecole(
    etablissement_id: UUID, du: date, au: date, client: DataClient, current_user_id: CurrentUserId
) -> list[AbsenceRead]:
    lignes = _liste(
        client,
        "lister_absences",
        {
            "p_etablissement_id": str(etablissement_id),
            "p_classe_id": None,
            "p_du": du.isoformat(),
            "p_au": au.isoformat(),
        },
    )
    return [AbsenceRead.model_validate(ligne) for ligne in lignes]


@router.put(
    "/absences/justification",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Justifier des absences, ou retirer la justification",
)
def justifier(donnees: JustificationUpdate, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(
        client,
        "justifier_absences",
        {
            "p_lignes": [cle.model_dump(mode="json") for cle in donnees.absences],
            "p_justifie": donnees.justifie,
            "p_motif": donnees.motif,
        },
        _MESSAGES,
    )


@router.get("/mes-absences", response_model=list[AbsenceFamille], summary="Absences de l'élève ou d'un enfant suivi")
def mes_absences(
    client: DataClient, current_user_id: CurrentUserId, eleve_id: UUID | None = None
) -> list[AbsenceFamille]:
    lignes = _liste(client, "mes_absences", {"p_eleve_id": str(eleve_id) if eleve_id else None})
    return [AbsenceFamille.model_validate(ligne) for ligne in lignes]
