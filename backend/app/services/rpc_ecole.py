"""Appels des fonctions SQL de l'espace établissement, avec refus expliqués.

Les fonctions lèvent PT403/PT404/PT409/PT413/PT422/PT429 avec un jeton dans ``detail`` ;
chaque routeur fournit le message français de ses jetons.
"""
from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from fastapi import HTTPException

from app.core.errors import UpstreamError
from app.db.rest_client import SupabaseRestClient


def appeler(
    client: SupabaseRestClient, nom: str, parametres: dict[str, Any], messages: Mapping[str, str]
) -> Any:
    try:
        return client.rpc(nom, parametres)
    except UpstreamError as exc:
        details = exc.details or {}
        code = str(details.get("upstream_code") or "")
        message = messages.get(str(details.get("upstream_details") or ""))
        if message and code in {"PT403", "PT404", "PT409", "PT413", "PT422", "PT429"}:
            raise HTTPException(status_code=int(code[2:]), detail=message) from exc
        raise


def appeler_liste(
    client: SupabaseRestClient, nom: str, parametres: dict[str, Any], messages: Mapping[str, str]
) -> list[dict[str, Any]]:
    resultat = appeler(client, nom, parametres, messages)
    if not isinstance(resultat, list):
        raise UpstreamError(f"La RPC {nom} a renvoyé un résultat inattendu.")
    return resultat
