"""Génération IA de fiches et de questions depuis une source du carnet.

Déroulé : vérifier que la source appartient à l'élève, réserver une
génération du quota du jour (0030), appeler l'IA avec le seul texte de la
source, garder ce qui passe les validations, puis tout insérer d'un coup
avec le jeton de l'élève (RLS). Si Eureka échoue ou ne produit rien, la
génération réservée est rendue.
"""
from __future__ import annotations

from collections.abc import Callable
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel

from app.core.errors import AppError, UpstreamError
from app.db.rest_client import SupabaseRestClient
from app.dependencies.auth import ActionLourde, CurrentUserId, DataClient
from app.routers.etude import fiches_faibles
from app.schemas.etude import (
    CarteRead,
    CitationRead,
    EntrainementCreate,
    EntrainementRead,
    ExplicationErreurCreate,
    GenerationRead,
    GuideRead,
    PhotoLueRead,
    QuestionCarnetCreate,
    QuestionQuizRead,
    QuestionRead,
    ReponseCarnetRead,
)
from app.services.carnet_acces import carnet_ou_404, traduire_erreur
from app.services.eleve import get_profil_eleve
from app.services.ia import (
    UTILISATIONS_IA_PAR_JOUR,
    ClientIa,
    IaIndisponibleError,
    QuotaIaError,
    ReponseCours,
    TEXTE_MAX,
    choisir_passages,
    client_ia_depuis_env,
    expliquer_erreur,
    generer,
    generer_entrainement,
    lire_photo,
    preparer_carte,
    preparer_guide,
    repondre,
    requete_recherche,
)
from app.services.niveau import lire_niveau
from app.services.ressource import normaliser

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
                f"Vous avez utilisé vos {UTILISATIONS_IA_PAR_JOUR} demandes du jour à Eureka. "
                "Elles reviennent demain."
            ) from exc
        raise
    return int(restantes)


def _rendre(client: SupabaseRestClient) -> None:
    client.rpc("annuler_generation_ia", {})


def _niveau(client: SupabaseRestClient, carnet_id: UUID, eleve_id: str) -> str:
    carnet = carnet_ou_404(client, carnet_id, eleve_id)
    return str(lire_niveau(client, str(carnet_id), carnet.get("matiere_id"), eleve_id)["niveau"])


def _source_et_passages(
    client: SupabaseRestClient, carnet_id: UUID, source_id: UUID, eleve_id: str
) -> tuple[str, list[tuple[str, str]]]:
    """Titre et passages ``(id, texte)`` d'une source de l'élève ; 404 ou 422 sinon."""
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
    return str(source["titre"]), [(str(p["id"]), str(p["texte"])) for p in passages]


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
    titre, passages = _source_et_passages(client, carnet_id, source_id, eleve_id)
    niveau = _niveau(client, carnet_id, eleve_id)

    restantes = _reserver(client)
    try:
        generation = generer(client_ia, titre, passages, niveau)
    except AppError:
        _rendre(client)
        raise
    if not generation.fiches and not generation.questions:
        _rendre(client)
        raise IaIndisponibleError(
            "Eureka n'a rien produit d'exploitable pour cette source. Réessayez, ou ajoutez plus de texte."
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


# ------------------------------------------------------- Photo d'un cours

# L'appareil réduit la photo avant l'envoi : bien au-delà, ce n'est pas la nôtre.
_PHOTO_MAX = 3 * 1024 * 1024
PHOTO_ILLISIBLE = "Aucun texte lisible sur cette photo. Reprenez-la de plus près, à plat et bien éclairée."


def lire_jpeg(photo: UploadFile) -> bytes:
    jpeg = photo.file.read(_PHOTO_MAX + 1)
    if len(jpeg) > _PHOTO_MAX:
        raise HTTPException(status_code=413, detail="Cette photo est trop lourde.")
    if not jpeg.startswith(b"\xff\xd8\xff"):
        raise HTTPException(status_code=422, detail="Ce fichier n'est pas une photo lisible.")
    return jpeg


@router.post(
    "/carnets/{carnet_id}/photos/lire",
    dependencies=[ActionLourde],
    response_model=PhotoLueRead,
    summary="Recopier le texte d'une photo de cours (IA) ; la photo n'est jamais gardée",
)
def lire_photo_cours(
    carnet_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
    client_ia: ClientIaDep,
    photo: UploadFile = File(...),
) -> PhotoLueRead:
    if client_ia is None:
        raise IaIndisponibleError("La lecture des photos n'est pas encore activée sur ce serveur.")
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    carnet_ou_404(client, carnet_id, eleve_id)
    jpeg = lire_jpeg(photo)
    restantes = _reserver(client)
    try:
        page = lire_photo(client_ia, jpeg)
    except AppError:
        _rendre(client)
        raise
    if page is None:
        # L'IA a travaillé : l'utilisation reste comptée, sinon les essais seraient sans fin.
        raise HTTPException(status_code=422, detail=PHOTO_ILLISIBLE)
    return PhotoLueRead(titre=page.titre, texte=page.texte, utilisations_restantes=restantes)


# ------------------------------------------------- L'essentiel d'un cours (0054)

def _preparations(
    client: SupabaseRestClient, table: str, colonnes: str, carnet_id: UUID, eleve_id: str
) -> list[dict[str, Any]]:
    """Lignes de ``table`` (une par source) d'un carnet, dans l'ordre des sources."""
    sources = client.select_many(
        "carnet_source",
        columns="id,created_at",
        order="created_at.asc",
        filters={"carnet_id": str(carnet_id), "eleve_id": eleve_id},
    )
    ids = [str(s["id"]) for s in sources]
    lignes = {
        str(ligne["source_id"]): ligne
        for ligne in client.select_in(table, "source_id", ids, columns=colonnes, filters={"eleve_id": eleve_id})
    }
    return [lignes[id_] for id_ in ids if id_ in lignes]


def _preparer(
    client: SupabaseRestClient,
    client_ia: ClientIa | None,
    current_user_id: str,
    *,
    table: str,
    carnet_id: UUID,
    source_id: UUID,
    preparer: Callable[[ClientIa, str, list[tuple[str, str]]], BaseModel | None],
    echec: str,
) -> dict[str, Any]:
    """Prépare avec l'IA puis enregistre ou remplace la ligne de ``table`` de cette source."""
    if client_ia is None:
        raise IaIndisponibleError("La préparation automatique n'est pas encore activée sur ce serveur.")
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    titre, passages = _source_et_passages(client, carnet_id, source_id, eleve_id)
    cle = {"source_id": str(source_id), "eleve_id": eleve_id}
    # Lu avant l'appel : si la table manque, l'échec ne coûte pas d'IA.
    existe = client.select_one(table, columns="source_id", filters=cle) is not None

    _reserver(client)
    try:
        resultat = preparer(client_ia, titre, passages)
    except AppError:
        _rendre(client)
        raise
    if resultat is None:
        _rendre(client)
        raise IaIndisponibleError(echec)
    contenu = resultat.model_dump(mode="json")
    try:
        if existe:
            client.update_rows(table, contenu, filters=cle)
        else:
            client.insert_one(table, cle | contenu)
    except UpstreamError as exc:
        _rendre(client)
        if (exc.details or {}).get("upstream_code") == "23503":
            raise HTTPException(status_code=404, detail="Cette source vient d'être supprimée.") from exc
        raise
    return contenu


@router.get(
    "/carnets/{carnet_id}/guides",
    response_model=list[GuideRead],
    summary="L'essentiel déjà préparé des sources d'un carnet",
)
def lister_guides(carnet_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> list[GuideRead]:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    colonnes = "source_id,resume,points,termes,questions,partiel"
    return [GuideRead.model_validate(g) for g in _preparations(client, "carnet_guide", colonnes, carnet_id, eleve_id)]


@router.post(
    "/carnets/{carnet_id}/sources/{source_id}/guide",
    response_model=GuideRead,
    status_code=status.HTTP_201_CREATED,
    summary="Préparer l'essentiel d'une source : résumé, points clés, mots, questions (IA)",
)
def creer_guide(
    carnet_id: UUID,
    source_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
    client_ia: ClientIaDep,
) -> GuideRead:
    contenu = _preparer(
        client,
        client_ia,
        current_user_id,
        table="carnet_guide",
        carnet_id=carnet_id,
        source_id=source_id,
        preparer=preparer_guide,
        echec="Eureka n'a pas su résumer cette source. Réessayez, ou ajoutez plus de texte.",
    )
    return GuideRead(source_id=source_id, **contenu)


@router.get(
    "/carnets/{carnet_id}/cartes",
    response_model=list[CarteRead],
    summary="Les cartes mentales déjà préparées des sources d'un carnet",
)
def lister_cartes(carnet_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> list[CarteRead]:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    colonnes = "source_id,branches,partiel"
    return [CarteRead.model_validate(c) for c in _preparations(client, "carnet_carte", colonnes, carnet_id, eleve_id)]


@router.post(
    "/carnets/{carnet_id}/sources/{source_id}/carte",
    response_model=CarteRead,
    status_code=status.HTTP_201_CREATED,
    summary="Préparer la carte mentale d'une source (IA)",
)
def creer_carte(
    carnet_id: UUID,
    source_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
    client_ia: ClientIaDep,
) -> CarteRead:
    contenu = _preparer(
        client,
        client_ia,
        current_user_id,
        table="carnet_carte",
        carnet_id=carnet_id,
        source_id=source_id,
        preparer=preparer_carte,
        echec="Eureka n'a pas su dessiner la carte de cette source. Réessayez, ou ajoutez plus de texte.",
    )
    return CarteRead(source_id=source_id, **contenu)


# ------------------------------------------------------- Demander au carnet

_PASSAGES_RECHERCHE = 8
_PAS_DE_SOURCE = (
    "Je ne trouve rien sur ce sujet dans vos sources. Ajoutez le cours qui en parle, "
    "ou reformulez la question avec les mots du cours."
)


_COLONNES_PASSAGE = "id,source_id,ordre,texte"


def _passages_pour_question(
    client: SupabaseRestClient,
    carnet_id: UUID,
    eleve_id: str,
    question: str,
    prioritaires: list[str] | None = None,
    *,
    en_general: bool = False,
) -> list[dict[str, Any]]:
    """Passages envoyés à l'IA : tout le carnet s'il est court, sinon les meilleurs résultats.

    Les passages ``prioritaires`` (ceux d'une question ratée, par exemple)
    passent en tête s'ils appartiennent bien à ce carnet. ``en_general`` : une demande sans
    mot précis (« interroge-moi ») reçoit des passages répartis dans le dernier cours ajouté.
    """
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
            columns=_COLONNES_PASSAGE, filters={"eleve_id": eleve_id},
        )
        passages.sort(key=lambda p: (rang_source.get(str(p["source_id"]), 0), int(p["ordre"])))
    else:
        requete = requete_recherche(question)
        resultats = (
            client.rpc(
                "rechercher_carnet",
                {"p_carnet_id": str(carnet_id), "p_requete": requete, "p_limite": _PASSAGES_RECHERCHE},
            )
            if requete
            else None
        ) or []
        ordre = [str(r["passage_id"]) for r in resultats]
        lignes = {
            str(p["id"]): p
            for p in client.select_in(
                "carnet_passage", "id", ordre,
                columns=_COLONNES_PASSAGE, filters={"eleve_id": eleve_id},
            )
        }
        passages = [lignes[i] for i in ordre if i in lignes]
        if en_general and not requete and not prioritaires:
            dernier = next(s for s in reversed(sources) if int(s.get("nb_caracteres") or 0))
            tous = client.select_many(
                "carnet_passage",
                columns=_COLONNES_PASSAGE,
                order="ordre.asc",
                filters={"source_id": str(dernier["id"]), "eleve_id": eleve_id},
            )
            gardes = {i for i, _ in choisir_passages([(str(p["id"]), str(p["texte"])) for p in tous], TEXTE_MAX)}
            passages = [p for p in tous if str(p["id"]) in gardes]
    if prioritaires:
        deja = {str(p["id"]): p for p in passages}
        manquants = [i for i in prioritaires if i not in deja]
        for ligne in client.select_in(
            "carnet_passage", "id", manquants, columns=_COLONNES_PASSAGE, filters={"eleve_id": eleve_id}
        ):
            if str(ligne["source_id"]) in titres:
                deja[str(ligne["id"])] = ligne
        tete = [deja[i] for i in dict.fromkeys(prioritaires) if i in deja]
        ids_tete = {str(p["id"]) for p in tete}
        passages = tete + [p for p in passages if str(p["id"]) not in ids_tete]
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
        raise IaIndisponibleError("Les réponses d'Eureka ne sont pas encore activées sur ce serveur.")
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    carnet_ou_404(client, carnet_id, eleve_id)
    # Une suite (« plus simple », « 5 volts ») porte sur les passages cités juste avant.
    cites = [str(i) for i in donnees.historique[-1].passage_ids] if donnees.historique else None
    passages = _passages_pour_question(
        client, carnet_id, eleve_id, donnees.question, cites or None, en_general=True
    )
    if not passages:
        # Rien à lire : pas d'appel à l'IA, pas de quota consommé.
        return ReponseCarnetRead(trouve=False, reponse=_PAS_DE_SOURCE)

    restantes = _reserver(client)
    try:
        reponse = repondre(
            client_ia,
            donnees.question,
            [str(p["texte"]) for p in passages],
            [(e.question, e.reponse) for e in donnees.historique],
        )
    except AppError:
        _rendre(client)
        raise
    if reponse is None:
        _rendre(client)
        raise IaIndisponibleError("Eureka n'a pas su formuler de réponse. Réessayez.")
    return _reponse_citee(reponse, passages, restantes)


def _reponse_citee(
    reponse: ReponseCours, passages: list[dict[str, Any]], restantes: int
) -> ReponseCarnetRead:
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
        interroge=reponse.interroge,
        utilisations_restantes=restantes,
    )


# ---------------------------------------------------- Tutorat adaptatif (AI-4)

_PAS_DE_COURS_ERREUR = (
    "Je ne trouve pas dans vos sources le passage du cours lié à cette question. "
    "Ajoutez le cours qui en parle pour que je puisse expliquer l'erreur."
)


@router.post(
    "/carnets/{carnet_id}/questions/{question_id}/expliquer",
    response_model=ReponseCarnetRead,
    summary="Expliquer une erreur de quiz à partir du cours (IA, réponse citée)",
)
def expliquer_erreur_quiz(
    carnet_id: UUID,
    question_id: UUID,
    donnees: ExplicationErreurCreate,
    client: DataClient,
    current_user_id: CurrentUserId,
    client_ia: ClientIaDep,
) -> ReponseCarnetRead:
    if client_ia is None:
        raise IaIndisponibleError("Les explications d'Eureka ne sont pas encore activées sur ce serveur.")
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    carnet_ou_404(client, carnet_id, eleve_id)
    ligne = client.select_one(
        "question_quiz",
        columns="*",
        filters={"id": str(question_id), "carnet_id": str(carnet_id), "eleve_id": eleve_id},
    )
    if ligne is None:
        raise HTTPException(status_code=404, detail="Question introuvable.")
    question = QuestionRead.model_validate(ligne)
    attendue = question.reponses_acceptees[0]
    passages = _passages_pour_question(
        client,
        carnet_id,
        eleve_id,
        f"{question.enonce} {attendue}",
        [str(question.passage_id)] if question.passage_id else None,
    )
    if not passages:
        return ReponseCarnetRead(trouve=False, reponse=_PAS_DE_COURS_ERREUR)

    restantes = _reserver(client)
    try:
        reponse = expliquer_erreur(
            client_ia,
            question.enonce,
            question.choix,
            donnees.reponse_donnee,
            attendue,
            [str(p["texte"]) for p in passages],
        )
    except AppError:
        _rendre(client)
        raise
    if reponse is None:
        _rendre(client)
        raise IaIndisponibleError("Eureka n'a pas su expliquer cette erreur. Réessayez.")
    return _reponse_citee(reponse, passages, restantes)


@router.post(
    "/carnets/{carnet_id}/entrainement",
    response_model=EntrainementRead,
    status_code=status.HTTP_201_CREATED,
    summary="Créer de nouvelles questions sur ses erreurs ou ses points faibles (IA)",
)
def creer_entrainement(
    carnet_id: UUID,
    donnees: EntrainementCreate,
    client: DataClient,
    current_user_id: CurrentUserId,
    client_ia: ClientIaDep,
) -> EntrainementRead:
    if client_ia is None:
        raise IaIndisponibleError("L'entraînement ciblé n'est pas encore activé sur ce serveur.")
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    carnet_ou_404(client, carnet_id, eleve_id)
    existantes = client.select_many(
        "question_quiz", columns="*", filters={"carnet_id": str(carnet_id), "eleve_id": eleve_id}
    )

    # Notions à travailler : les questions ratées envoyées, sinon les points faibles.
    notions: list[str] = []
    prioritaires: list[str] = []
    if donnees.question_ids:
        par_id = {str(q["id"]): QuestionRead.model_validate(q) for q in existantes}
        for question_id in dict.fromkeys(str(i) for i in donnees.question_ids):
            question = par_id.get(question_id)
            if question is None:
                raise HTTPException(status_code=422, detail="Une question ne fait pas partie de ce carnet.")
            notions.append(f"{question.enonce} → {question.reponses_acceptees[0]}")
            if question.passage_id:
                prioritaires.append(str(question.passage_id))
    else:
        for _, _, fiche in fiches_faibles(client, carnet_id, eleve_id):
            notions.append(f"{fiche['recto']} → {str(fiche.get('verso') or '')[:300]}")
            if fiche.get("passage_id"):
                prioritaires.append(str(fiche["passage_id"]))
    if not notions:
        raise HTTPException(
            status_code=422,
            detail="Aucun point faible pour l'instant : faites un quiz ou révisez vos fiches d'abord.",
        )

    passages = _passages_pour_question(client, carnet_id, eleve_id, " ".join(notions), prioritaires)
    if not passages:
        raise HTTPException(
            status_code=422,
            detail="Ces notions ne sont liées à aucun passage de vos sources : ajoutez le cours correspondant.",
        )

    niveau = _niveau(client, carnet_id, eleve_id)

    restantes = _reserver(client)
    try:
        questions = generer_entrainement(
            client_ia, notions, [(str(p["id"]), str(p["texte"])) for p in passages], niveau
        )
    except AppError:
        _rendre(client)
        raise
    deja = {normaliser(str(q["enonce"])) for q in existantes}
    nouvelles = []
    for question in questions:
        cle = normaliser(question.enonce)
        if cle not in deja:
            deja.add(cle)
            nouvelles.append(question)
    if not nouvelles:
        _rendre(client)
        raise IaIndisponibleError("Eureka n'a rien produit d'exploitable. Réessayez dans un instant.")

    commun = {"carnet_id": str(carnet_id), "eleve_id": eleve_id, "origine": "ia"}
    try:
        lignes = client.insert_many(
            "question_quiz", [commun | q.model_dump(mode="json") for q in nouvelles]
        )
    except UpstreamError as exc:
        _rendre(client)
        traduire_erreur(exc)
    return EntrainementRead(
        questions=[QuestionQuizRead.model_validate(ligne) for ligne in lignes],
        utilisations_restantes=restantes,
    )
