"""Cahier de texte, documents de classe et annonces (0048). Droits et dates en SQL."""
from __future__ import annotations

from datetime import date, datetime
from typing import Any
from uuid import UUID

from fastapi import APIRouter, status
from pydantic import BaseModel, ConfigDict, Field

from app.core.errors import UpstreamError
from app.db.rest_client import SupabaseRestClient
from app.dependencies.auth import CurrentUserId, DataClient
from app.services.rpc_ecole import appeler

router = APIRouter(tags=["cahier de texte"])

_MESSAGES = {
    "classe_non_geree": "Vous n'avez pas accès au cahier de texte de cette classe.",
    "cahier_non_autorise": "Seul le professeur de cette matière écrit dans son cahier de texte.",
    "annee_close": "L'année de cette classe est close : elle se consulte, mais ne se modifie plus.",
    "date_invalide": "Date impossible : 60 jours en arrière et 30 jours en avance au plus.",
    "texte_invalide": "Écrivez ce qui a été fait ou le travail à faire (4 000 et 1 000 caractères au plus).",
    "echeance_invalide": "Le travail à faire demande une date, le jour du cours ou après.",
    "cahier_introuvable": "Cette séance n'existe plus. Actualisez la page.",
    "document_invalide": "Document invalide : un titre, et soit un lien http(s), soit un texte de 20 000 caractères au plus.",
    "documents_pleins": "Cette classe a déjà 100 documents : retirez-en avant d'en ajouter.",
    "document_introuvable": "Ce document n'existe plus. Actualisez la page.",
    "parent_link_required": "Aucun lien actif avec cet élève.",
    "travail_introuvable": "Ce travail n'existe plus. Actualisez la page.",
    "annonce_reservee": "Seuls le directeur et le censeur publient les annonces.",
    "annonce_invalide": "Annonce invalide : un titre de 120 caractères et un message de 2 000 au plus.",
    "cible_invalide": "Choisissez toute l'école, un de ses niveaux ou une de ses classes.",
    "annonce_introuvable": "Cette annonce n'existe plus. Actualisez la page.",
}


class IdRead(BaseModel):
    id: UUID


class MatiereCahier(BaseModel):
    matiere_id: UUID
    nom: str


class SeanceCahier(BaseModel):
    id: UUID
    matiere_id: UUID
    matiere: str
    jour: date
    contenu: str | None = None
    travail: str | None = None
    a_rendre_le: date | None = None
    modifiable: bool


class CoursFamille(BaseModel):
    """Cours préparé et envoyé par le professeur (0056)."""

    nb_points: int
    nb_fiches: int
    nb_questions: int
    # Déjà dans ce carnet de l'élève ; toujours null pour un parent.
    carnet_id: UUID | None = None


class CoursProfesseur(BaseModel):
    nb_points: int
    nb_fiches: int
    nb_questions: int
    # null : à relire.
    publie_le: datetime | None = None
    nb_eleves: int


class DocumentFamille(BaseModel):
    id: UUID
    matiere_id: UUID
    matiere: str
    titre: str
    # L'un ou l'autre.
    url: str | None = None
    contenu: str | None = None
    le: datetime
    cours: CoursFamille | None = None


class DocumentClasse(DocumentFamille):
    modifiable: bool
    cours: CoursProfesseur | None = None  # type: ignore[assignment]


class CahierRead(BaseModel):
    # Matières où le compte connecté peut écrire.
    matieres: list[MatiereCahier]
    seances: list[SeanceCahier]
    documents: list[DocumentClasse]


class CahierSaisie(BaseModel):
    model_config = ConfigDict(extra="forbid")

    matiere_id: UUID
    jour: date
    contenu: str | None = Field(default=None, max_length=5000)
    travail: str | None = Field(default=None, max_length=1500)
    a_rendre_le: date | None = None


class DocumentSaisie(BaseModel):
    model_config = ConfigDict(extra="forbid")

    matiere_id: UUID
    titre: str = Field(max_length=300)
    url: str | None = Field(default=None, max_length=2500)
    contenu: str | None = Field(default=None, max_length=25_000)


class TravailFamille(BaseModel):
    id: UUID
    matiere: str
    travail: str
    a_rendre_le: date
    donne_le: date
    fait: bool


class SeanceFamille(BaseModel):
    id: UUID
    matiere: str
    jour: date
    contenu: str


class MonCahierRead(BaseModel):
    travaux: list[TravailFamille]
    seances: list[SeanceFamille]
    documents: list[DocumentFamille]


class FaitUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    fait: bool


class ClasseCible(BaseModel):
    id: UUID
    nom: str


class AnnonceRead(BaseModel):
    id: UUID
    titre: str
    message: str
    # Les deux null : toute l'école.
    classe: str | None = None
    niveau: str | None = None
    le: datetime


class AnnoncesEcole(BaseModel):
    etablissement_id: UUID
    etablissement: str
    peut_publier: bool
    classes: list[ClasseCible]
    niveaux: list[str]
    annonces: list[AnnonceRead]


class AnnonceSaisie(BaseModel):
    model_config = ConfigDict(extra="forbid")

    classe_id: UUID | None = None
    niveau: str | None = Field(default=None, max_length=50)
    titre: str = Field(max_length=300)
    message: str = Field(max_length=3000)


def _lire(client: SupabaseRestClient, nom: str, parametres: dict[str, Any], attendu: type) -> Any:
    resultat = appeler(client, nom, parametres, _MESSAGES)
    if not isinstance(resultat, attendu):
        raise UpstreamError(f"La RPC {nom} a renvoyé un résultat inattendu.")
    return resultat


@router.get("/classes/{classe_id}/cahier", response_model=CahierRead, summary="Cahier de texte d'une classe")
def lire(classe_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> CahierRead:
    return CahierRead.model_validate(_lire(client, "lire_cahier", {"p_classe_id": str(classe_id)}, dict))


@router.put("/classes/{classe_id}/cahier", response_model=IdRead, summary="Écrire la séance d'un jour")
def enregistrer(
    classe_id: UUID, donnees: CahierSaisie, client: DataClient, current_user_id: CurrentUserId
) -> IdRead:
    saisie = donnees.model_dump(mode="json")
    return IdRead(
        id=appeler(
            client,
            "enregistrer_cahier",
            {"p_classe_id": str(classe_id)} | {f"p_{cle}": valeur for cle, valeur in saisie.items()},
            _MESSAGES,
        )
    )


@router.delete("/cahier/{cahier_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Retirer une séance")
def supprimer(cahier_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(client, "supprimer_cahier", {"p_cahier_id": str(cahier_id)}, _MESSAGES)


@router.post(
    "/classes/{classe_id}/documents",
    response_model=IdRead,
    status_code=status.HTTP_201_CREATED,
    summary="Partager un document avec la classe",
)
def ajouter_document(
    classe_id: UUID, donnees: DocumentSaisie, client: DataClient, current_user_id: CurrentUserId
) -> IdRead:
    saisie = donnees.model_dump(mode="json")
    return IdRead(
        id=appeler(
            client,
            "ajouter_document_classe",
            {"p_classe_id": str(classe_id)} | {f"p_{cle}": valeur for cle, valeur in saisie.items()},
            _MESSAGES,
        )
    )


@router.delete(
    "/documents-classe/{document_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Retirer un document"
)
def supprimer_document(document_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(client, "supprimer_document_classe", {"p_document_id": str(document_id)}, _MESSAGES)


@router.get("/mon-cahier", response_model=MonCahierRead, summary="Travail à faire, séances et documents")
def mon_cahier(
    client: DataClient, current_user_id: CurrentUserId, eleve_id: UUID | None = None
) -> MonCahierRead:
    return MonCahierRead.model_validate(
        _lire(client, "mon_cahier", {"p_eleve_id": str(eleve_id) if eleve_id else None}, dict)
    )


@router.put(
    "/mon-cahier/travaux/{cahier_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Cocher un travail fait"
)
def cocher(cahier_id: UUID, donnees: FaitUpdate, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(client, "cocher_travail", {"p_cahier_id": str(cahier_id), "p_fait": donnees.fait}, _MESSAGES)


@router.get("/annonces", response_model=list[AnnoncesEcole], summary="Annonces des écoles où je travaille")
def lister_annonces(client: DataClient, current_user_id: CurrentUserId) -> list[AnnoncesEcole]:
    return [AnnoncesEcole.model_validate(e) for e in _lire(client, "lister_annonces", {}, list)]


@router.post(
    "/etablissements/{etablissement_id}/annonces",
    response_model=IdRead,
    status_code=status.HTTP_201_CREATED,
    summary="Publier une annonce",
)
def publier_annonce(
    etablissement_id: UUID, donnees: AnnonceSaisie, client: DataClient, current_user_id: CurrentUserId
) -> IdRead:
    saisie = donnees.model_dump(mode="json")
    return IdRead(
        id=appeler(
            client,
            "publier_annonce",
            {"p_etablissement_id": str(etablissement_id)} | {f"p_{cle}": valeur for cle, valeur in saisie.items()},
            _MESSAGES,
        )
    )


@router.delete("/annonces/{annonce_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Retirer une annonce")
def supprimer_annonce(annonce_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(client, "supprimer_annonce", {"p_annonce_id": str(annonce_id)}, _MESSAGES)
