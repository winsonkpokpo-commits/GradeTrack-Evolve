"""Dépendances FastAPI : authentification Supabase et accès données.

Principe : le JWT porté par l'en-tête ``Authorization: Bearer ...`` est
validé avec les clés publiques du projet, puis transmis tel quel à PostgREST afin
que les policies RLS s'appliquent sur chaque requête.
"""
from __future__ import annotations

from functools import lru_cache
from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import Settings, get_settings
from app.core.errors import UnauthorizedError, UpstreamError
from app.core.limite import GENERALE, JETONS_INCONNUS, LOURDE
from app.core.jeton import ClesPubliques, utilisateur_du_jeton
from app.db.rest_client import SupabaseRestClient, lire_cles_publiques

_bearer_scheme = HTTPBearer(auto_error=False)


def get_access_token(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer_scheme)],
) -> str:
    """Extrait le jeton brut de l'en-tête Bearer (401 typé si absent)."""
    if credentials is None:
        raise UnauthorizedError("Jeton d'authentification manquant (Authorization: Bearer).")
    return credentials.credentials


@lru_cache(maxsize=4)
def _cles_du_projet(supabase_url: str) -> ClesPubliques:
    return ClesPubliques(lambda: lire_cles_publiques(supabase_url))


def get_current_user_id(
    access_token: Annotated[str, Depends(get_access_token)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> str:
    """Valide le JWT et renvoie l'``id`` utilisateur.

    Le contrôle est local. Supabase Auth n'est consulté que si les clés publiques
    manquent ou ne correspondent pas au jeton.
    """
    try:
        utilisateur = utilisateur_du_jeton(
            access_token, _cles_du_projet(settings.supabase_url), f"{settings.supabase_url}/auth/v1"
        )
    except UpstreamError:
        utilisateur = None
    if utilisateur is not None:
        GENERALE.consommer(utilisateur)
        return utilisateur
    JETONS_INCONNUS.consommer("tous")
    client = SupabaseRestClient(settings.supabase_url, settings.supabase_anon_key, access_token)
    user = client.get_authenticated_user()
    GENERALE.consommer(str(user["id"]))
    return str(user["id"])


def get_data_client(
    access_token: Annotated[str, Depends(get_access_token)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> SupabaseRestClient:
    """Client PostgREST portant le JWT de l'utilisateur (RLS active)."""
    return SupabaseRestClient(settings.supabase_url, settings.supabase_anon_key, access_token)


CurrentUserId = Annotated[str, Depends(get_current_user_id)]
DataClient = Annotated[SupabaseRestClient, Depends(get_data_client)]


def limiter_action_lourde(current_user_id: CurrentUserId) -> None:
    """À poser sur une route coûteuse, en plus de la limite générale."""
    LOURDE.consommer(current_user_id)


ActionLourde = Depends(limiter_action_lourde)
