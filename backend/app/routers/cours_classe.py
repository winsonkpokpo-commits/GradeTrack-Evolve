"""Cours partagés par le professeur (0056). Droits et copie dans le carnet en SQL.

L'IA lit le cours une seule fois, pour toute la classe : elle ne reçoit que son titre et son
texte. Le professeur relit, corrige et envoie ; les élèves copient sans consommer d'IA.
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from typing import Any
from uuid import UUID

from fastapi import APIRouter, File, HTTPException, UploadFile, status
from pydantic import BaseModel, ConfigDict, Field

from app.core.errors import AppError, UpstreamError
from app.db.rest_client import SupabaseRestClient
from app.dependencies.auth import CurrentUserId, DataClient
from app.routers.carnet import lire_texte_pdf
from app.routers.generation import PHOTO_ILLISIBLE, ClientIaDep, lire_jpeg
from app.routers.quiz_classe import GENERATIONS_PAR_JOUR
from app.schemas.etude import FicheContenu, PhotoLueRead, QuestionContenu
from app.services.carnet import decouper_en_passages
from app.services.carnet_acces import MESSAGES_LIMITES
from app.services.ia import ClientIa, Generation, IaIndisponibleError, generer, lire_photo, preparer_guide
from app.services.rpc_ecole import appeler

router = APIRouter(tags=["cours partagés"])

# Même borne que document_classe (0048).
TEXTE_COURS_MAX = 20_000

_MESSAGES = MESSAGES_LIMITES | {
    "cahier_non_autorise": "Seul le professeur de cette matière prépare ses cours.",
    "annee_close": "L'année de cette classe est close : elle se consulte, mais ne se modifie plus.",
    "document_introuvable": "Ce cours n'est plus disponible. Actualisez la page.",
    "cours_sans_texte": "Un lien ne peut pas être préparé : partagez le texte du cours.",
    "cours_non_prepare": "Ce cours n'est pas encore préparé.",
    "cours_invalide": "Cours trop long ou incomplet : gardez un résumé et raccourcissez les textes.",
    "eleve_seulement": "Seul un élève ajoute un cours à son carnet.",
    "ia_quota_reached": f"Vous avez utilisé vos {GENERATIONS_PAR_JOUR} utilisations de l'IA du jour. Elles reviennent demain.",
}


class _Element(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    # Numéro du passage du cours, à partir de 1.
    passage: int | None = Field(default=None, ge=1, le=200)


class PointCours(_Element):
    texte: str = Field(min_length=1, max_length=500)


class TermeCours(_Element):
    terme: str = Field(min_length=1, max_length=120)
    definition: str = Field(min_length=1, max_length=500)


class FicheCours(FicheContenu):
    passage: int | None = Field(default=None, ge=1, le=200)


class QuestionCours(QuestionContenu):
    passage: int | None = Field(default=None, ge=1, le=200)


class CoursContenu(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    resume: str = Field(min_length=1, max_length=2000)
    points: list[PointCours] = Field(max_length=20)
    termes: list[TermeCours] = Field(max_length=20)
    questions: list[str] = Field(max_length=10)
    fiches: list[FicheCours] = Field(max_length=30)
    quiz: list[QuestionCours] = Field(max_length=30)


class CoursRead(BaseModel):
    document_id: UUID
    matiere: str
    titre: str
    contenu: str | None = None
    modifiable: bool
    publie_le: datetime | None = None
    # null : pas encore préparé.
    cours: CoursContenu | None = None


class CarnetIdRead(BaseModel):
    carnet_id: UUID


class TextePdfRead(BaseModel):
    texte: str
    # Le PDF était plus long : seul le début est rendu.
    coupe: bool


def _lire(client: SupabaseRestClient, document_id: UUID) -> dict[str, Any]:
    resultat = appeler(client, "lire_cours_classe", {"p_document_id": str(document_id)}, _MESSAGES)
    if not isinstance(resultat, dict):
        raise UpstreamError("La RPC lire_cours_classe a renvoyé un résultat inattendu.")
    return resultat


def _numeroter(element: dict[str, Any]) -> dict[str, Any]:
    """Les services d'IA relient à un UUID ; ici, c'est le numéro du passage."""
    passage_id = element.pop("passage_id", None)
    return element | {"passage": UUID(passage_id).int if passage_id else None}


def _preparer(client_ia: ClientIa, titre: str, passages: list[str]) -> CoursContenu:
    numerotes = [(str(UUID(int=n)), texte) for n, texte in enumerate(passages, start=1)]
    # Deux lectures indépendantes : ensemble, elles durent le temps de la plus longue.
    with ThreadPoolExecutor(max_workers=2) as executeur:
        guide_futur = executeur.submit(preparer_guide, client_ia, titre, numerotes)
        generation_futur = executeur.submit(generer, client_ia, titre, numerotes)
        guide = guide_futur.result()
        try:
            generation = generation_futur.result()
        except AppError:
            # Le résumé reste utile seul ; le professeur peut refaire.
            generation = Generation(fiches=[], questions=[])
    if guide is None:
        raise IaIndisponibleError("L'IA n'a pas su préparer ce cours. Réessayez, ou ajoutez plus de texte.")
    return CoursContenu.model_validate(
        {
            "resume": guide.resume,
            "points": [_numeroter(p.model_dump(mode="json")) for p in guide.points],
            "termes": [_numeroter(t.model_dump(mode="json")) for t in guide.termes],
            "questions": guide.questions,
            "fiches": [_numeroter(f.model_dump(mode="json")) for f in generation.fiches],
            "quiz": [_numeroter(q.model_dump(mode="json")) for q in generation.questions],
        }
    )


def _enregistrer(
    client: SupabaseRestClient, document_id: UUID, cours: CoursContenu, passages: list[str] | None
) -> None:
    appeler(
        client,
        "enregistrer_cours_classe",
        {"p_document_id": str(document_id), "p_cours": cours.model_dump(mode="json"), "p_passages": passages},
        _MESSAGES,
    )


def _reserver(client: SupabaseRestClient, classe_id: object, matiere_id: object) -> int:
    """Compte une utilisation ; refuse aussi qui n'enseigne pas cette matière à cette classe."""
    return int(
        appeler(
            client,
            "reserver_ia_professeur",
            {"p_classe_id": str(classe_id), "p_matiere_id": str(matiere_id), "p_limite": GENERATIONS_PAR_JOUR},
            _MESSAGES,
        )
    )


@router.get("/documents-classe/{document_id}/cours", response_model=CoursRead, summary="Relire un cours partagé")
def lire(document_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> CoursRead:
    return CoursRead.model_validate(_lire(client, document_id))


@router.post(
    "/documents-classe/{document_id}/cours",
    response_model=CoursRead,
    status_code=status.HTTP_201_CREATED,
    summary="Préparer un cours pour la classe : résumé, fiches et quiz (IA)",
)
def preparer(
    document_id: UUID, client: DataClient, current_user_id: CurrentUserId, client_ia: ClientIaDep
) -> CoursRead:
    if client_ia is None:
        raise IaIndisponibleError("La préparation automatique n'est pas encore activée sur ce serveur.")
    document = _lire(client, document_id)
    passages = decouper_en_passages(str(document.get("contenu") or ""))
    if not passages:
        raise HTTPException(status_code=422, detail=_MESSAGES["cours_sans_texte"])
    _reserver(client, document["classe_id"], document["matiere_id"])
    try:
        cours = _preparer(client_ia, str(document["titre"]), passages)
        _enregistrer(client, document_id, cours, passages)
    except (AppError, HTTPException):
        appeler(client, "annuler_ia_professeur", {}, _MESSAGES)
        raise
    # Une nouvelle préparation est toujours à relire.
    return CoursRead.model_validate(document | {"publie_le": None, "cours": cours.model_dump()})


@router.put(
    "/documents-classe/{document_id}/cours",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Corriger un cours préparé",
)
def corriger(document_id: UUID, donnees: CoursContenu, client: DataClient, current_user_id: CurrentUserId) -> None:
    _enregistrer(client, document_id, donnees, None)


@router.post(
    "/documents-classe/{document_id}/cours/envoi",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Envoyer un cours préparé à la classe",
)
def envoyer(document_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> None:
    appeler(client, "publier_cours_classe", {"p_document_id": str(document_id)}, _MESSAGES)


@router.post(
    "/documents-classe/{document_id}/carnet",
    response_model=CarnetIdRead,
    summary="Copier un cours préparé dans son carnet (sans IA)",
)
def ajouter_au_carnet(document_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> CarnetIdRead:
    return CarnetIdRead(
        carnet_id=appeler(client, "recuperer_cours_classe", {"p_document_id": str(document_id)}, _MESSAGES)
    )


@router.post("/cours/texte-pdf", response_model=TextePdfRead, summary="Lire le texte d'un PDF (fichier non gardé)")
async def texte_pdf(current_user_id: CurrentUserId, fichier: UploadFile = File(...)) -> TextePdfRead:
    texte = (await lire_texte_pdf(fichier)).strip()
    return TextePdfRead(texte=texte[:TEXTE_COURS_MAX], coupe=len(texte) > TEXTE_COURS_MAX)


@router.post(
    "/classes/{classe_id}/matieres/{matiere_id}/photos/lire",
    response_model=PhotoLueRead,
    summary="Recopier le texte d'une photo de cours (IA) ; la photo n'est jamais gardée",
)
def lire_photo_professeur(
    classe_id: UUID,
    matiere_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
    client_ia: ClientIaDep,
    photo: UploadFile = File(...),
) -> PhotoLueRead:
    if client_ia is None:
        raise IaIndisponibleError("La lecture des photos n'est pas encore activée sur ce serveur.")
    jpeg = lire_jpeg(photo)
    restantes = _reserver(client, classe_id, matiere_id)
    try:
        page = lire_photo(client_ia, jpeg)
    except AppError:
        appeler(client, "annuler_ia_professeur", {}, _MESSAGES)
        raise
    if page is None:
        raise HTTPException(status_code=422, detail=PHOTO_ILLISIBLE)
    return PhotoLueRead(titre=page.titre, texte=page.texte, utilisations_restantes=restantes)
