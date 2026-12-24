"""Photo d'un cours : lecture par une IA simulée, rien n'est gardé."""
from __future__ import annotations

import base64
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app.services.ia import (
    MODELE_PAR_DEFAUT,
    MODELE_SECOURS,
    CloudflareIa,
    IaAvecSecours,
    IaIndisponibleError,
    PageLue,
    lire_photo,
)
from tests.test_generation import CARNET_A, CARNET_B, FakeQuotaClient, _brancher, base  # noqa: F401

JPEG = b"\xff\xd8\xff\xe0contenu"


class Lecteur:
    def __init__(self, reponse: str | Exception) -> None:
        self.reponse = reponse
        self.images: list[bytes] = []

    def lire_image(self, systeme: str, consigne: str, jpeg: bytes, *, max_tokens: int) -> str:
        self.images.append(jpeg)
        if isinstance(self.reponse, Exception):
            raise self.reponse
        return self.reponse


def _envoyer(client: TestClient, contenu: bytes = JPEG, carnet: str = CARNET_A) -> Any:
    return client.post(f"/carnets/{carnet}/photos/lire", files={"photo": ("page.jpg", contenu, "image/jpeg")})


@pytest.mark.parametrize(
    ("reponse", "attendu"),
    [
        ("TITRE : La loi d'Ohm\n\nU = R × I\nR en [?]", PageLue("La loi d'Ohm", "U = R × I\nR en [?]")),
        ("TITRE :\nU = R × I", PageLue("", "U = R × I")),
        ("```text\n**TITRE : Ohm**\nU = R × I\n```", PageLue("Ohm", "U = R × I")),
        ("U = R × I", PageLue("", "U = R × I")),
        ("ILLISIBLE", None),
        ("TITRE :\n\nIllisible.", None),
        ("TITRE : Ohm", None),
        ("", None),
    ],
)
def test_reponse_du_modele(reponse: str, attendu: PageLue | None) -> None:
    assert lire_photo(Lecteur(reponse), JPEG) == attendu  # type: ignore[arg-type]


def test_lit_une_photo_sans_rien_enregistrer(client_eleve_a: TestClient, base: FakeQuotaClient) -> None:  # noqa: F811
    lecteur = Lecteur("TITRE : Ohm\nU = R × I")
    avant = {table: len(lignes) for table, lignes in base._tables.items()}
    reponse = _envoyer(_brancher(client_eleve_a, base, lecteur))  # type: ignore[arg-type]
    assert reponse.status_code == 200, reponse.text
    assert reponse.json() == {"titre": "Ohm", "texte": "U = R × I", "utilisations_restantes": 19}
    assert lecteur.images == [JPEG]
    assert {table: len(lignes) for table, lignes in base._tables.items()} == avant


def test_refus_avant_l_ia(client_eleve_a: TestClient, base: FakeQuotaClient) -> None:  # noqa: F811
    lecteur = Lecteur("x")
    client = _brancher(client_eleve_a, base, lecteur)  # type: ignore[arg-type]
    assert _envoyer(client, carnet=CARNET_B).status_code == 404
    assert _envoyer(client, b"%PDF-1.4").status_code == 422
    assert _envoyer(client, JPEG + b"0" * (3 * 1024 * 1024)).status_code == 413
    assert lecteur.images == [] and base.utilisees == 0


def test_quota_rendu_si_panne_mais_garde_si_illisible(client_eleve_a: TestClient, base: FakeQuotaClient) -> None:  # noqa: F811
    assert _envoyer(_brancher(client_eleve_a, base, Lecteur(IaIndisponibleError("panne")))).status_code == 503  # type: ignore[arg-type]
    assert base.utilisees == 0
    illisible = _envoyer(_brancher(client_eleve_a, base, Lecteur("ILLISIBLE")))  # type: ignore[arg-type]
    assert illisible.status_code == 422
    assert base.utilisees == 1
    base.limite_atteinte = True
    assert _envoyer(client_eleve_a).status_code == 429


def test_l_image_part_toujours_vers_gemma(monkeypatch: pytest.MonkeyPatch) -> None:
    envois: list[tuple[str, dict[str, Any]]] = []

    def post(url: str, **kw: Any) -> httpx.Response:
        envois.append((url, kw["json"]))
        return httpx.Response(200, json={"success": True, "result": {"choices": [{"message": {"content": "ok"}}]}})

    monkeypatch.setattr(httpx, "post", post)
    mistral = CloudflareIa(account_id="c", jeton="j", modele=MODELE_SECOURS)
    assert mistral.lire_image("s", "lis", JPEG, max_tokens=5) == "ok"
    assert IaAvecSecours(CloudflareIa(account_id="c", jeton="j"), mistral).lire_image("s", "lis", JPEG, max_tokens=5) == "ok"
    for url, corps in envois:
        assert url.endswith(MODELE_PAR_DEFAUT)
        assert corps["temperature"] == 0
        assert corps["chat_template_kwargs"] == {"enable_thinking": False}
        image, texte = corps["messages"][1]["content"]
        assert image["image_url"]["url"] == "data:image/jpeg;base64," + base64.b64encode(JPEG).decode()
        assert texte == {"type": "text", "text": "lis"}
