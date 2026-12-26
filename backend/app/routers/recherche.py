"""Une seule barre pour chercher : mes cours, les cours partagés, les ressources, et plus loin avec Eureka."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from typing import Any

from fastapi import APIRouter, HTTPException, Query

from app.core.errors import AppError, UpstreamError
from app.db.rest_client import SupabaseRestClient
from app.dependencies.auth import ActionLourde, CurrentUserId, DataClient
from app.routers.generation import ClientIaDep, _rendre, _reserver
from app.schemas.recherche import (
    ArticleRead,
    RechercheEurekaCreate,
    RechercheEurekaRead,
    RechercheRead,
    ThemeRead,
)
from app.services.eleve import get_profil_eleve
from app.services.encyclopedies import lire_article
from app.services.ia import IaIndisponibleError
from app.services.recherche import analyser, chercher_sites, chercher_themes, themes
from app.services.recherche_ia import rechercher
from app.services.ressource import niveau_canonique

router = APIRouter(prefix="/recherche", tags=["recherche"])

_COURS_MAX = 8


def _niveau_eleve(client: SupabaseRestClient, eleve_id: str) -> str | None:
    profil = client.select_one("eleve", columns="niveau", filters={"id": eleve_id})
    return niveau_canonique((profil or {}).get("niveau"))


def _mes_cours(client: SupabaseRestClient, mots: tuple[str, ...], corriges: tuple[str, ...]) -> list[dict[str, Any]]:
    """Tous les mots, puis les mots corrigés, puis un seul des mots : la première recherche qui trouve."""
    essais = [" ".join(mots), " ".join(corriges)]
    if len(mots) > 1:
        essais.append(" or ".join(dict.fromkeys((*mots, *corriges))))
    for requete in dict.fromkeys(e for e in essais if e):
        lignes = client.rpc("rechercher_mes_cours", {"p_requete": requete, "p_limite": _COURS_MAX})
        if not isinstance(lignes, list):
            raise UpstreamError("La recherche a renvoyé un résultat inattendu.")
        if lignes:
            return lignes
    return []


@router.get("", response_model=RechercheRead, summary="Chercher dans mes cours et les ressources")
def chercher_partout(
    client: DataClient, current_user_id: CurrentUserId, q: str = Query(min_length=2, max_length=100)
) -> RechercheRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    with ThreadPoolExecutor(max_workers=3) as executeur:
        catalogue = executeur.submit(
            client.select_many, "ressource", columns="titre,url,categorie,description,tags,matieres,niveaux"
        )
        sources = executeur.submit(
            client.select_many, "carnet_source", columns="titre", filters={"eleve_id": eleve_id}
        )
        niveau = executeur.submit(_niveau_eleve, client, eleve_id)
    ressources = catalogue.result()
    connus = [str(l["titre"]) for l in (*ressources, *sources.result())]
    connus += [str(tag) for r in ressources for tag in r.get("tags") or []]
    demande = analyser(q, connus)
    return RechercheRead.model_validate(
        {
            "correction": demande.correction,
            "cours": _mes_cours(client, demande.mots, demande.corriges),
            "ressources": chercher_themes(demande, niveau.result()) + chercher_sites(demande, ressources),
        }
    )


@router.get("/themes", response_model=list[ThemeRead], summary="Thèmes de ma classe")
def lister_themes(client: DataClient, current_user_id: CurrentUserId) -> list[ThemeRead]:
    niveau = _niveau_eleve(client, str(get_profil_eleve(client, current_user_id)["id"]))
    return [ThemeRead.model_validate(t) for t in themes() if niveau is None or niveau in t["niveaux"]]


@router.get("/article", dependencies=[ActionLourde], response_model=ArticleRead, summary="Lire un article sans quitter GradeTrack")
def lire(current_user_id: CurrentUserId, url: str = Query(max_length=2000)) -> ArticleRead:
    article = lire_article(url)
    if article is None:
        raise HTTPException(status_code=422, detail="Cette page ne se lit pas ici. Ouvrez-la dans un nouvel onglet.")
    return ArticleRead.model_validate(article)


@router.post("/eureka", response_model=RechercheEurekaRead, summary="Chercher plus loin sur un thème (IA)")
def chercher_avec_eureka(
    donnees: RechercheEurekaCreate, client: DataClient, current_user_id: CurrentUserId, client_ia: ClientIaDep
) -> RechercheEurekaRead:
    if client_ia is None:
        raise IaIndisponibleError("La recherche avec Eureka n'est pas encore activée sur ce serveur.")
    niveau = _niveau_eleve(client, str(get_profil_eleve(client, current_user_id)["id"]))
    restantes = _reserver(client)
    try:
        pages = rechercher(client_ia, donnees.demande, niveau)
    except AppError:
        _rendre(client)
        raise
    if not pages:
        _rendre(client)
        restantes += 1
    return RechercheEurekaRead(pages=pages, restantes=restantes)
