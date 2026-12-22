"""Carnet N3 : fiches en révision espacée et quiz, créés par l'élève.

La progression d'une fiche ne change que par la fonction ``reviser_fiche``
(0029). Le quiz est corrigé ici : les réponses ne sont envoyées au
navigateur qu'après la remise de la copie.
"""
from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, Response, status

from app.core.errors import UpstreamError
from app.dependencies.auth import CurrentUserId, DataClient
from app.schemas.etude import (
    CopieQuiz,
    CorrectionQuestion,
    FicheAReviserRead,
    FicheCreate,
    FicheRead,
    FicheUpdate,
    QuestionCreate,
    QuestionQuizRead,
    QuestionRead,
    ResultatQuizRead,
    RevisionCreate,
    RevisionRead,
    RevisionsDuJourRead,
    TentativeRead,
)
from app.services.carnet_acces import carnet_ou_404, traduire_erreur
from app.services.eleve import get_profil_eleve
from app.services.ressource import normaliser

router = APIRouter(tags=["etude"])

_FICHE_COLUMNS = (
    "id,carnet_id,recto,verso,passage_id,boite,prochaine_revision,"
    "nb_revisions,nb_reussites,created_at"
)
_QUESTION_COLUMNS = "id,carnet_id,type,enonce,choix,reponses_acceptees,explication,passage_id"


def _eleve_id(client: DataClient, current_user_id: str) -> str:
    return str(get_profil_eleve(client, current_user_id)["id"])


# -------------------------------------------------------------------- Fiches


@router.get("/carnets/{carnet_id}/fiches", response_model=list[FicheRead], summary="Fiches du carnet")
def list_fiches(carnet_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> list[FicheRead]:
    eleve_id = _eleve_id(client, current_user_id)
    carnet_ou_404(client, carnet_id, eleve_id)
    lignes = client.select_many(
        "fiche",
        columns=_FICHE_COLUMNS,
        order="created_at.asc",
        filters={"carnet_id": str(carnet_id), "eleve_id": eleve_id},
    )
    return [FicheRead.model_validate(ligne) for ligne in lignes]


@router.post(
    "/carnets/{carnet_id}/fiches",
    response_model=FicheRead,
    status_code=status.HTTP_201_CREATED,
    summary="Créer une fiche",
)
def create_fiche(
    carnet_id: UUID, donnees: FicheCreate, client: DataClient, current_user_id: CurrentUserId
) -> FicheRead:
    eleve_id = _eleve_id(client, current_user_id)
    carnet_ou_404(client, carnet_id, eleve_id)
    try:
        ligne = client.insert_one(
            "fiche",
            {"carnet_id": str(carnet_id), "eleve_id": eleve_id} | donnees.model_dump(mode="json"),
        )
    except UpstreamError as exc:
        traduire_erreur(exc)
    return FicheRead.model_validate(ligne)


@router.patch(
    "/carnets/{carnet_id}/fiches/{fiche_id}", response_model=FicheRead, summary="Modifier une fiche"
)
def update_fiche(
    carnet_id: UUID,
    fiche_id: UUID,
    donnees: FicheUpdate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> FicheRead:
    eleve_id = _eleve_id(client, current_user_id)
    modifications = {k: v for k, v in donnees.model_dump(exclude_unset=True).items() if v is not None}
    if not modifications:
        raise HTTPException(status_code=422, detail="Aucune modification.")
    lignes = client.update_rows(
        "fiche",
        modifications,
        filters={"id": str(fiche_id), "carnet_id": str(carnet_id), "eleve_id": eleve_id},
    )
    if not lignes:
        raise HTTPException(status_code=404, detail="Fiche introuvable.")
    return FicheRead.model_validate(lignes[0])


@router.delete(
    "/carnets/{carnet_id}/fiches/{fiche_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Supprimer une fiche",
)
def delete_fiche(
    carnet_id: UUID, fiche_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> Response:
    eleve_id = _eleve_id(client, current_user_id)
    filtres = {"id": str(fiche_id), "carnet_id": str(carnet_id), "eleve_id": eleve_id}
    if client.select_one("fiche", columns="id", filters=filtres) is None:
        raise HTTPException(status_code=404, detail="Fiche introuvable.")
    client.delete_rows("fiche", filters=filtres)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ----------------------------------------------------------------- Révisions


@router.get("/revisions", response_model=RevisionsDuJourRead, summary="Fiches à réviser aujourd'hui")
def list_revisions(
    client: DataClient,
    current_user_id: CurrentUserId,
    carnet_id: UUID | None = None,
    limite: int = Query(default=50, ge=1, le=200),
) -> RevisionsDuJourRead:
    _eleve_id(client, current_user_id)
    fiches = client.rpc(
        "fiches_a_reviser",
        {"p_carnet_id": str(carnet_id) if carnet_id else None, "p_limite": limite},
    ) or []
    nombre = client.rpc("nombre_fiches_a_reviser", {})
    if carnet_id is not None:
        nombre = len(fiches)
    return RevisionsDuJourRead(
        nombre=int(nombre or 0),
        fiches=[FicheAReviserRead.model_validate(f) for f in fiches],
    )


@router.post("/fiches/{fiche_id}/revision", response_model=RevisionRead, summary="Noter une révision")
def review_fiche(
    fiche_id: UUID, donnees: RevisionCreate, client: DataClient, current_user_id: CurrentUserId
) -> RevisionRead:
    _eleve_id(client, current_user_id)
    try:
        lignes = client.rpc(
            "reviser_fiche", {"p_fiche_id": str(fiche_id), "p_resultat": donnees.resultat}
        )
    except UpstreamError as exc:
        if (exc.details or {}).get("upstream_code") == "PT404":
            raise HTTPException(status_code=404, detail="Fiche introuvable.") from exc
        raise
    if not lignes:
        raise HTTPException(status_code=404, detail="Fiche introuvable.")
    return RevisionRead.model_validate(lignes[0])


# ---------------------------------------------------------------------- Quiz


@router.get(
    "/carnets/{carnet_id}/questions",
    response_model=list[QuestionRead],
    summary="Questions du carnet, avec leurs réponses (édition)",
)
def list_questions(
    carnet_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> list[QuestionRead]:
    eleve_id = _eleve_id(client, current_user_id)
    carnet_ou_404(client, carnet_id, eleve_id)
    lignes = client.select_many(
        "question_quiz",
        columns=_QUESTION_COLUMNS,
        order="created_at.asc",
        filters={"carnet_id": str(carnet_id), "eleve_id": eleve_id},
    )
    return [QuestionRead.model_validate(ligne) for ligne in lignes]


@router.post(
    "/carnets/{carnet_id}/questions",
    response_model=QuestionRead,
    status_code=status.HTTP_201_CREATED,
    summary="Créer une question",
)
def create_question(
    carnet_id: UUID, donnees: QuestionCreate, client: DataClient, current_user_id: CurrentUserId
) -> QuestionRead:
    eleve_id = _eleve_id(client, current_user_id)
    carnet_ou_404(client, carnet_id, eleve_id)
    try:
        ligne = client.insert_one(
            "question_quiz",
            {"carnet_id": str(carnet_id), "eleve_id": eleve_id} | donnees.model_dump(mode="json"),
        )
    except UpstreamError as exc:
        traduire_erreur(exc)
    return QuestionRead.model_validate(ligne)


@router.delete(
    "/carnets/{carnet_id}/questions/{question_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Supprimer une question",
)
def delete_question(
    carnet_id: UUID, question_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> Response:
    eleve_id = _eleve_id(client, current_user_id)
    filtres = {"id": str(question_id), "carnet_id": str(carnet_id), "eleve_id": eleve_id}
    if client.select_one("question_quiz", columns="id", filters=filtres) is None:
        raise HTTPException(status_code=404, detail="Question introuvable.")
    client.delete_rows("question_quiz", filters=filtres)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/carnets/{carnet_id}/quiz",
    response_model=list[QuestionQuizRead],
    summary="Questions du quiz, sans les réponses",
)
def get_quiz(
    carnet_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> list[QuestionQuizRead]:
    return [
        QuestionQuizRead.model_validate(q.model_dump())
        for q in list_questions(carnet_id, client, current_user_id)
    ]


def _est_correcte(question: QuestionRead, reponse: str) -> bool:
    donnee = normaliser(reponse)
    if not donnee:
        return False
    return any(donnee == normaliser(attendue) for attendue in question.reponses_acceptees)


@router.post(
    "/carnets/{carnet_id}/quiz/corriger",
    response_model=ResultatQuizRead,
    summary="Corriger une copie et enregistrer le score",
)
def correct_quiz(
    carnet_id: UUID, copie: CopieQuiz, client: DataClient, current_user_id: CurrentUserId
) -> ResultatQuizRead:
    eleve_id = _eleve_id(client, current_user_id)
    questions = {q.id: q for q in list_questions(carnet_id, client, current_user_id)}
    reponses = {r.question_id: r.reponse for r in copie.reponses}
    if not set(reponses) <= set(questions):
        raise HTTPException(status_code=422, detail="Une question ne fait pas partie de ce quiz.")

    corrections = [
        CorrectionQuestion(
            question_id=question_id,
            correcte=_est_correcte(questions[question_id], reponse),
            reponse_donnee=reponse,
            reponse_attendue=questions[question_id].reponses_acceptees[0],
            explication=questions[question_id].explication,
            passage_id=questions[question_id].passage_id,
        )
        for question_id, reponse in reponses.items()
    ]
    nb_correctes = sum(c.correcte for c in corrections)
    client.insert_one(
        "tentative_quiz",
        {
            "carnet_id": str(carnet_id),
            "eleve_id": eleve_id,
            "nb_questions": len(corrections),
            "nb_correctes": nb_correctes,
        },
    )
    return ResultatQuizRead(
        nb_questions=len(corrections), nb_correctes=nb_correctes, corrections=corrections
    )


@router.get(
    "/carnets/{carnet_id}/tentatives",
    response_model=list[TentativeRead],
    summary="Mes derniers scores à ce quiz",
)
def list_tentatives(
    carnet_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> list[TentativeRead]:
    eleve_id = _eleve_id(client, current_user_id)
    carnet_ou_404(client, carnet_id, eleve_id)
    lignes = client.select_many(
        "tentative_quiz",
        columns="id,nb_questions,nb_correctes,created_at",
        order="created_at.desc",
        filters={"carnet_id": str(carnet_id), "eleve_id": eleve_id},
    )
    lignes.sort(key=lambda t: str(t.get("created_at") or ""), reverse=True)
    return [TentativeRead.model_validate(t) for t in lignes[:10]]
