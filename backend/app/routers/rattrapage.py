"""Séance de rattrapage d'un quiz de classe (0065). Droits et correction en SQL.

La proposition de l'IA n'est pas enregistrée ici : elle revient au professeur, qui la relit.
"""
from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.core.errors import AppError, UpstreamError
from app.db.rest_client import SupabaseRestClient
from app.dependencies.auth import CurrentUserId, DataClient
from app.routers.generation import ClientIaDep
from app.routers.quiz_classe import GENERATIONS_PAR_JOUR, QuizRead, ReponseSaisie
from app.services.ia import IaIndisponibleError
from app.services.langue_vivante import langue_etudiee
from app.services.rattrapage import ecrire_rattrapage, questions_a_reprendre
from app.services.rpc_ecole import appeler

router = APIRouter(tags=["rattrapage"])

_MESSAGES = {
    "cahier_non_autorise": "Seul le professeur de cette matière prépare le rattrapage.",
    "annee_close": "L'année de cette classe est close : elle se consulte, mais ne se modifie plus.",
    "ia_quota_reached": f"Vous avez utilisé vos {GENERATIONS_PAR_JOUR} demandes du jour à Eureka. Elles reviennent demain.",
    "quiz_introuvable": "Ce quiz n'existe plus. Actualisez la page.",
    "rattrapage_introuvable": "Cette séance n'existe plus. Actualisez la page.",
    "rattrapage_invalide": "Séance incomplète : chaque étape a un rappel, un exemple et une question avec des choix différents.",
    "rattrapage_envoye": "Cette séance est déjà envoyée : elle ne change plus.",
    "reponses_invalides": "Réponses invalides. Actualisez la page.",
}

Choix = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class EtapeVue(BaseModel):
    """Étape telle que l'élève la reçoit : l'écran corrige tout de suite."""

    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)

    # La question ratée du quiz.
    question_id: UUID
    rappel: str = Field(min_length=1, max_length=1500)
    exemple: str = Field(min_length=1, max_length=2000)
    enonce: str = Field(min_length=1, max_length=500)
    choix: list[Choix] = Field(min_length=2, max_length=5)
    # Numéro du bon choix, à partir de 1.
    bonne: int = Field(ge=1, le=5)
    explication: str = Field(min_length=1, max_length=1000)


class Etape(EtapeVue):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    # False : Eureka n'a pas retrouvé cette réponse. null : reprise par le professeur.
    confirmee: bool | None = None


class RattrapageSaisie(BaseModel):
    model_config = ConfigDict(extra="forbid")

    etapes: list[Etape] = Field(min_length=1, max_length=5)


class PropositionRattrapage(BaseModel):
    etapes: list[Etape]
    restantes: int


class EleveRattrapage(BaseModel):
    eleve_id: UUID
    nom: str | None = None
    prenom: str | None = None
    a_reprendre: int
    # null : pas encore fait.
    bonnes: int | None = None
    total: int | None = None


class RattrapageRead(BaseModel):
    etapes: list[Etape]
    # null : brouillon.
    publie_le: datetime | None = None
    modifiable: bool
    eleves: list[EleveRattrapage]


class MonRattrapage(BaseModel):
    id: UUID
    matiere: str
    titre: str
    nb_etapes: int
    bonnes: int | None = None
    total: int | None = None


class RattrapageOuvert(BaseModel):
    id: UUID
    matiere: str
    titre: str
    etapes: list[EtapeVue]


class PassageCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # Le premier essai de chaque étape.
    reponses: list[ReponseSaisie] = Field(min_length=1, max_length=5)


class PassageRead(BaseModel):
    bonnes: int
    total: int


def _lire(client: SupabaseRestClient, nom: str, parametres: dict[str, Any], attendu: type) -> Any:
    resultat = appeler(client, nom, parametres, _MESSAGES)
    if not isinstance(resultat, attendu):
        raise UpstreamError(f"La RPC {nom} a renvoyé un résultat inattendu.")
    return resultat


@router.post(
    "/classes/{classe_id}/quiz/{quiz_id}/rattrapage/proposition",
    response_model=PropositionRattrapage,
    summary="Proposer une séance sur les questions les plus ratées (IA)",
)
def proposer(
    classe_id: UUID, quiz_id: UUID, client: DataClient, current_user_id: CurrentUserId, client_ia: ClientIaDep
) -> PropositionRattrapage:
    if client_ia is None:
        raise IaIndisponibleError("La proposition automatique n'est pas encore activée sur ce serveur.")
    quiz = QuizRead.model_validate(_lire(client, "lire_quiz_classe", {"p_quiz_id": str(quiz_id)}, dict))
    questions = questions_a_reprendre([q.model_dump() for q in quiz.questions])
    if not questions:
        raise HTTPException(status_code=422, detail="Aucune question à reprendre : la classe a compris ce quiz.")
    langue = langue_etudiee(client, quiz.matiere_id)
    restantes = appeler(
        client,
        "reserver_ia_professeur",
        {"p_classe_id": str(classe_id), "p_matiere_id": str(quiz.matiere_id), "p_limite": GENERATIONS_PAR_JOUR},
        _MESSAGES,
    )
    try:
        etapes = ecrire_rattrapage(client_ia, questions, langue)
        if not etapes:
            raise IaIndisponibleError("Eureka n'a rien proposé d'exploitable. Réessayez dans un instant.")
    except AppError:
        appeler(client, "annuler_ia_professeur", {}, _MESSAGES)
        raise
    return PropositionRattrapage(etapes=[Etape.model_validate(e) for e in etapes], restantes=int(restantes))


@router.get("/quiz-classe/{quiz_id}/rattrapage", response_model=RattrapageRead | None, summary="La séance d'un quiz, ou null")
def lire(quiz_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> RattrapageRead | None:
    seance = appeler(client, "lire_rattrapage", {"p_quiz_id": str(quiz_id)}, _MESSAGES)
    return RattrapageRead.model_validate(seance) if seance else None


@router.put("/quiz-classe/{quiz_id}/rattrapage", status_code=status.HTTP_204_NO_CONTENT, summary="Enregistrer le brouillon")
def enregistrer(quiz_id: UUID, donnees: RattrapageSaisie, client: DataClient, current_user_id: CurrentUserId) -> None:
    parametres = {"p_quiz_id": str(quiz_id), "p_etapes": [e.model_dump(mode="json") for e in donnees.etapes]}
    appeler(client, "enregistrer_rattrapage", parametres, _MESSAGES)


@router.post("/quiz-classe/{quiz_id}/rattrapage/envoi", status_code=status.HTTP_204_NO_CONTENT, summary="Envoyer la séance")
def publier(quiz_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(client, "publier_rattrapage", {"p_quiz_id": str(quiz_id)}, _MESSAGES)


@router.delete("/quiz-classe/{quiz_id}/rattrapage", status_code=status.HTTP_204_NO_CONTENT, summary="Supprimer la séance")
def supprimer(quiz_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(client, "supprimer_rattrapage", {"p_quiz_id": str(quiz_id)}, _MESSAGES)


@router.get("/mes-rattrapages", response_model=list[MonRattrapage], summary="Séances de rattrapage de l'élève")
def mes_rattrapages(client: DataClient, current_user_id: CurrentUserId) -> list[MonRattrapage]:
    return [MonRattrapage.model_validate(r) for r in _lire(client, "mes_rattrapages", {}, list)]


@router.get(
    "/mes-rattrapages/{rattrapage_id}", response_model=RattrapageOuvert, summary="Les étapes des questions ratées par l'élève"
)
def ouvrir(rattrapage_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> RattrapageOuvert:
    return RattrapageOuvert.model_validate(
        _lire(client, "ouvrir_rattrapage", {"p_rattrapage_id": str(rattrapage_id)}, dict)
    )


@router.post("/mes-rattrapages/{rattrapage_id}/passage", response_model=PassageRead, summary="Terminer la séance")
def rendre(
    rattrapage_id: UUID, donnees: PassageCreate, client: DataClient, current_user_id: CurrentUserId
) -> PassageRead:
    parametres = {
        "p_rattrapage_id": str(rattrapage_id),
        "p_reponses": [r.model_dump(mode="json") for r in donnees.reponses],
    }
    return PassageRead.model_validate(_lire(client, "rendre_rattrapage", parametres, dict))
