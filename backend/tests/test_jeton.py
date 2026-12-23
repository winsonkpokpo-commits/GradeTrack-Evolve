"""Contrôle local des jetons : ce qui passe, ce qui est refusé, ce qui est renvoyé à Supabase."""
from __future__ import annotations

import json
import time
from typing import Any

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec

from app.core.config import Settings
from app.core.errors import UnauthorizedError, UpstreamError
from app.core.jeton import ClesPubliques, utilisateur_du_jeton
from app.dependencies import auth

URL = "https://example.supabase.co"
EMETTEUR = f"{URL}/auth/v1"
CLE = ec.generate_private_key(ec.SECP256R1())


def _publique(cle: ec.EllipticCurvePrivateKey, kid: str = "k1") -> dict[str, Any]:
    return json.loads(jwt.algorithms.ECAlgorithm.to_jwk(cle.public_key())) | {"kid": kid, "alg": "ES256"}


def _jeton(cle: Any = CLE, kid: str | None = "k1", alg: str = "ES256", **contenu: Any) -> str:
    base = {"sub": "u1", "aud": "authenticated", "iss": EMETTEUR, "exp": int(time.time()) + 600}
    corps = {k: v for k, v in (base | contenu).items() if v is not None}
    return jwt.encode(corps, cle, algorithm=alg, headers={"kid": kid} if kid else None)


def _cles() -> ClesPubliques:
    return ClesPubliques(lambda: {"keys": [_publique(CLE)]})


def test_jeton_valide() -> None:
    assert utilisateur_du_jeton(_jeton(), _cles(), EMETTEUR) == "u1"


@pytest.mark.parametrize(
    "jeton",
    [
        _jeton(exp=int(time.time()) - 60),
        _jeton(exp=None),
        _jeton(sub=None),
        _jeton(aud="anon"),
        _jeton(iss="https://autre.supabase.co/auth/v1"),
        _jeton(cle=ec.generate_private_key(ec.SECP256R1())),
        _jeton()[:-6] + "AAAAAA",
        "pas-un-jeton",
    ],
    ids=["expire", "sans-expiration", "sans-compte", "anonyme", "autre-projet", "autre-cle", "falsifie", "illisible"],
)
def test_jeton_refuse(jeton: str) -> None:
    with pytest.raises(UnauthorizedError):
        utilisateur_du_jeton(jeton, _cles(), EMETTEUR)


def test_les_autres_signatures_ne_sont_jamais_acceptees_localement() -> None:
    secret = "x" * 40
    assert utilisateur_du_jeton(_jeton(cle=secret, alg="HS256"), _cles(), EMETTEUR) is None
    assert utilisateur_du_jeton(_jeton(cle=None, alg="none"), _cles(), EMETTEUR) is None
    assert utilisateur_du_jeton(_jeton(kid="inconnue"), _cles(), EMETTEUR) is None


def test_cles_lues_une_fois_puis_relues_au_plus_chaque_minute() -> None:
    lectures: list[int] = []
    heure = [0.0]
    publiees = [_publique(CLE)]

    def lire() -> dict[str, Any]:
        lectures.append(1)
        return {"keys": publiees}

    cles = ClesPubliques(lire, horloge=lambda: heure[0])
    for _ in range(3):
        assert cles.trouver("k1") is not None
    assert cles.trouver("k2") is None
    assert len(lectures) == 1

    publiees.append(_publique(ec.generate_private_key(ec.SECP256R1()), "k2"))
    heure[0] = 61.0
    assert cles.trouver("k2") is not None
    assert len(lectures) == 2


def test_supabase_tranche_si_les_cles_sont_illisibles(monkeypatch: pytest.MonkeyPatch) -> None:
    def panne(_: str) -> dict[str, Any]:
        raise UpstreamError("panne")

    auth._cles_du_projet.cache_clear()
    monkeypatch.setattr(auth, "lire_cles_publiques", panne)
    monkeypatch.setattr(auth.SupabaseRestClient, "get_authenticated_user", lambda self: {"id": "u-distant"})
    assert auth.get_current_user_id(_jeton(), Settings(URL, "cle")) == "u-distant"
    auth._cles_du_projet.cache_clear()


def test_aucun_appel_a_supabase_auth_pour_un_jeton_connu(monkeypatch: pytest.MonkeyPatch) -> None:
    def interdit(self: object) -> dict[str, Any]:
        raise AssertionError("appel inutile")

    auth._cles_du_projet.cache_clear()
    monkeypatch.setattr(auth, "lire_cles_publiques", lambda _: {"keys": [_publique(CLE)]})
    monkeypatch.setattr(auth.SupabaseRestClient, "get_authenticated_user", interdit)
    assert auth.get_current_user_id(_jeton(), Settings(URL, "cle")) == "u1"
    with pytest.raises(UnauthorizedError):
        auth.get_current_user_id(_jeton(exp=1), Settings(URL, "cle"))
    auth._cles_du_projet.cache_clear()
