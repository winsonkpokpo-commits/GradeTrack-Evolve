"""Génération IA de fiches et de questions depuis une source du carnet.

Déroulé : vérifier que la source appartient à l'élève, réserver une
génération du quota du jour (0030), appeler l'IA avec le seul texte de la
source, garder ce qui passe les validations, puis tout insérer d'un coup
avec le jeton de l'élève (RLS). Si l'IA échoue ou ne produit rien, la
génération réservée est rendue.
"""
from __future__ import annotations

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.errors import AppError, UpstreamError
from app.db.rest_client import SupabaseRestClient
from app.dependencies.auth import CurrentUserId, DataClient
from app.schemas.etude import CitationRead, GenerationRead, QuestionCarnetCreate, ReponseCarnetRead
from app.services.carnet_acces import carnet_ou_404, traduire_erreur
from app.services.eleve import get_profil_eleve
from app.services.ia import (
    UTILISATIONS_IA_PAR_JOUR,
    ClientIa,
    IaIndisponibleError,
    QuotaIaError,
    TEXTE_MAX,
    client_ia_depuis_env,
    generer,
    repondre,
    requete_recherche,
)

router = APIRouter(tags=["etude"])


def get_client_ia() -> ClientIa | None:
    return client_ia_depuis_env()


ClientIaDep = Annotated[ClientIa | None, Depends(get_client_ia)]


def _reserver(client: SupabaseRestClient) -> int:
    try:
        restantes = client.rpc("reserver_generation_ia", {"p_limite": UTILISATIONS_IA_PAR_JOUR})
    except UpstreamError as exc:
        if (exc.details or {}).get("upstream_code") == "PT429":
            raise QuotaIaError(
                f"Vous avez utilisé vos {UTILISATIONS_IA_PAR_JOUR} utilisations de l'IA du jour. "
                "Elles reviennent demain."
            ) from exc
        raise
    return int(restantes)


def _rendre(client: SupabaseRestClient) -> None:
    client.rpc("annuler_generation_ia", {})


@router.post(
    "/carnets/{carnet_id}/sources/{source_id}/generer",
    response_model=GenerationRead,
    status_code=status.HTTP_201_CREATED,
    summary="Générer fiches et questions depuis une source (IA)",
)
def generer_depuis_source(
    carnet_id: UUID,
    source_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
    client_ia: ClientIaDep,
) -> GenerationRead:
    if client_ia is None:
        raise IaIndisponibleError("La génération automatique n'est pas encore activée sur ce serveur.")
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    carnet_ou_404(client, carnet_id, eleve_id)
    source = client.select_one(
        "carnet_source",
        columns="id,titre",
        filters={"id": str(source_id), "carnet_id": str(carnet_id), "eleve_id": eleve_id},
    )
    if source is None:
        raise HTTPException(status_code=404, detail="Source introuvable.")
    passages = client.select_many(
        "carnet_passage",
        columns="id,ordre,texte",
        order="ordre.asc",
        filters={"source_id": str(source_id), "eleve_id": eleve_id},
    )
    if not passages:
        raise HTTPException(
            status_code=422,
            detail="Cette source n'a pas de texte. Ajoutez une note au lien, ou un cours en texte ou en PDF.",
        )

    restantes = _reserver(client)
    try:
        generation = generer(
            client_ia, str(source["titre"]), [(str(p["id"]), str(p["texte"])) for p in passages]
        )
    except AppError:
        _rendre(client)
        raise
    if not generation.fiches and not generation.questions:
        _rendre(client)
        raise IaIndisponibleError(
            "L'IA n'a rien produit d'exploitable pour cette source. Réessayez, ou ajoutez plus de texte."
        )

    commun = {"carnet_id": str(carnet_id), "eleve_id": eleve_id, "origine": "ia"}
    try:
        client.insert_many(
            "fiche", [commun | f.model_dump(mode="json") for f in generation.fiches]
        )
        client.insert_many(
            "question_quiz", [commun | q.model_dump(mode="json") for q in generation.questions]
        )
    except UpstreamError as exc:
        traduire_erreur(exc)
    return GenerationRead(
        nb_fiches=len(generation.fiches),
        nb_questions=len(generation.questions),
        generations_restantes=restantes,
    )


# ------------------------------------------------------- Demander au carnet

_PASSAGES_RECHERCHE = 8
_PAS_DE_SOURCE = (
    "Je ne trouve rien sur ce sujet dans vos sources. Ajoutez le cours qui en parle, "
    "ou reformulez la question avec les mots du cours."
)


def _passages_pour_question(
    client: SupabaseRestClient, carnet_id: UUID, eleve_id: str, question: str
) -> list[dict[str, Any]]:
    """Passages envoyés à l'IA : tout le carnet s'il est court, sinon les meilleurs résultats."""
    sources = client.select_many(
        "carnet_source",
        columns="id,titre,nb_caracteres,created_at",
        order="created_at.asc",
        filters={"carnet_id": str(carnet_id), "eleve_id": eleve_id},
    )
    titres = {str(s["id"]): str(s["titre"]) for s in sources}
    if not sources:
        return []
    total = sum(int(s.get("nb_caracteres") or 0) for s in sources)
    if total <= TEXTE_MAX:
        rang_source = {str(s["id"]): i for i, s in enumerate(sources)}
        passages = client.select_in(
            "carnet_passage", "source_id", list(titres),
            columns="id,source_id,ordre,texte", filters={"eleve_id": eleve_id},
        )
        passages.sort(key=lambda p: (rang_source.get(str(p["source_id"]), 0), int(p["ordre"])))
    else:
        requete = requete_recherche(question)
        if not requete:
            return []
        resultats = client.rpc(
            "rechercher_carnet",
            {"p_carnet_id": str(carnet_id), "p_requete": requete, "p_limite": _PASSAGES_RECHERCHE},
        ) or []
        ordre = [str(r["passage_id"]) for r in resultats]
        lignes = {
            str(p["id"]): p
            for p in client.select_in(
                "carnet_passage", "id", ordre,
                columns="id,source_id,ordre,texte", filters={"eleve_id": eleve_id},
            )
        }
        passages = [lignes[i] for i in ordre if i in lignes]
    choisis: list[dict[str, Any]] = []
    taille = 0
    for passage in passages:
        if choisis and taille + len(str(passage["texte"])) > TEXTE_MAX:
            break
        choisis.append(passage | {"source_titre": titres.get(str(passage["source_id"]), "")})
        taille += len(str(passage["texte"]))
    return choisis


@router.post(
    "/carnets/{carnet_id}/demander",
    response_model=ReponseCarnetRead,
    summary="Poser une question à ses sources (IA, réponse citée)",
)
def demander_au_carnet(
    carnet_id: UUID,
    donnees: QuestionCarnetCreate,
    client: DataClient,
    current_user_id: CurrentUserId,
    client_ia: ClientIaDep,
) -> ReponseCarnetRead:
    if client_ia is None:
        raise IaIndisponibleError("Les réponses de l'IA ne sont pas encore activées sur ce serveur.")
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    carnet_ou_404(client, carnet_id, eleve_id)
    passages = _passages_pour_question(client, carnet_id, eleve_id, donnees.question)
    if not passages:
        # Rien à lire : pas d'appel à l'IA, pas de quota consommé.
        return ReponseCarnetRead(trouve=False, reponse=_PAS_DE_SOURCE)

    restantes = _reserver(client)
    try:
        reponse = repondre(client_ia, donnees.question, [str(p["texte"]) for p in passages])
    except AppError:
        _rendre(client)
        raise
    if reponse is None:
        _rendre(client)
        raise IaIndisponibleError("L'IA n'a pas su formuler de réponse. Réessayez.")
    citations = [
        CitationRead(
            numero=numero,
            passage_id=passages[numero - 1]["id"],
            source_id=passages[numero - 1]["source_id"],
            source_titre=passages[numero - 1]["source_titre"],
            ordre=int(passages[numero - 1]["ordre"]),
        )
        for numero in reponse.numeros_cites
    ]
    return ReponseCarnetRead(
        trouve=reponse.trouve,
        reponse=reponse.reponse,
        citations=citations,
        utilisations_restantes=restantes,
    )
