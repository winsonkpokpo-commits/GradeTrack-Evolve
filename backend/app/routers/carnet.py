"""Carnet N1 : carnets privés de l'élève, sources (texte, lien, PDF) et recherche.

Toutes les lectures passent par le JWT de l'élève : la RLS (0028) limite les
lignes à l'élève propriétaire. Les sources sont créées par la fonction
``ajouter_source_carnet`` pour que source et passages soient écrits ensemble.
"""
from __future__ import annotations

from typing import Any, NoReturn
from uuid import UUID

from fastapi import APIRouter, File, Form, HTTPException, Query, Response, UploadFile, status

from app.core.errors import UpstreamError
from app.db.rest_client import SupabaseRestClient
from app.dependencies.auth import CurrentUserId, DataClient
from app.schemas.carnet import (
    CarnetCreate,
    CarnetDetailRead,
    CarnetRead,
    CarnetUpdate,
    ResultatRechercheRead,
    SourceDetailRead,
    SourceLienCreate,
    SourceRead,
    SourceTexteCreate,
    SourceTitreUpdate,
)
from app.services.carnet import (
    TAILLE_MAX_PDF,
    TAILLE_MAX_SOURCE,
    PdfIllisibleError,
    decouper_en_passages,
    extraire_texte_pdf,
)
from app.services.eleve import get_profil_eleve

router = APIRouter(prefix="/carnets", tags=["carnets"])

_CARNET_COLUMNS = "id,titre,matiere_id,description,created_at,updated_at"
_SOURCE_COLUMNS = "id,carnet_id,type,titre,url,nb_caracteres,created_at"

_MESSAGES_LIMITES = {
    "carnet_limit_reached": "Vous avez atteint la limite de 30 carnets.",
    "source_limit_reached": "Ce carnet contient déjà 50 sources, la limite.",
    "source_too_large": "Cette source dépasse 300 000 caractères.",
    "storage_limit_reached": "L'espace de vos carnets est plein (2 000 000 caractères).",
    "carnet_matiere_invalid": "Cette matière n'existe pas ou ne vous appartient pas.",
    "source_empty": "Cette source ne contient aucun texte.",
}


def _traduire_erreur(exc: UpstreamError) -> NoReturn:
    """Erreurs métier de 0028 (PT404, PT413, PT422) -> réponses HTTP lisibles."""
    details = exc.details or {}
    code = details.get("upstream_code")
    detail = details.get("upstream_details")
    if code == "PT404":
        raise HTTPException(status_code=404, detail="Carnet introuvable.") from exc
    if code in {"PT413", "PT422"} and detail in _MESSAGES_LIMITES:
        statut = 413 if code == "PT413" else 422
        raise HTTPException(status_code=statut, detail=_MESSAGES_LIMITES[detail]) from exc
    raise exc


def _carnet_ou_404(client: SupabaseRestClient, carnet_id: UUID, eleve_id: str) -> dict[str, Any]:
    carnet = client.select_one(
        "carnet",
        columns=_CARNET_COLUMNS,
        filters={"id": str(carnet_id), "eleve_id": eleve_id},
    )
    if carnet is None:
        raise HTTPException(status_code=404, detail="Carnet introuvable.")
    return carnet


def _source_ou_404(
    client: SupabaseRestClient, carnet_id: UUID, source_id: UUID, eleve_id: str
) -> dict[str, Any]:
    source = client.select_one(
        "carnet_source",
        columns=_SOURCE_COLUMNS,
        filters={"id": str(source_id), "carnet_id": str(carnet_id), "eleve_id": eleve_id},
    )
    if source is None:
        raise HTTPException(status_code=404, detail="Source introuvable.")
    return source


def _ajouter_source(
    client: SupabaseRestClient,
    *,
    carnet_id: UUID,
    eleve_id: str,
    type_source: str,
    titre: str,
    url: str | None,
    passages: list[str],
) -> SourceRead:
    _carnet_ou_404(client, carnet_id, eleve_id)
    try:
        source_id = client.rpc(
            "ajouter_source_carnet",
            {
                "p_carnet_id": str(carnet_id),
                "p_type": type_source,
                "p_titre": titre,
                "p_url": url,
                "p_passages": passages,
            },
        )
    except UpstreamError as exc:
        _traduire_erreur(exc)
    source = client.select_one(
        "carnet_source",
        columns=_SOURCE_COLUMNS,
        filters={"id": str(source_id), "eleve_id": eleve_id},
    )
    if source is None:
        raise HTTPException(status_code=404, detail="Source introuvable.")
    return SourceRead.model_validate(source)


# ------------------------------------------------------------------- Carnets


@router.get("", response_model=list[CarnetRead], summary="Lister mes carnets")
def list_carnets(client: DataClient, current_user_id: CurrentUserId) -> list[CarnetRead]:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    carnets = client.select_many(
        "carnet",
        columns=_CARNET_COLUMNS,
        order="updated_at.desc",
        filters={"eleve_id": eleve_id},
    )
    sources = client.select_many(
        "carnet_source", columns="carnet_id", filters={"eleve_id": eleve_id}
    )
    nb_par_carnet: dict[str, int] = {}
    for source in sources:
        cle = str(source["carnet_id"])
        nb_par_carnet[cle] = nb_par_carnet.get(cle, 0) + 1
    return [
        CarnetRead.model_validate(c | {"nb_sources": nb_par_carnet.get(str(c["id"]), 0)})
        for c in carnets
    ]


@router.post(
    "",
    response_model=CarnetRead,
    status_code=status.HTTP_201_CREATED,
    summary="Créer un carnet",
)
def create_carnet(
    donnees: CarnetCreate, client: DataClient, current_user_id: CurrentUserId
) -> CarnetRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    try:
        ligne = client.insert_one(
            "carnet", {"eleve_id": eleve_id} | donnees.model_dump(mode="json")
        )
    except UpstreamError as exc:
        _traduire_erreur(exc)
    return CarnetRead.model_validate(ligne)


@router.get("/{carnet_id}", response_model=CarnetDetailRead, summary="Ouvrir un carnet")
def get_carnet(
    carnet_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> CarnetDetailRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    carnet = _carnet_ou_404(client, carnet_id, eleve_id)
    sources = client.select_many(
        "carnet_source",
        columns=_SOURCE_COLUMNS,
        order="created_at.asc",
        filters={"carnet_id": str(carnet_id), "eleve_id": eleve_id},
    )
    return CarnetDetailRead.model_validate(
        carnet | {"nb_sources": len(sources), "sources": sources}
    )


@router.patch("/{carnet_id}", response_model=CarnetRead, summary="Modifier un carnet")
def update_carnet(
    carnet_id: UUID,
    donnees: CarnetUpdate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> CarnetRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    _carnet_ou_404(client, carnet_id, eleve_id)
    modifications = donnees.model_dump(mode="json", exclude_unset=True)
    if "titre" in modifications and modifications["titre"] is None:
        raise HTTPException(status_code=422, detail="Le titre est obligatoire.")
    if not modifications:
        raise HTTPException(status_code=422, detail="Aucune modification.")
    try:
        lignes = client.update_rows(
            "carnet",
            modifications,
            filters={"id": str(carnet_id), "eleve_id": eleve_id},
        )
    except UpstreamError as exc:
        _traduire_erreur(exc)
    if not lignes:
        raise HTTPException(status_code=404, detail="Carnet introuvable.")
    return CarnetRead.model_validate(lignes[0])


@router.delete(
    "/{carnet_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Supprimer un carnet et ses sources",
)
def delete_carnet(
    carnet_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> Response:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    _carnet_ou_404(client, carnet_id, eleve_id)
    client.delete_rows("carnet", filters={"id": str(carnet_id), "eleve_id": eleve_id})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------------- Sources


@router.post(
    "/{carnet_id}/sources/texte",
    response_model=SourceRead,
    status_code=status.HTTP_201_CREATED,
    summary="Ajouter un texte (cours, notes) au carnet",
)
def add_source_texte(
    carnet_id: UUID,
    donnees: SourceTexteCreate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> SourceRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    return _ajouter_source(
        client,
        carnet_id=carnet_id,
        eleve_id=eleve_id,
        type_source="texte",
        titre=donnees.titre,
        url=None,
        passages=decouper_en_passages(donnees.contenu),
    )


@router.post(
    "/{carnet_id}/sources/lien",
    response_model=SourceRead,
    status_code=status.HTTP_201_CREATED,
    summary="Ajouter un lien, avec une note facultative",
)
def add_source_lien(
    carnet_id: UUID,
    donnees: SourceLienCreate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> SourceRead:
    """La page n'est jamais téléchargée par le serveur : seule la note de
    l'élève est indexée pour la recherche."""
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    return _ajouter_source(
        client,
        carnet_id=carnet_id,
        eleve_id=eleve_id,
        type_source="lien",
        titre=donnees.titre,
        url=str(donnees.url),
        passages=decouper_en_passages(donnees.note or ""),
    )


@router.post(
    "/{carnet_id}/sources/pdf",
    response_model=SourceRead,
    status_code=status.HTTP_201_CREATED,
    summary="Ajouter un PDF (seul son texte est conservé)",
)
async def add_source_pdf(
    carnet_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
    fichier: UploadFile = File(...),
    titre: str | None = Form(default=None, max_length=200),
) -> SourceRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    contenu = await fichier.read(TAILLE_MAX_PDF + 1)
    if len(contenu) > TAILLE_MAX_PDF:
        raise HTTPException(status_code=413, detail="Le PDF dépasse 10 Mo.")
    try:
        texte = extraire_texte_pdf(contenu)
    except PdfIllisibleError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if not texte.strip():
        raise HTTPException(
            status_code=422,
            detail=(
                "Aucun texte n'a été trouvé dans ce PDF. S'il s'agit d'une photo "
                "ou d'un scan, copiez le texte dans une source « Texte »."
            ),
        )
    if len(texte) > TAILLE_MAX_SOURCE:
        raise HTTPException(status_code=413, detail=_MESSAGES_LIMITES["source_too_large"])
    nom = (titre or "").strip() or (fichier.filename or "Document PDF").removesuffix(".pdf")
    return _ajouter_source(
        client,
        carnet_id=carnet_id,
        eleve_id=eleve_id,
        type_source="pdf",
        titre=nom[:200] or "Document PDF",
        url=None,
        passages=decouper_en_passages(texte),
    )


@router.get(
    "/{carnet_id}/sources/{source_id}",
    response_model=SourceDetailRead,
    summary="Lire une source et ses passages",
)
def get_source(
    carnet_id: UUID,
    source_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> SourceDetailRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    source = _source_ou_404(client, carnet_id, source_id, eleve_id)
    passages = client.select_many(
        "carnet_passage",
        columns="id,ordre,texte",
        order="ordre.asc",
        filters={"source_id": str(source_id), "eleve_id": eleve_id},
    )
    passages.sort(key=lambda p: int(p["ordre"]))
    return SourceDetailRead.model_validate(source | {"passages": passages})


@router.patch(
    "/{carnet_id}/sources/{source_id}",
    response_model=SourceRead,
    summary="Renommer une source",
)
def rename_source(
    carnet_id: UUID,
    source_id: UUID,
    donnees: SourceTitreUpdate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> SourceRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    _source_ou_404(client, carnet_id, source_id, eleve_id)
    lignes = client.update_rows(
        "carnet_source",
        {"titre": donnees.titre},
        filters={"id": str(source_id), "eleve_id": eleve_id},
    )
    if not lignes:
        raise HTTPException(status_code=404, detail="Source introuvable.")
    return SourceRead.model_validate(lignes[0])


@router.delete(
    "/{carnet_id}/sources/{source_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Supprimer une source",
)
def delete_source(
    carnet_id: UUID,
    source_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> Response:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    _source_ou_404(client, carnet_id, source_id, eleve_id)
    client.delete_rows(
        "carnet_source", filters={"id": str(source_id), "eleve_id": eleve_id}
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------------ Recherche


@router.get(
    "/{carnet_id}/recherche",
    response_model=list[ResultatRechercheRead],
    summary="Rechercher dans les sources du carnet",
)
def search_carnet(
    carnet_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
    q: str = Query(min_length=1, max_length=200),
) -> list[ResultatRechercheRead]:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    _carnet_ou_404(client, carnet_id, eleve_id)
    if not q.strip():
        return []
    lignes = client.rpc(
        "rechercher_carnet",
        {"p_carnet_id": str(carnet_id), "p_requete": q.strip(), "p_limite": 20},
    )
    return [ResultatRechercheRead.model_validate(ligne) for ligne in lignes or []]
