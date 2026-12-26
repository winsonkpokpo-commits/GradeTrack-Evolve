"""Carnet N1 : carnets privés de l'élève, sources (texte, lien, PDF) et recherche.

Toutes les lectures passent par le JWT de l'élève : la RLS (0028) limite les
lignes à l'élève propriétaire. Les sources sont créées par la fonction
``ajouter_source_carnet`` pour que source et passages soient écrits ensemble.
"""
from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import APIRouter, File, Form, HTTPException, Query, Response, UploadFile, status

from app.core.errors import UpstreamError
from app.db.rest_client import SupabaseRestClient
from app.dependencies.auth import ActionLourde, CurrentUserId, DataClient
from app.schemas.carnet import (
    CarnetCreate,
    CarnetDetailRead,
    CarnetRead,
    CarnetUpdate,
    NiveauRead,
    NiveauUpdate,
    ResultatRechercheRead,
    SourceDetailRead,
    SourceLienCreate,
    SourceRead,
    SourceTexteCreate,
    SourceTitreUpdate,
)
from app.services.carnet_acces import MESSAGES_LIMITES, carnet_ou_404, traduire_erreur
from app.services.carnet import (
    TAILLE_MAX_PDF,
    TAILLE_MAX_SOURCE,
    PdfIllisibleError,
    decouper_en_passages,
    extraire_texte_pdf,
)
from app.services.eleve import get_profil_eleve
from app.services.encyclopedies import ArticleIndisponibleError, texte_article
from app.services.niveau import lire_niveau

router = APIRouter(prefix="/carnets", tags=["carnets"])

_CARNET_COLUMNS = "id,titre,matiere_id,description,created_at,updated_at"
_SOURCE_COLUMNS = "id,carnet_id,type,titre,url,nb_caracteres,created_at"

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
    carnet_ou_404(client, carnet_id, eleve_id)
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
        traduire_erreur(exc)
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
        traduire_erreur(exc)
    return CarnetRead.model_validate(ligne)


@router.get("/{carnet_id}", response_model=CarnetDetailRead, summary="Ouvrir un carnet")
def get_carnet(
    carnet_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> CarnetDetailRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    carnet = carnet_ou_404(client, carnet_id, eleve_id)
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
    carnet_ou_404(client, carnet_id, eleve_id)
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
        traduire_erreur(exc)
    if not lignes:
        raise HTTPException(status_code=404, detail="Carnet introuvable.")
    return CarnetRead.model_validate(lignes[0])


@router.get("/{carnet_id}/niveau", response_model=NiveauRead, summary="Le niveau de travail du carnet")
def get_niveau(carnet_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> NiveauRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    carnet = carnet_ou_404(client, carnet_id, eleve_id)
    return NiveauRead.model_validate(lire_niveau(client, str(carnet_id), carnet.get("matiere_id"), eleve_id))


@router.put("/{carnet_id}/niveau", response_model=NiveauRead, summary="Choisir le niveau, ou laisser les règles décider")
def put_niveau(
    carnet_id: UUID, donnees: NiveauUpdate, client: DataClient, current_user_id: CurrentUserId
) -> NiveauRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    carnet = carnet_ou_404(client, carnet_id, eleve_id)
    client.update_rows(
        "carnet", {"niveau_travail": donnees.niveau}, filters={"id": str(carnet_id), "eleve_id": eleve_id}
    )
    return NiveauRead.model_validate(lire_niveau(client, str(carnet_id), carnet.get("matiere_id"), eleve_id))


@router.delete(
    "/{carnet_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Supprimer un carnet et ses sources",
)
def delete_carnet(
    carnet_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> Response:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    carnet_ou_404(client, carnet_id, eleve_id)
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
    dependencies=[ActionLourde],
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
    """Le texte d'un article d'encyclopédie connue est ajouté après la note. Le serveur
    n'ouvre aucun autre site : seule la note de l'élève est alors gardée."""
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    carnet_ou_404(client, carnet_id, eleve_id)
    try:
        article = texte_article(str(donnees.url))
    except ArticleIndisponibleError:
        # Le lien reste utile : sa page se lira plus tard.
        article = None
    return _ajouter_source(
        client,
        carnet_id=carnet_id,
        eleve_id=eleve_id,
        type_source="lien",
        titre=donnees.titre,
        url=str(donnees.url),
        passages=decouper_en_passages(donnees.note or "") + decouper_en_passages(article or ""),
    )


@router.post(
    "/{carnet_id}/sources/{source_id}/texte",
    response_model=SourceRead,
    summary="Ajouter le texte de la page à un lien déjà enregistré",
)
def completer_source_lien(
    carnet_id: UUID, source_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> SourceRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    filtres = {"id": str(source_id), "carnet_id": str(carnet_id), "eleve_id": eleve_id}
    source = client.select_one("carnet_source", columns=_SOURCE_COLUMNS, filters=filtres)
    if source is None or source["type"] != "lien":
        raise HTTPException(status_code=404, detail="Source introuvable.")
    article = texte_article(str(source["url"]))
    if not article:
        raise HTTPException(status_code=422, detail="Eureka ne peut pas lire ce site. Collez un passage dans « Texte ».")
    try:
        client.rpc(
            "completer_lien_carnet", {"p_source_id": str(source_id), "p_passages": decouper_en_passages(article)}
        )
    except UpstreamError as exc:
        traduire_erreur(exc)
    return SourceRead.model_validate(
        client.select_one("carnet_source", columns=_SOURCE_COLUMNS, filters=filtres) or source
    )


async def lire_texte_pdf(fichier: UploadFile) -> str:
    """Texte d'un PDF envoyé ; le fichier lui-même n'est jamais gardé."""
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
    return texte


@router.post(
    "/{carnet_id}/sources/pdf",
    dependencies=[ActionLourde],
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
    texte = await lire_texte_pdf(fichier)
    if len(texte) > TAILLE_MAX_SOURCE:
        raise HTTPException(status_code=413, detail=MESSAGES_LIMITES["source_too_large"])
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
    carnet_ou_404(client, carnet_id, eleve_id)
    if not q.strip():
        return []
    lignes = client.rpc(
        "rechercher_carnet",
        {"p_carnet_id": str(carnet_id), "p_requete": q.strip(), "p_limite": 20},
    )
    return [ResultatRechercheRead.model_validate(ligne) for ligne in lignes or []]
