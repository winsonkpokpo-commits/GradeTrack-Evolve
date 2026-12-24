"""Génération IA de fiches et de questions (0030), avec une IA simulée."""
from __future__ import annotations

import json
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from app.dependencies.auth import get_data_client
from app.routers.generation import get_client_ia
from app.services import ia
from app.services.ia import CloudflareIa, IaIndisponibleError, QuotaIaError, analyser_generation
from tests.conftest import ELEVE_A_ID, ELEVE_B_ID, ELEVES, FakeSupabaseClient

CARNET_A = "c3000000-0000-4000-8000-00000000000a"
CARNET_B = "c3000000-0000-4000-8000-00000000000b"
SOURCE_A = "53000000-0000-4000-8000-00000000000a"
SOURCE_VIDE = "53000000-0000-4000-8000-0000000000ee"
SOURCE_B = "53000000-0000-4000-8000-00000000000b"
P1 = "93000000-0000-4000-8000-000000000001"
P2 = "93000000-0000-4000-8000-000000000002"

REPONSE_IA = json.dumps(
    {
        "fiches": [
            {"recto": "Que dit la loi d'Ohm ?", "verso": "U = R × I", "passage": 1},
            {"recto": "Unité de la résistance ?", "verso": "L'ohm (Ω)", "passage": "P2"},
            {"recto": "que dit la loi d'ohm ?", "verso": "doublon", "passage": 1},
            {"recto": "", "verso": "recto vide"},
            {"recto": "Passage inconnu ?", "verso": "Oui", "passage": 99},
        ],
        "questions": [
            {"type": "qcm", "enonce": "Unité de la tension ?", "choix": ["Volt", "Ampère", "Ohm"],
             "reponse": "Volt", "explication": "U en volts.", "passage": 1},
            {"type": "qcm", "enonce": "Réponse hors choix", "choix": ["A", "B"], "reponse": "C"},
            {"type": "vrai_faux", "enonce": "Des résistances en série s'additionnent.", "reponse": True,
             "passage": 2},
            {"type": "reponse_courte", "enonce": "Symbole de l'ohm ?", "reponses": ["Ω", "oméga"]},
            {"type": "dissertation", "enonce": "Inconnu"},
        ],
    },
    ensure_ascii=False,
)


class FausseIa:
    def __init__(self, reponse: str | Exception = REPONSE_IA) -> None:
        self.reponse = reponse
        self.messages: list[str] = []

    def completer(self, systeme: str, utilisateur: str, *, max_tokens: int) -> str:
        self.messages.append(utilisateur)
        if isinstance(self.reponse, Exception):
            raise self.reponse
        return self.reponse


class FakeQuotaClient(FakeSupabaseClient):
    def __init__(self, tables: dict[str, list[dict[str, Any]]], limite_atteinte: bool = False) -> None:
        super().__init__(tables)
        self.utilisees = 0
        self.limite_atteinte = limite_atteinte

    def rpc(self, function_name: str, payload: dict[str, Any]) -> Any:
        if function_name == "reserver_generation_ia":
            if self.limite_atteinte or self.utilisees >= payload["p_limite"]:
                raise UpstreamError("429", details={"upstream_code": "PT429", "upstream_details": "ia_quota_reached"})
            self.utilisees += 1
            return payload["p_limite"] - self.utilisees
        if function_name == "annuler_generation_ia":
            self.utilisees = max(self.utilisees - 1, 0)
            return None
        raise AssertionError(f"RPC inattendue : {function_name}")


@pytest.fixture()
def base() -> FakeQuotaClient:
    return FakeQuotaClient(
        {
            "eleve": [dict(ligne) for ligne in ELEVES],
            "carnet": [
                {"id": CARNET_A, "eleve_id": ELEVE_A_ID, "titre": "PCT"},
                {"id": CARNET_B, "eleve_id": ELEVE_B_ID, "titre": "B"},
            ],
            "carnet_source": [
                {"id": SOURCE_A, "carnet_id": CARNET_A, "eleve_id": ELEVE_A_ID, "titre": "Électricité"},
                {"id": SOURCE_VIDE, "carnet_id": CARNET_A, "eleve_id": ELEVE_A_ID, "titre": "Lien sans note"},
                {"id": SOURCE_B, "carnet_id": CARNET_B, "eleve_id": ELEVE_B_ID, "titre": "Cours de B"},
            ],
            "carnet_passage": [
                {"id": P2, "source_id": SOURCE_A, "eleve_id": ELEVE_A_ID, "ordre": 2,
                 "texte": "Des résistances en série s'additionnent."},
                {"id": P1, "source_id": SOURCE_A, "eleve_id": ELEVE_A_ID, "ordre": 1,
                 "texte": "La loi d'Ohm : U = R × I. La tension se mesure en volts."},
            ],
            "fiche": [],
            "question_quiz": [],
        }
    )


def _brancher(client: TestClient, base: FakeQuotaClient, ia_: FausseIa | None) -> TestClient:
    client.app.dependency_overrides[get_data_client] = lambda: base
    client.app.dependency_overrides[get_client_ia] = lambda: ia_
    return client


def _url(carnet: str = CARNET_A, source: str = SOURCE_A) -> str:
    return f"/carnets/{carnet}/sources/{source}/generer"


def test_genere_et_enregistre_les_fiches_et_questions_valides(client_eleve_a: TestClient, base: FakeQuotaClient) -> None:
    fausse = FausseIa()
    client = _brancher(client_eleve_a, base, fausse)

    reponse = client.post(_url())

    assert reponse.status_code == 201, reponse.text
    assert reponse.json() == {"nb_fiches": 3, "nb_questions": 3, "generations_restantes": 19}
    fiches = base._tables["fiche"]
    assert [f["recto"] for f in fiches] == ["Que dit la loi d'Ohm ?", "Unité de la résistance ?", "Passage inconnu ?"]
    assert [f["passage_id"] for f in fiches] == [P1, P2, None]
    assert all(f["origine"] == "ia" and f["eleve_id"] == ELEVE_A_ID and f["carnet_id"] == CARNET_A for f in fiches)
    questions = base._tables["question_quiz"]
    assert [q["type"] for q in questions] == ["qcm", "vrai_faux", "reponse_courte"]
    assert questions[1]["reponses_acceptees"] == ["vrai"]
    assert all(q["origine"] == "ia" for q in questions)
    # Seul le cours part chez le fournisseur, dans l'ordre des passages.
    message = fausse.messages[0]
    assert message.index("[P1]\nLa loi d'Ohm") < message.index("[P2]\nDes résistances")
    assert ELEVE_A_ID not in message


def test_la_source_d_un_autre_eleve_est_introuvable(client_eleve_a: TestClient, base: FakeQuotaClient) -> None:
    client = _brancher(client_eleve_a, base, FausseIa())
    assert client.post(_url(CARNET_B, SOURCE_B)).status_code == 404
    assert client.post(_url(CARNET_A, SOURCE_B)).status_code == 404
    assert base.utilisees == 0


def test_une_source_sans_texte_est_refusee_sans_consommer_le_quota(client_eleve_a: TestClient, base: FakeQuotaClient) -> None:
    client = _brancher(client_eleve_a, base, FausseIa())
    reponse = client.post(_url(source=SOURCE_VIDE))
    assert reponse.status_code == 422
    assert "pas de texte" in reponse.json()["detail"]
    assert base.utilisees == 0


def test_quota_du_jour_atteint(client_eleve_a: TestClient, base: FakeQuotaClient) -> None:
    base.limite_atteinte = True
    fausse = FausseIa()
    client = _brancher(client_eleve_a, base, fausse)
    reponse = client.post(_url())
    assert reponse.status_code == 429
    assert "utilisations de l'IA du jour" in reponse.json()["error"]["message"]
    assert fausse.messages == []


@pytest.mark.parametrize(
    ("reponse_ia", "statut"),
    [
        (IaIndisponibleError("Le service d'IA ne répond pas."), 503),
        (QuotaIaError("Quota global épuisé."), 429),
        ("Désolé, je ne peux pas.", 503),
        (json.dumps({"fiches": [{"recto": ""}], "questions": []}), 503),
    ],
)
def test_un_echec_de_l_ia_rend_la_generation(
    client_eleve_a: TestClient, base: FakeQuotaClient, reponse_ia: str | Exception, statut: int
) -> None:
    client = _brancher(client_eleve_a, base, FausseIa(reponse_ia))
    reponse = client.post(_url())
    assert reponse.status_code == statut
    assert base.utilisees == 0
    assert base._tables["fiche"] == []


def test_ia_non_configuree(client_eleve_a: TestClient, base: FakeQuotaClient) -> None:
    client = _brancher(client_eleve_a, base, None)
    reponse = client.post(_url())
    assert reponse.status_code == 503
    assert "pas encore activée" in reponse.json()["error"]["message"]


def test_anonyme_refuse(client_anonyme: TestClient) -> None:
    assert client_anonyme.post(_url()).status_code == 401


# ---------------------------------------------------------- Analyse et client


def test_analyse_tolere_les_blocs_de_code_et_limite_le_nombre() -> None:
    fiches = [{"recto": f"Q{i}", "verso": "R"} for i in range(30)]
    texte = "Voici :\n```json\n" + json.dumps({"fiches": fiches}) + "\n```"
    generation = analyser_generation(texte, [])
    assert len(generation.fiches) == ia.FICHES_MAX
    assert generation.questions == []
    assert analyser_generation("pas de json", []).fiches == []


def test_un_cours_long_est_lu_du_debut_a_la_fin() -> None:
    court = [("1", "a" * 1000), ("2", "b" * 1000)]
    assert ia.choisir_passages(court) == court

    long = [(str(i), "x" * 1000) for i in range(100)]
    choisis = ia.choisir_passages(long)
    numeros = [int(i) for i, _ in choisis]
    assert sum(len(t) for _, t in choisis) <= ia.LECTURE_MAX
    assert len(choisis) >= 38
    assert numeros[0] == 0 and numeros[-1] >= 97
    assert max(b - a for a, b in zip(numeros, numeros[1:])) <= 4


class _Reponse:
    def __init__(self, statut: int, corps: Any) -> None:
        self.status_code = statut
        self._corps = corps
        self.is_success = 200 <= statut < 300

    def json(self) -> Any:
        return self._corps


def test_client_cloudflare(monkeypatch: pytest.MonkeyPatch) -> None:
    appels: list[dict[str, Any]] = []

    def post(url: str, **kwargs: Any) -> _Reponse:
        appels.append({"url": url} | kwargs)
        return _Reponse(200, {"success": True, "result": {"response": "{\"fiches\": []}"}})

    monkeypatch.setattr(httpx, "post", post)
    client = CloudflareIa(account_id="acc", jeton="secret", modele=ia.MODELE_SECOURS)
    assert client.completer("sys", "cours", max_tokens=100) == "{\"fiches\": []}"
    assert appels[0]["url"].endswith("/accounts/acc/ai/run/@cf/mistralai/mistral-small-3.1-24b-instruct")
    assert appels[0]["headers"] == {"Authorization": "Bearer secret"}
    assert appels[0]["json"]["messages"][1] == {"role": "user", "content": "cours"}
    assert "chat_template_kwargs" not in appels[0]["json"]

    # Réponse déjà décodée en objet par le modèle.
    monkeypatch.setattr(httpx, "post", lambda url, **kw: _Reponse(200, {"success": True, "result": {"response": {"fiches": []}}}))
    assert json.loads(client.completer("s", "c", max_tokens=1)) == {"fiches": []}

    monkeypatch.setattr(httpx, "post", lambda url, **kw: _Reponse(429, {"success": False}))
    with pytest.raises(QuotaIaError):
        client.completer("s", "c", max_tokens=1)
    # Modèle saturé : 429 aussi, mais le quota n'est pas épuisé.
    monkeypatch.setattr(httpx, "post", lambda url, **kw: _Reponse(429, {"success": False, "errors": [{"code": 3040}]}))
    with pytest.raises(IaIndisponibleError):
        client.completer("s", "c", max_tokens=1)
    monkeypatch.setattr(httpx, "post", lambda url, **kw: _Reponse(500, {"success": False, "errors": [{"code": 1}]}))
    with pytest.raises(IaIndisponibleError):
        client.completer("s", "c", max_tokens=1)

    def panne(url: str, **kwargs: Any) -> _Reponse:
        raise httpx.ConnectError("réseau")

    monkeypatch.setattr(httpx, "post", panne)
    with pytest.raises(IaIndisponibleError):
        client.completer("s", "c", max_tokens=1)


def test_configuration_par_environnement(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("CLOUDFLARE_ACCOUNT_ID", raising=False)
    monkeypatch.delenv("CLOUDFLARE_AI_TOKEN", raising=False)
    assert ia.client_ia_depuis_env() is None
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "acc")
    monkeypatch.setenv("CLOUDFLARE_AI_TOKEN", "tok")
    client = ia.client_ia_depuis_env()
    assert isinstance(client, ia.IaAvecSecours)
    assert client.principal.modele == ia.MODELE_PAR_DEFAUT and client.secours.modele == ia.MODELE_SECOURS
    monkeypatch.setenv("CLOUDFLARE_AI_MODEL", ia.MODELE_SECOURS)
    seul = ia.client_ia_depuis_env()
    assert isinstance(seul, CloudflareIa) and seul.modele == ia.MODELE_SECOURS


def test_gemma_repond_au_format_openai_sans_reflechir(monkeypatch: pytest.MonkeyPatch) -> None:
    envoye: dict[str, Any] = {}

    def post(url: str, **kwargs: Any) -> _Reponse:
        envoye.update(kwargs["json"])
        return _Reponse(200, {"success": True, "result": {"choices": [{"message": {"content": "{\"a\": 1}"}}]}})

    monkeypatch.setattr(httpx, "post", post)
    assert CloudflareIa(account_id="a", jeton="j").completer("s", "c", max_tokens=5) == '{"a": 1}'
    assert envoye["chat_template_kwargs"] == {"enable_thinking": False}


def test_le_modele_de_secours_prend_le_relais() -> None:
    secours = FausseIa('{"ok": 1}')
    for principal in (FausseIa(IaIndisponibleError("panne")), FausseIa("pas de json"), FausseIa('{"tronqué": ')):
        assert ia.IaAvecSecours(principal, secours).completer("s", "c", max_tokens=1) == '{"ok": 1}'
    assert len(secours.messages) == 3
    assert ia.IaAvecSecours(FausseIa('{"bon": 1}'), secours).completer("s", "c", max_tokens=1) == '{"bon": 1}'
    # Quota du compte épuisé : inutile d'essayer l'autre modèle.
    with pytest.raises(QuotaIaError):
        ia.IaAvecSecours(FausseIa(QuotaIaError("fini")), secours).completer("s", "c", max_tokens=1)
    assert len(secours.messages) == 3
