"""Couche d'accès données : client REST Supabase (PostgREST) minimal et typé.

Le jeton porté par la requête est transmis tel quel à PostgREST : les
policies RLS s'appliquent donc systématiquement (aucune requête ne
contourne la sécurité, cf. règles non négociables du projet).
"""
from __future__ import annotations

import logging
import ssl
from http.cookiejar import CookieJar, DefaultCookiePolicy
from typing import Any, Callable

import httpx

from app.core.errors import UnauthorizedError, UpstreamError

_TIMEOUT_SECONDS = 10.0
# Plafond par défaut de Supabase (max_rows).
_LIGNES_PAR_PAGE = 1000

_LOGGER = logging.getLogger("gradetrack.upstream")
_SYSTEM_SSL_CONTEXT = ssl.create_default_context()


# Connexions gardées ouvertes et partagées : sans cela, chaque requête refait la
# poignée de main TLS, l'étape la plus lente sur un petit serveur. Aucun cookie
# n'est conservé : le client sert à tous les comptes.
_SESSION = httpx.Client(
    verify=_SYSTEM_SSL_CONTEXT,
    cookies=CookieJar(policy=DefaultCookiePolicy(allowed_domains=[])),
    limits=httpx.Limits(max_connections=40, max_keepalive_connections=20, keepalive_expiry=50.0),
)


def _call_httpx(
    fn: Callable[..., httpx.Response],
    url: str,
    resource: str,
    *,
    rejouable: bool = False,
    **kwargs: Any,
) -> httpx.Response:
    """Exécute une requête httpx avec des erreurs typées.

    ``rejouable`` : une lecture est retentée une fois si Supabase a fermé entre-temps
    la connexion gardée ouverte. Une écriture ne l'est jamais.
    """
    try:
        try:
            return fn(url, **kwargs)
        except (httpx.RemoteProtocolError, httpx.ReadError):
            if not rejouable:
                raise
            return fn(url, **kwargs)
    except httpx.HTTPError as exc:
        _LOGGER.error(
            "Erreur réseau vers Supabase pour la ressource « %s » : %s",
            resource,
            exc,
        )
        raise UpstreamError(
            f"Impossible de joindre Supabase pour la ressource « {resource} ».",
        ) from exc


def lire_cles_publiques(base_url: str) -> dict[str, Any]:
    """Clés publiques qui signent les jetons du projet."""
    response = _call_httpx(
        _SESSION.get,
        f"{base_url}/auth/v1/.well-known/jwks.json",
        "auth.jwks",
        rejouable=True,
        timeout=_TIMEOUT_SECONDS,
    )
    _raise_for_status(response, "auth.jwks")
    return response.json()


class SupabaseRestClient:
    """Client HTTP PostgREST authentifié par le JWT de l'utilisateur courant."""

    def __init__(self, base_url: str, anon_key: str, access_token: str) -> None:
        self._base_url = base_url.rstrip("/")
        self._headers: dict[str, str] = {
            "apikey": anon_key,
            "Authorization": f"Bearer {access_token}",
        }

    # ------------------------------------------------------------------ SELECT

    def select_many(
        self,
        table: str,
        *,
        columns: str = "*",
        order: str | None = None,
        filters: dict[str, str] | None = None,
    ) -> list[dict[str, Any]]:
        """Liste des lignes de ``table`` après filtres PostgREST (``col=eq.valeur``)."""
        params: dict[str, str] = {"select": columns}
        if order:
            params["order"] = order
        for column, value in (filters or {}).items():
            params[column] = f"eq.{value}"

        response = _call_httpx(
            _SESSION.get,
            f"{self._base_url}/rest/v1/{table}",
            table,
            rejouable=True,
            params=params,
            headers=self._headers,
            timeout=_TIMEOUT_SECONDS,
        )
        _raise_for_status(response, table)
        return response.json()

    def select_in(
        self,
        table: str,
        colonne: str,
        valeurs: list[str],
        *,
        columns: str = "*",
        filters: dict[str, str] | None = None,
    ) -> list[dict[str, Any]]:
        """Lignes dont ``colonne`` vaut l'une des ``valeurs`` (filtre PostgREST ``in``)."""
        if not valeurs:
            return []
        params: dict[str, str] = {
            "select": columns,
            colonne: "in.(" + ",".join(f'"{v}"' for v in valeurs) + ")",
        }
        for column, value in (filters or {}).items():
            params[column] = f"eq.{value}"
        response = _call_httpx(
            _SESSION.get,
            f"{self._base_url}/rest/v1/{table}",
            table,
            rejouable=True,
            params=params,
            headers=self._headers,
            timeout=_TIMEOUT_SECONDS,
        )
        _raise_for_status(response, table)
        return response.json()

    def select_in_complet(
        self, table: str, colonne: str, valeurs: list[str], *, columns: str, order: str
    ) -> list[dict[str, Any]]:
        """Comme ``select_in``, au-delà des 1 000 lignes que Supabase renvoie par requête.

        ``order`` doit être un ordre total (finir par ``id``), sinon une ligne peut
        manquer ou se répéter d'une page à l'autre.
        """
        if not valeurs:
            return []
        lignes: list[dict[str, Any]] = []
        while True:
            response = _call_httpx(
                _SESSION.get,
                f"{self._base_url}/rest/v1/{table}",
                table,
                rejouable=True,
                params={
                    "select": columns,
                    colonne: "in.(" + ",".join(f'"{v}"' for v in valeurs) + ")",
                    "order": order,
                    "limit": str(_LIGNES_PAR_PAGE),
                    "offset": str(len(lignes)),
                },
                headers=self._headers,
                timeout=_TIMEOUT_SECONDS,
            )
            _raise_for_status(response, table)
            page = response.json()
            lignes.extend(page)
            if len(page) < _LIGNES_PAR_PAGE:
                return lignes

    def select_one(
        self,
        table: str,
        *,
        columns: str = "*",
        filters: dict[str, str],
    ) -> dict[str, Any] | None:
        """Première ligne correspondant aux filtres, ou ``None`` si aucune."""
        rows = self.select_many(table, columns=columns, filters=filters)
        return rows[0] if rows else None

    # ------------------------------------------------------------------ WRITE

    _REPRESENTATION_HEADERS = {"Prefer": "return=representation"}

    def insert_one(self, table: str, payload: dict[str, Any]) -> dict[str, Any]:
        """Insère une ligne et renvoie la ligne créée telle qu'enregistrée."""
        response = _call_httpx(
            _SESSION.post,
            f"{self._base_url}/rest/v1/{table}",
            table,
            json=payload,
            params={"select": "*"},
            headers={**self._headers, **self._REPRESENTATION_HEADERS},
            timeout=_TIMEOUT_SECONDS,
        )
        _raise_for_status(response, table)
        return response.json()[0]

    def insert_many(self, table: str, payloads: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Insère plusieurs lignes en une requête (tout ou rien), les renvoie."""
        if not payloads:
            return []
        response = _call_httpx(
            _SESSION.post,
            f"{self._base_url}/rest/v1/{table}",
            table,
            json=payloads,
            params={"select": "*"},
            headers={**self._headers, **self._REPRESENTATION_HEADERS},
            timeout=_TIMEOUT_SECONDS,
        )
        _raise_for_status(response, table)
        return response.json()

    def update_rows(
        self,
        table: str,
        payload: dict[str, Any],
        *,
        filters: dict[str, str],
    ) -> list[dict[str, Any]]:
        """Met à jour (PATCH) les lignes correspondant aux filtres, les renvoie."""
        params: dict[str, str] = {"select": "*"}
        for column, value in filters.items():
            params[column] = f"eq.{value}"
        response = _call_httpx(
            _SESSION.patch,
            f"{self._base_url}/rest/v1/{table}",
            table,
            json=payload,
            params=params,
            headers={**self._headers, **self._REPRESENTATION_HEADERS},
            timeout=_TIMEOUT_SECONDS,
        )
        _raise_for_status(response, table)
        return response.json()

    def delete_rows(self, table: str, *, filters: dict[str, str]) -> None:
        """Supprime les lignes correspondant aux filtres."""
        params: dict[str, str] = {}
        for column, value in filters.items():
            params[column] = f"eq.{value}"
        response = _call_httpx(
            _SESSION.delete,
            f"{self._base_url}/rest/v1/{table}",
            table,
            params=params,
            headers=self._headers,
            timeout=_TIMEOUT_SECONDS,
        )
        _raise_for_status(response, table)

    def rpc(self, function_name: str, payload: dict[str, Any]) -> Any:
        """Appelle une fonction Postgres avec le JWT courant pour conserver la RLS."""
        response = _call_httpx(
            _SESSION.post,
            f"{self._base_url}/rest/v1/rpc/{function_name}",
            f"rpc/{function_name}",
            json=payload,
            headers=self._headers,
            timeout=_TIMEOUT_SECONDS,
        )
        _raise_for_status(response, f"rpc/{function_name}")
        if response.status_code == 204 or not response.content:
            return None
        return response.json()

    # ------------------------------------------------------------------ AUTH

    def get_authenticated_user(self) -> dict[str, Any]:
        """Valide le JWT auprès de Supabase Auth et renvoie le profil utilisateur."""
        response = _call_httpx(
            _SESSION.get,
            f"{self._base_url}/auth/v1/user",
            "auth.users",
            rejouable=True,
            headers=self._headers,
            timeout=_TIMEOUT_SECONDS,
        )
        if response.status_code == 401:
            raise UnauthorizedError("Jeton Supabase invalide ou expiré.")
        _raise_for_status(response, "auth.users")
        return response.json()


def _raise_for_status(response: httpx.Response, resource: str) -> None:
    """Traduit une erreur HTTP Supabase en erreur applicative typée."""
    if response.is_success:
        return
    _LOGGER.error(
        "Supabase a répondu %s pour la ressource « %s ». Corps : %s",
        response.status_code,
        resource,
        response.text,
    )
    try:
        payload = response.json()
    except ValueError:
        payload = {}
    details: dict[str, Any] = {"status_code": response.status_code}
    if isinstance(payload, dict):
        if isinstance(payload.get("code"), str):
            details["upstream_code"] = payload["code"]
        if isinstance(payload.get("details"), str):
            details["upstream_details"] = payload["details"]
    raise UpstreamError(
        f"Supabase a répondu {response.status_code} pour la ressource « {resource} ».",
        details=details,
    )
