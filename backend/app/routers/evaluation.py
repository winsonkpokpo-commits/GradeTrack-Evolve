"""Évaluations d'une classe, saisie des notes (0042) et professeur de chaque matière (0043). Règles d'accès dans les fonctions SQL."""
from __future__ import annotations

from datetime import date, datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, status
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.dependencies.auth import CurrentUserId, DataClient
from app.services.rpc_ecole import appeler, appeler_liste

router = APIRouter(prefix="/classes/{classe_id}", tags=["evaluations"])

_MESSAGES = {
    "classe_non_geree": "Vous n'êtes pas autorisé à saisir des notes dans cette classe.",
    "matiere_non_attribuee": "Seul le professeur de cette matière peut modifier ses notes.",
    "attribution_reservee": "Seule l'administration attribue les matières aux professeurs.",
    "professeur_hors_classe": "Ce professeur n'enseigne pas dans cette classe.",
    "annee_close": "L'année de cette classe est close : elle se consulte, mais ne se modifie plus.",
    "periode_close": "Les bulletins de cette période sont clos. La direction peut la rouvrir pour corriger.",
    "evaluation_introuvable": "Cette évaluation n'existe plus. Actualisez la page.",
    "evaluation_invalide": "Évaluation invalide. Vérifiez le type, la date et le barème (1 à 100).",
    "matiere_hors_referentiel": "Cette matière ne fait pas partie du référentiel de la classe.",
    "periode_invalide": "Choisissez une période de cette classe.",
    "bareme_trop_petit": "Une note déjà saisie dépasse ce barème. Corrigez-la d'abord.",
    "composition_existante": "La composition de cette matière existe déjà pour cette période.",
    "note_invalide": "Une note est invalide : elle doit être comprise entre 0 et le barème.",
    "note_publiee_vide": "Cette évaluation est publiée : remplacez la note, ou indiquez absent ou dispensé.",
    "eleve_hors_classe": "Un élève n'est plus inscrit dans la classe. Actualisez la page.",
    "saisie_incomplete": "Il manque des notes : complétez la saisie avant de publier.",
}

TypeEvaluation = Literal["interrogation", "devoir", "composition"]
StatutNote = Literal["note", "absent", "dispense"]
Titre = Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)]


class EvaluationRead(BaseModel):
    id: UUID
    matiere_id: UUID
    matiere_nom: str
    trimestre_id: UUID
    trimestre_nom: str
    type: TypeEvaluation
    titre: str
    date_evaluation: date
    bareme: float
    publiee_le: datetime | None = None
    effectif: int
    saisies: int
    absents: int


class EvaluationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    trimestre_id: UUID
    type: TypeEvaluation
    titre: Titre | None = None
    date_evaluation: date
    bareme: float = Field(default=20, ge=1, le=100)


class EvaluationCreate(EvaluationUpdate):
    matiere_id: UUID


class EvaluationId(BaseModel):
    id: UUID


class NoteEleveRead(BaseModel):
    inscription_id: UUID
    nom: str | None = None
    prenom: str | None = None
    statut: StatutNote | None = None
    valeur: float | None = None


class NoteEleveUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    inscription_id: UUID
    # null : efface la saisie d'un brouillon.
    statut: StatutNote | None
    valeur: float | None = Field(default=None, ge=0, le=100)


class SaisieUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    notes: list[NoteEleveUpdate] = Field(min_length=1, max_length=300)


class PublicationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    publier: bool
    # Marque absents les élèves sans saisie au moment de publier.
    absents: bool = False


class ChangementNote(BaseModel):
    id: int
    cree_le: datetime
    auteur: str | None = None
    action: Literal["publication", "retrait", "modification", "note", "suppression"]
    evaluation: str
    eleve: str | None = None
    avant: str | None = None
    apres: str | None = None


class ProfesseurMatiereRead(BaseModel):
    matiere_id: UUID
    matiere_nom: str
    professeur_id: UUID | None = None
    professeur_nom: str | None = None
    # Vrai si le compte connecté est ce professeur : lui seul modifie les notes.
    a_moi: bool


class Attribution(BaseModel):
    model_config = ConfigDict(extra="forbid")

    matiere_id: UUID
    professeur_id: UUID | None


class AttributionsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    attributions: list[Attribution] = Field(min_length=1, max_length=60)


def _enregistrer(
    client: DataClient, classe_id: UUID, evaluation_id: UUID | None, donnees: EvaluationUpdate
) -> Any:
    matiere = donnees.matiere_id if isinstance(donnees, EvaluationCreate) else None
    return appeler(
        client,
        "enregistrer_evaluation",
        {
            "p_classe_id": str(classe_id),
            "p_evaluation_id": str(evaluation_id) if evaluation_id else None,
            "p_matiere_id": str(matiere) if matiere else None,
            "p_trimestre_id": str(donnees.trimestre_id),
            "p_type": donnees.type,
            "p_titre": donnees.titre,
            "p_date": donnees.date_evaluation.isoformat(),
            "p_bareme": donnees.bareme,
        },
        _MESSAGES,
    )


@router.get("/evaluations", response_model=list[EvaluationRead], summary="Lister les évaluations")
def lister(
    classe_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> list[EvaluationRead]:
    lignes = appeler_liste(client, "lister_evaluations", {"p_classe_id": str(classe_id)}, _MESSAGES)
    return [EvaluationRead.model_validate(l) for l in lignes]


@router.post(
    "/evaluations",
    response_model=EvaluationId,
    status_code=status.HTTP_201_CREATED,
    summary="Créer une évaluation en brouillon",
)
def creer(
    classe_id: UUID, donnees: EvaluationCreate, client: DataClient, current_user_id: CurrentUserId
) -> EvaluationId:
    return EvaluationId(id=_enregistrer(client, classe_id, None, donnees))


@router.put(
    "/evaluations/{evaluation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Modifier une évaluation",
)
def modifier(
    classe_id: UUID,
    evaluation_id: UUID,
    donnees: EvaluationUpdate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    _enregistrer(client, classe_id, evaluation_id, donnees)


@router.delete(
    "/evaluations/{evaluation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Supprimer une évaluation et ses notes",
)
def supprimer(
    classe_id: UUID, evaluation_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> None:
    appeler(client, "supprimer_evaluation", {"p_evaluation_id": str(evaluation_id)}, _MESSAGES)


@router.get(
    "/evaluations/{evaluation_id}/notes",
    response_model=list[NoteEleveRead],
    summary="Lire la grille de saisie",
)
def lire_notes(
    classe_id: UUID, evaluation_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> list[NoteEleveRead]:
    lignes = appeler_liste(
        client, "lister_notes_evaluation", {"p_evaluation_id": str(evaluation_id)}, _MESSAGES
    )
    return [NoteEleveRead.model_validate(l) for l in lignes]


@router.put(
    "/evaluations/{evaluation_id}/notes",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Enregistrer des notes de la grille",
)
def saisir(
    classe_id: UUID,
    evaluation_id: UUID,
    donnees: SaisieUpdate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    appeler(
        client,
        "enregistrer_notes_evaluation",
        {
            "p_evaluation_id": str(evaluation_id),
            "p_notes": [n.model_dump(mode="json") for n in donnees.notes],
        },
        _MESSAGES,
    )


@router.put(
    "/evaluations/{evaluation_id}/publication",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Publier une évaluation, ou la retirer aux élèves",
)
def publier(
    classe_id: UUID,
    evaluation_id: UUID,
    donnees: PublicationUpdate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    appeler(
        client,
        "publier_evaluation",
        {
            "p_evaluation_id": str(evaluation_id),
            "p_publier": donnees.publier,
            "p_absents": donnees.absents,
        },
        _MESSAGES,
    )


@router.get(
    "/journal-notes",
    response_model=list[ChangementNote],
    summary="Lire l'historique des notes publiées",
)
def journal(
    classe_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> list[ChangementNote]:
    lignes = appeler_liste(client, "lister_journal_notes", {"p_classe_id": str(classe_id)}, _MESSAGES)
    return [ChangementNote.model_validate(l) for l in lignes]


@router.get(
    "/professeurs-matieres",
    response_model=list[ProfesseurMatiereRead],
    summary="Lister le professeur de chaque matière",
)
def professeurs_matieres(
    classe_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> list[ProfesseurMatiereRead]:
    lignes = appeler_liste(
        client, "lister_professeurs_matieres", {"p_classe_id": str(classe_id)}, _MESSAGES
    )
    return [ProfesseurMatiereRead.model_validate(l) for l in lignes]


@router.put(
    "/professeurs-matieres",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Attribuer des matières aux professeurs de la classe",
)
def attribuer(
    classe_id: UUID, donnees: AttributionsUpdate, client: DataClient, current_user_id: CurrentUserId
) -> None:
    appeler(
        client,
        "attribuer_matieres",
        {
            "p_classe_id": str(classe_id),
            "p_attributions": [a.model_dump(mode="json") for a in donnees.attributions],
        },
        _MESSAGES,
    )
