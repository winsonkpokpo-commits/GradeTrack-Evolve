"""Contrôle local des jetons Supabase, avec les clés publiques du projet.

Évite un aller-retour vers Supabase Auth à chaque requête. PostgREST contrôle
de toute façon le même jeton, de la même manière, avant d'appliquer la RLS.
"""
from __future__ import annotations

import logging
import threading
import time
from typing import Callable

import jwt

from app.core.errors import UnauthorizedError

_LOGGER = logging.getLogger("gradetrack.jeton")
# Jamais HS256 : sa clé est secrète et n'est pas connue de l'API.
_ALGORITHMES = ("ES256", "RS256")
_TOLERANCE_SECONDES = 10
# Une clé inconnue ne fait relire les clés publiques qu'une fois par minute.
_DELAI_RELECTURE = 60.0


class ClesPubliques:
    """Clés publiques du projet, gardées en mémoire et relues si une clé est inconnue."""

    def __init__(self, lire: Callable[[], dict], horloge: Callable[[], float] = time.monotonic) -> None:
        self._lire = lire
        self._horloge = horloge
        self._cles: dict[str, jwt.PyJWK] = {}
        self._lu_a: float | None = None
        self._verrou = threading.Lock()

    def trouver(self, kid: str) -> jwt.PyJWK | None:
        cle = self._cles.get(kid)
        if cle is not None:
            return cle
        with self._verrou:
            recente = self._lu_a is not None and self._horloge() - self._lu_a < _DELAI_RELECTURE
            if kid not in self._cles and not recente:
                self._lu_a = self._horloge()
                self._cles = {
                    c["kid"]: jwt.PyJWK(c)
                    for c in self._lire().get("keys", [])
                    if c.get("kid") and c.get("alg") in _ALGORITHMES
                }
            return self._cles.get(kid)


def utilisateur_du_jeton(jeton: str, cles: ClesPubliques, emetteur: str) -> str | None:
    """Identifiant du compte, ou ``None`` si seul Supabase Auth peut trancher.

    Un jeton signé avec une clé connue mais expiré ou falsifié lève une erreur 401.
    """
    try:
        entete = jwt.get_unverified_header(jeton)
    except jwt.InvalidTokenError as exc:
        raise UnauthorizedError("Jeton Supabase invalide ou expiré.") from exc
    algorithme, kid = entete.get("alg"), entete.get("kid")
    if algorithme not in _ALGORITHMES or not isinstance(kid, str):
        return None
    cle = cles.trouver(kid)
    if cle is None:
        return None
    if cle.algorithm_name != algorithme:
        raise UnauthorizedError("Jeton Supabase invalide ou expiré.")
    try:
        contenu = jwt.decode(
            jeton,
            cle,
            algorithms=[algorithme],
            audience="authenticated",
            issuer=emetteur,
            leeway=_TOLERANCE_SECONDES,
            options={"require": ["exp", "sub"]},
        )
    except jwt.InvalidTokenError as exc:
        raise UnauthorizedError("Jeton Supabase invalide ou expiré.") from exc
    return str(contenu["sub"])
