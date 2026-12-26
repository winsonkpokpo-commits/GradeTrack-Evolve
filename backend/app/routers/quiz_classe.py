"""Élèves à surveiller et quiz de classe (0049). Droits et correction en SQL.

L'IA ne reçoit que le texte de cours donné par le professeur, et ses questions ne sont
jamais enregistrées ici : elles reviennent au professeur, qui les relit avant d'envoyer.
"""
from __future__ import annotations

from datetime import date, datetime
from typing import Any
from uuid import UUID

from fastapi import APIRouter, status
from pydantic import BaseModel, ConfigDict, Field

from app.core.errors import AppError, UpstreamError
from app.db.rest_client import SupabaseRestClient
from app.dependencies.auth import CurrentUserId, DataClient
from app.routers.generation import ClientIaDep
from app.services.ia import TEXTE_MAX, IaIndisponibleError, generer_quiz_classe
from app.services.langue_vivante import langue_etudiee
from app.services.rpc_ecole import appeler

router = APIRouter(tags=["quiz de classe"])

# Propositions de quiz, préparations de cours et photos lues, ensemble. Plafond SQL (0049) : 50.
GENERATIONS_PAR_JOUR = 20

_MESSAGES = {
    "classe_non_geree": "Vous n'avez pas accès à cette classe.",
    "cahier_non_autorise": "Seul le professeur de cette matière crée ses quiz.",
    "annee_close": "L'année de cette classe est close : elle se consulte, mais ne se modifie plus.",
    "ia_quota_reached": f"Vous avez utilisé vos {GENERATIONS_PAR_JOUR} demandes du jour à Eureka. "
    "Elles reviennent demain ; vous pouvez écrire les questions vous-même.",
    "quiz_introuvable": "Ce quiz n'existe plus. Actualisez la page.",
    "quiz_invalide": "Quiz invalide : un titre, 1 à 20 questions, et 2 à 5 choix différents par question.",
    "quiz_pleins": "Cette classe a déjà 100 quiz : retirez-en avant d'en créer.",
    "quiz_envoye": "Ce quiz est déjà envoyé : ses questions ne changent plus.",
    "quiz_deja_rendu": "Vous avez déjà répondu à ce quiz.",
    "reponses_invalides": "Réponses invalides. Actualisez la page.",
    "parent_link_required": "Aucun lien actif avec cet élève.",
}


class Baisse(BaseModel):
    matiere: str
    avant: float
    apres: float


class MatiereFaible(BaseModel):
    matiere: str
    moyenne: float


class NoteRecente(BaseModel):
    jour: date
    matiere: str
    # Sur 20.
    valeur: float


class EleveASurveiller(BaseModel):
    eleve_id: UUID
    nom: str | None = None
    prenom: str | None = None
    classe_id: UUID
    classe: str
    urgent: bool
    # Notes des 90 derniers jours ; null avec moins de 3 notes.
    moyenne: float | None = None
    baisses: list[Baisse]
    faibles: list[MatiereFaible]
    # 30 derniers jours.
    absences: int
    non_justifiees: int
    # 60 derniers jours.
    evaluations_manquees: int
    notes: list[NoteRecente]


class QuestionSaisie(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enonce: str = Field(max_length=600)
    choix: list[str] = Field(min_length=2, max_length=5)
    # Numéro du bon choix, à partir de 1.
    bonne: int = Field(ge=1, le=5)
    explication: str | None = Field(default=None, max_length=1200)


class QuizSaisie(BaseModel):
    model_config = ConfigDict(extra="forbid")

    matiere_id: UUID
    titre: str = Field(max_length=200)
    questions: list[QuestionSaisie] = Field(min_length=1, max_length=20)


class PropositionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    matiere_id: UUID
    cours: str = Field(min_length=80, max_length=TEXTE_MAX)


class PropositionRead(BaseModel):
    questions: list[QuestionSaisie]
    restantes: int


class QuizId(BaseModel):
    id: UUID


class QuizResume(BaseModel):
    id: UUID
    matiere_id: UUID
    matiere: str
    titre: str
    # null : brouillon.
    publie_le: datetime | None = None
    modifiable: bool
    nb_questions: int
    nb_eleves: int
    nb_copies: int
    # Pourcentage de bonnes réponses ; null sans copie.
    reussite: float | None = None


class QuestionResultat(BaseModel):
    id: UUID
    enonce: str
    choix: list[str]
    bonne: int
    explication: str | None = None
    nb_reponses: int
    repartition: list[int]


class EleveQuiz(BaseModel):
    eleve_id: UUID
    nom: str | None = None
    prenom: str | None = None
    bonnes: int | None = None


class QuizRead(BaseModel):
    id: UUID
    matiere_id: UUID
    matiere: str
    titre: str
    publie_le: datetime | None = None
    modifiable: bool
    questions: list[QuestionResultat]
    eleves: list[EleveQuiz]


class MonQuiz(BaseModel):
    id: UUID
    matiere: str
    titre: str
    publie_le: datetime
    nb_questions: int
    # null : pas encore fait.
    bonnes: int | None = None


class QuestionEleve(BaseModel):
    id: UUID
    enonce: str
    choix: list[str]
    # Seulement une fois le quiz rendu.
    bonne: int | None = None
    explication: str | None = None
    reponse: int | None = None


class CopieRead(BaseModel):
    id: UUID
    matiere: str
    titre: str
    bonnes: int | None = None
    questions: list[QuestionEleve]


class ReponseSaisie(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: UUID
    choix: int = Field(ge=1, le=5)


class CopieCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reponses: list[ReponseSaisie] = Field(max_length=20)


def _lire(client: SupabaseRestClient, nom: str, parametres: dict[str, Any], attendu: type) -> Any:
    resultat = appeler(client, nom, parametres, _MESSAGES)
    if not isinstance(resultat, attendu):
        raise UpstreamError(f"La RPC {nom} a renvoyé un résultat inattendu.")
    return resultat


def _signaux(client: SupabaseRestClient, etablissement: UUID | None, classe: UUID | None) -> list[EleveASurveiller]:
    parametres = {
        "p_etablissement_id": str(etablissement) if etablissement else None,
        "p_classe_id": str(classe) if classe else None,
    }
    return [EleveASurveiller.model_validate(e) for e in _lire(client, "eleves_a_surveiller", parametres, list)]


@router.get("/classes/{classe_id}/a-surveiller", response_model=list[EleveASurveiller], summary="Élèves à surveiller")
def a_surveiller_classe(
    classe_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> list[EleveASurveiller]:
    return _signaux(client, None, classe_id)


@router.get(
    "/etablissements/{etablissement_id}/a-surveiller",
    response_model=list[EleveASurveiller],
    summary="Élèves à surveiller dans toute l'école",
)
def a_surveiller_ecole(
    etablissement_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> list[EleveASurveiller]:
    return _signaux(client, etablissement_id, None)


@router.get("/classes/{classe_id}/quiz", response_model=list[QuizResume], summary="Quiz d'une classe")
def lister(classe_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> list[QuizResume]:
    lignes = _lire(client, "lister_quiz_classe", {"p_classe_id": str(classe_id)}, list)
    return [QuizResume.model_validate(q) for q in lignes]


@router.post("/classes/{classe_id}/quiz/proposition", response_model=PropositionRead, summary="Proposer des questions (IA)")
def proposer(
    classe_id: UUID,
    donnees: PropositionCreate,
    client: DataClient,
    current_user_id: CurrentUserId,
    client_ia: ClientIaDep,
) -> PropositionRead:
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
        questions = generer_quiz_classe(client_ia, donnees.cours, langue)
        if not questions:
            raise IaIndisponibleError("Eureka n'a rien proposé d'exploitable. Réessayez avec un cours plus complet.")
    except AppError:
        appeler(client, "annuler_ia_professeur", {}, _MESSAGES)
        raise
    return PropositionRead(questions=[QuestionSaisie.model_validate(q) for q in questions], restantes=int(restantes))


def _enregistrer(client: SupabaseRestClient, quiz_id: UUID | None, classe_id: UUID, donnees: QuizSaisie) -> QuizId:
    return QuizId(
        id=appeler(
            client,
            "enregistrer_quiz_classe",
            {
                "p_quiz_id": str(quiz_id) if quiz_id else None,
                "p_classe_id": str(classe_id),
                "p_matiere_id": str(donnees.matiere_id),
                "p_titre": donnees.titre,
                "p_questions": [q.model_dump() for q in donnees.questions],
            },
            _MESSAGES,
        )
    )


@router.post(
    "/classes/{classe_id}/quiz", response_model=QuizId, status_code=status.HTTP_201_CREATED, summary="Créer un brouillon"
)
def creer(classe_id: UUID, donnees: QuizSaisie, client: DataClient, current_user_id: CurrentUserId) -> QuizId:
    return _enregistrer(client, None, classe_id, donnees)


@router.put("/classes/{classe_id}/quiz/{quiz_id}", response_model=QuizId, summary="Modifier un brouillon")
def modifier(
    classe_id: UUID, quiz_id: UUID, donnees: QuizSaisie, client: DataClient, current_user_id: CurrentUserId
) -> QuizId:
    return _enregistrer(client, quiz_id, classe_id, donnees)


@router.get("/quiz-classe/{quiz_id}", response_model=QuizRead, summary="Questions et résultats d'un quiz")
def lire(quiz_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> QuizRead:
    return QuizRead.model_validate(_lire(client, "lire_quiz_classe", {"p_quiz_id": str(quiz_id)}, dict))


@router.post("/quiz-classe/{quiz_id}/envoi", status_code=status.HTTP_204_NO_CONTENT, summary="Envoyer à la classe")
def publier(quiz_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(client, "publier_quiz_classe", {"p_quiz_id": str(quiz_id)}, _MESSAGES)


@router.delete("/quiz-classe/{quiz_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Supprimer un quiz")
def supprimer(quiz_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(client, "supprimer_quiz_classe", {"p_quiz_id": str(quiz_id)}, _MESSAGES)


@router.get("/mes-quiz", response_model=list[MonQuiz], summary="Quiz de l'élève ou d'un enfant suivi")
def mes_quiz(client: DataClient, current_user_id: CurrentUserId, eleve_id: UUID | None = None) -> list[MonQuiz]:
    lignes = _lire(client, "mes_quiz_classe", {"p_eleve_id": str(eleve_id) if eleve_id else None}, list)
    return [MonQuiz.model_validate(q) for q in lignes]


@router.get("/mes-quiz/{quiz_id}", response_model=CopieRead, summary="Ouvrir un quiz, ou sa copie corrigée")
def ouvrir(quiz_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> CopieRead:
    return CopieRead.model_validate(_lire(client, "ouvrir_quiz_classe", {"p_quiz_id": str(quiz_id)}, dict))


@router.post("/mes-quiz/{quiz_id}/copie", response_model=CopieRead, summary="Rendre ses réponses, une seule fois")
def rendre(quiz_id: UUID, donnees: CopieCreate, client: DataClient, current_user_id: CurrentUserId) -> CopieRead:
    parametres = {
        "p_quiz_id": str(quiz_id),
        "p_reponses": [r.model_dump(mode="json") for r in donnees.reponses],
    }
    return CopieRead.model_validate(_lire(client, "rendre_quiz_classe", parametres, dict))
