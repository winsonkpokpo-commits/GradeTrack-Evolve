"""Exercices de classe en trois niveaux (0063). Droits en SQL.

L'IA ne reçoit que le texte de cours donné par le professeur ; sa proposition n'est pas
enregistrée ici : elle revient au professeur, qui la relit avant d'envoyer.
"""
from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, status
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.core.errors import AppError, UpstreamError
from app.db.rest_client import SupabaseRestClient
from app.dependencies.auth import CurrentUserId, DataClient
from app.routers.generation import ClientIaDep
from app.routers.quiz_classe import GENERATIONS_PAR_JOUR, PropositionCreate
from app.schemas.exercice import Bilan, NiveauTravail
from app.services.eleve import get_profil_eleve
from app.services.exercice_niveaux import ecrire_trois_niveaux
from app.services.ia import IaIndisponibleError
from app.services.langue_vivante import langue_etudiee
from app.services.niveau import decider
from app.services.rpc_ecole import appeler

router = APIRouter(tags=["exercices de classe"])

_MESSAGES = {
    "classe_non_geree": "Vous n'avez pas accès à cette classe.",
    "cahier_non_autorise": "Seul le professeur de cette matière crée ses exercices.",
    "annee_close": "L'année de cette classe est close : elle se consulte, mais ne se modifie plus.",
    "ia_quota_reached": f"Vous avez utilisé vos {GENERATIONS_PAR_JOUR} demandes du jour à Eureka. "
    "Elles reviennent demain ; vous pouvez écrire l'exercice vous-même.",
    "exercice_introuvable": "Cet exercice n'existe plus. Actualisez la page.",
    "exercice_invalide": "Exercice incomplet : un titre, et pour chaque niveau un énoncé et des questions avec corrigé et résultat.",
    "exercices_pleins": "Cette classe a déjà 100 exercices : retirez-en avant d'en créer.",
    "exercice_envoye": "Cet exercice est déjà envoyé : il ne change plus.",
    "bilan_invalide": "Bilan invalide. Actualisez la page.",
}

Indice = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=800)]


class QuestionVue(BaseModel):
    """Question telle que l'élève la reçoit."""

    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)

    enonce: str = Field(min_length=1, max_length=1500)
    # Du plus léger au plus précis.
    indices: list[Indice] = Field(max_length=3)
    corrige: str = Field(min_length=1, max_length=3000)
    reponse: str = Field(min_length=1, max_length=500)


class QuestionClasse(QuestionVue):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    # False : Eureka n'a pas retrouvé ce résultat. null : écrite ou reprise par le professeur.
    confirmee: bool | None = None


class VersionVue(BaseModel):
    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)

    enonce: str = Field(min_length=1, max_length=4000)
    questions: list[QuestionVue] = Field(min_length=1, max_length=8)


class VersionClasse(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    enonce: str = Field(min_length=1, max_length=4000)
    questions: list[QuestionClasse] = Field(min_length=1, max_length=8)


class NiveauxVus(BaseModel):
    bases: VersionVue
    consolider: VersionVue
    approfondir: VersionVue


class NiveauxClasse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    bases: VersionClasse
    consolider: VersionClasse
    approfondir: VersionClasse


class ExerciceSaisie(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    matiere_id: UUID
    titre: str = Field(min_length=1, max_length=120)
    niveaux: NiveauxClasse


class PropositionExercice(BaseModel):
    titre: str
    niveaux: NiveauxClasse
    restantes: int


class ExerciceId(BaseModel):
    id: UUID


class ExerciceResume(BaseModel):
    id: UUID
    matiere_id: UUID
    matiere: str
    titre: str
    # null : brouillon.
    publie_le: datetime | None = None
    modifiable: bool
    nb_eleves: int
    nb_faits: int


Bilans = dict[NiveauTravail, Bilan]


class EleveExercice(BaseModel):
    eleve_id: UUID
    nom: str | None = None
    prenom: str | None = None
    # Ce que l'élève a dit de chaque version faite.
    bilans: Bilans


class ExerciceClasseRead(BaseModel):
    id: UUID
    matiere_id: UUID
    matiere: str
    titre: str
    publie_le: datetime | None = None
    modifiable: bool
    niveaux: NiveauxClasse
    eleves: list[EleveExercice]


class MonExercice(BaseModel):
    id: UUID
    matiere: str
    titre: str
    publie_le: datetime
    bilans: Bilans


class MonExerciceOuvert(BaseModel):
    id: UUID
    matiere: str
    titre: str
    niveaux: NiveauxVus
    bilans: Bilans
    conseil: NiveauTravail
    # null : aucune note encore, rien à expliquer.
    raison: str | None = None


class BilanSaisie(BaseModel):
    model_config = ConfigDict(extra="forbid")

    niveau: NiveauTravail
    bilan: Bilan


def _lire(client: SupabaseRestClient, nom: str, parametres: dict[str, Any], attendu: type) -> Any:
    resultat = appeler(client, nom, parametres, _MESSAGES)
    if not isinstance(resultat, attendu):
        raise UpstreamError(f"La RPC {nom} a renvoyé un résultat inattendu.")
    return resultat


@router.get("/classes/{classe_id}/exercices", response_model=list[ExerciceResume], summary="Exercices d'une classe")
def lister(classe_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> list[ExerciceResume]:
    lignes = _lire(client, "lister_exercices_classe", {"p_classe_id": str(classe_id)}, list)
    return [ExerciceResume.model_validate(x) for x in lignes]


@router.post(
    "/classes/{classe_id}/exercices/proposition",
    response_model=PropositionExercice,
    summary="Proposer un exercice en trois niveaux (IA)",
)
def proposer(
    classe_id: UUID,
    donnees: PropositionCreate,
    client: DataClient,
    current_user_id: CurrentUserId,
    client_ia: ClientIaDep,
) -> PropositionExercice:
    if client_ia is None:
        raise IaIndisponibleError("La proposition automatique n'est pas encore activée sur ce serveur.")
    langue = langue_etudiee(client, donnees.matiere_id)
    restantes = appeler(
        client,
        "reserver_ia_professeur",
        {"p_classe_id": str(classe_id), "p_matiere_id": str(donnees.matiere_id), "p_limite": GENERATIONS_PAR_JOUR},
        _MESSAGES,
    )
    try:
        ecrit = ecrire_trois_niveaux(client_ia, donnees.cours, langue)
        if ecrit is None:
            raise IaIndisponibleError("Eureka n'a pas réussi les trois niveaux. Réessayez avec un cours plus complet.")
    except AppError:
        appeler(client, "annuler_ia_professeur", {}, _MESSAGES)
        raise
    titre, versions = ecrit
    niveaux = {
        niveau: {
            "enonce": version.enonce,
            "questions": [
                q.model_dump(exclude={"passage_id"}) | {"confirmee": sure}
                for q, sure in zip(version.questions, avis, strict=True)
            ],
        }
        for niveau, (version, avis) in versions.items()
    }
    return PropositionExercice(titre=titre, niveaux=NiveauxClasse.model_validate(niveaux), restantes=int(restantes))


def _enregistrer(
    client: SupabaseRestClient, exercice_id: UUID | None, classe_id: UUID, donnees: ExerciceSaisie
) -> ExerciceId:
    parametres = {
        "p_exercice_id": str(exercice_id) if exercice_id else None,
        "p_classe_id": str(classe_id),
        "p_matiere_id": str(donnees.matiere_id),
        "p_titre": donnees.titre,
        "p_niveaux": donnees.niveaux.model_dump(),
    }
    return ExerciceId(id=appeler(client, "enregistrer_exercice_classe", parametres, _MESSAGES))


@router.post(
    "/classes/{classe_id}/exercices",
    response_model=ExerciceId,
    status_code=status.HTTP_201_CREATED,
    summary="Créer un brouillon d'exercice",
)
def creer(classe_id: UUID, donnees: ExerciceSaisie, client: DataClient, current_user_id: CurrentUserId) -> ExerciceId:
    return _enregistrer(client, None, classe_id, donnees)


@router.put(
    "/classes/{classe_id}/exercices/{exercice_id}", response_model=ExerciceId, summary="Modifier un brouillon d'exercice"
)
def modifier(
    classe_id: UUID, exercice_id: UUID, donnees: ExerciceSaisie, client: DataClient, current_user_id: CurrentUserId
) -> ExerciceId:
    return _enregistrer(client, exercice_id, classe_id, donnees)


@router.get(
    "/exercices-classe/{exercice_id}", response_model=ExerciceClasseRead, summary="Un exercice et le travail des élèves"
)
def lire(exercice_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> ExerciceClasseRead:
    return ExerciceClasseRead.model_validate(
        _lire(client, "lire_exercice_classe", {"p_exercice_id": str(exercice_id)}, dict)
    )


@router.post(
    "/exercices-classe/{exercice_id}/envoi", status_code=status.HTTP_204_NO_CONTENT, summary="Envoyer l'exercice à la classe"
)
def publier(exercice_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(client, "publier_exercice_classe", {"p_exercice_id": str(exercice_id)}, _MESSAGES)


@router.delete(
    "/exercices-classe/{exercice_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Supprimer un exercice de classe"
)
def supprimer(exercice_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(client, "supprimer_exercice_classe", {"p_exercice_id": str(exercice_id)}, _MESSAGES)


@router.get("/mes-exercices", response_model=list[MonExercice], summary="Exercices envoyés à l'élève")
def mes_exercices(client: DataClient, current_user_id: CurrentUserId) -> list[MonExercice]:
    return [MonExercice.model_validate(x) for x in _lire(client, "mes_exercices_classe", {}, list)]


@router.get(
    "/mes-exercices/{exercice_id}",
    response_model=MonExerciceOuvert,
    summary="Ouvrir un exercice, avec le niveau conseillé par les règles (sans IA)",
)
def ouvrir(exercice_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> MonExerciceOuvert:
    exercice = _lire(client, "ouvrir_exercice_classe", {"p_exercice_id": str(exercice_id)}, dict)
    notes = client.select_many(
        "note",
        columns="valeur,coefficient,date_evaluation",
        filters={
            "eleve_id": str(get_profil_eleve(client, current_user_id)["id"]),
            "matiere_id": str(exercice["matiere_id"]),
        },
    )
    conseil = decider(notes, [])
    return MonExerciceOuvert.model_validate(
        exercice | {"conseil": conseil.niveau, "raison": conseil.raison if notes else None}
    )


@router.put(
    "/mes-exercices/{exercice_id}/bilan", status_code=status.HTTP_204_NO_CONTENT, summary="Dire si l'exercice est réussi"
)
def noter(exercice_id: UUID, donnees: BilanSaisie, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(
        client,
        "noter_exercice_classe",
        {"p_exercice_id": str(exercice_id), "p_niveau": donnees.niveau, "p_bilan": donnees.bilan},
        _MESSAGES,
    )
