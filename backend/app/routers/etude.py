"""Carnet N3 : fiches en révision espacée et quiz, créés par l'élève.

La progression d'une fiche ne change que par la fonction ``reviser_fiche``
(0029). Le quiz est corrigé ici : les réponses ne sont envoyées au
navigateur qu'après la remise de la copie.
"""
from __future__ import annotations

import random
from typing import Any
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, Response, status

from app.core.errors import UpstreamError
from app.db.rest_client import SupabaseRestClient
from app.dependencies.auth import CurrentUserId, DataClient
from app.schemas.etude import (
    CopieQuiz,
    CorrectionQuestion,
    FicheAReviserRead,
    FicheCreate,
    FicheRead,
    FicheUpdate,
    PointFaibleRead,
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

# « * » : les colonnes ajoutées plus tard (origine, 0030) arrivent sans casser
# une API déployée avant la migration ; les schémas de lecture filtrent.
_FICHE_COLUMNS = "*"
_QUESTION_COLUMNS = "*"
# Nombre de questions posées par quiz, tirées au hasard quand le carnet en a plus.
QUIZ_MAX = 10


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
    questions = list_questions(carnet_id, client, current_user_id)
    if len(questions) > QUIZ_MAX:
        # Un quiz reste court : un tirage différent à chaque fois.
        questions = random.sample(questions, QUIZ_MAX)
    return [QuestionQuizRead.model_validate(q.model_dump()) for q in questions]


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
    ratees = [questions[c.question_id] for c in corrections if not c.correcte]
    return ResultatQuizRead(
        nb_questions=len(corrections),
        nb_correctes=nb_correctes,
        corrections=corrections,
        fiches_creees=_fiches_depuis_erreurs(client, carnet_id, eleve_id, ratees),
    )


def _verso_depuis_question(question: QuestionRead) -> str:
    attendue = question.reponses_acceptees[0]
    verso = f"Réponse : {attendue[:1].upper()}{attendue[1:]}"
    if question.explication:
        verso += f"\n\n{question.explication}"
    return verso[:2000]


def _fiches_depuis_erreurs(
    client: SupabaseRestClient, carnet_id: UUID, eleve_id: str, ratees: list[QuestionRead]
) -> int:
    """Transforme les questions ratées en fiches, pour que la révision espacée
    prenne le relais sans que l'élève ait rien à recopier.

    Une question déjà présente en fiche (même recto) n'est pas dupliquée. Si
    la limite de fiches est atteinte, le quiz reste corrigé : rien n'est créé.
    """
    if not ratees:
        return 0
    existantes = client.select_many(
        "fiche", columns="recto", filters={"carnet_id": str(carnet_id), "eleve_id": eleve_id}
    )
    deja = {normaliser(str(f["recto"])) for f in existantes}
    nouvelles: list[dict[str, Any]] = []
    for question in ratees:
        cle = normaliser(question.enonce)
        if cle in deja:
            continue
        deja.add(cle)
        nouvelles.append(
            {
                "carnet_id": str(carnet_id),
                "eleve_id": eleve_id,
                "recto": question.enonce[:1000],
                "verso": _verso_depuis_question(question),
                "passage_id": str(question.passage_id) if question.passage_id else None,
                "origine": question.origine,
            }
        )
    if not nouvelles:
        return 0
    try:
        client.insert_many("fiche", nouvelles)
    except UpstreamError:
        return 0
    return len(nouvelles)


# Une fiche est un point faible quand elle a été ratée au moins une fois et
# réussie moins d'une fois sur deux.
POINTS_FAIBLES_MAX = 5


def fiches_faibles(
    client: SupabaseRestClient, carnet_id: UUID, eleve_id: str
) -> list[tuple[int, int, dict[str, Any]]]:
    """(échecs, révisions, fiche) des points faibles, les plus ratés d'abord."""
    fiches = client.select_many(
        "fiche",
        columns="id,recto,verso,nb_revisions,nb_reussites,passage_id",
        filters={"carnet_id": str(carnet_id), "eleve_id": eleve_id},
    )
    faibles = []
    for fiche in fiches:
        revisions = int(fiche["nb_revisions"])
        echecs = revisions - int(fiche["nb_reussites"])
        if echecs >= 1 and int(fiche["nb_reussites"]) * 2 < revisions:
            faibles.append((echecs, revisions, fiche))
    faibles.sort(key=lambda t: (-t[0], t[1] - t[0], str(t[2]["recto"]).casefold()))
    return faibles[:POINTS_FAIBLES_MAX]


@router.get(
    "/carnets/{carnet_id}/points-faibles",
    response_model=list[PointFaibleRead],
    summary="Fiches les plus souvent ratées, avec le passage à relire",
)
def list_points_faibles(
    carnet_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> list[PointFaibleRead]:
    eleve_id = _eleve_id(client, current_user_id)
    carnet_ou_404(client, carnet_id, eleve_id)
    faibles = fiches_faibles(client, carnet_id, eleve_id)

    # Passages et sources lus sous RLS : un passage supprimé disparaît du lien.
    passages = {
        str(p["id"]): p
        for p in client.select_in(
            "carnet_passage",
            "id",
            [str(f["passage_id"]) for _, _, f in faibles if f.get("passage_id")],
            columns="id,source_id",
            filters={"eleve_id": eleve_id},
        )
    }
    sources = {
        str(s["id"]): str(s["titre"])
        for s in client.select_in(
            "carnet_source",
            "id",
            sorted({str(p["source_id"]) for p in passages.values()}),
            columns="id,titre",
            filters={"eleve_id": eleve_id},
        )
    }

    resultat = []
    for echecs, revisions, fiche in faibles:
        passage = passages.get(str(fiche.get("passage_id")))
        source_id = str(passage["source_id"]) if passage else None
        resultat.append(
            PointFaibleRead(
                fiche_id=fiche["id"],
                recto=str(fiche["recto"]),
                nb_revisions=revisions,
                nb_echecs=echecs,
                passage_id=fiche["passage_id"] if passage else None,
                source_id=source_id,
                source_titre=sources.get(source_id) if source_id else None,
            )
        )
    return resultat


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
