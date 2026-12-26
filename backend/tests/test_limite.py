"""Limite de requêtes par compte, et plan de l'API fermé."""
from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.limite import GENERALE, JETONS_INCONNUS, LOURDE, Limite, TropDeRequetesError
from app.dependencies import auth
from app.main import create_app
from tests.conftest import UTILISATEUR_A


@pytest.fixture(autouse=True)
def _temps_arrete(monkeypatch: pytest.MonkeyPatch) -> None:
    """Sinon le crédit revient pendant un essai lent."""
    for limite in (GENERALE, LOURDE, JETONS_INCONNUS):
        monkeypatch.setattr(limite, "_horloge", lambda: 0.0)


def _epuiser(limite: Limite, cle: str) -> int:
    n = 0
    try:
        while True:
            limite.consommer(cle)
            n += 1
    except TropDeRequetesError:
        return n


def test_credit_par_compte_qui_se_remplit() -> None:
    heure = [0.0]
    limite = Limite(reserve=3, par_minute=60, horloge=lambda: heure[0])
    assert _epuiser(limite, "a") == 3
    limite.consommer("b")  # un autre compte n'est pas touché
    with pytest.raises(TropDeRequetesError) as erreur:
        limite.consommer("a")
    assert erreur.value.attente == 1
    heure[0] = 2.0
    assert _epuiser(limite, "a") == 2
    heure[0] = 1000.0
    assert _epuiser(limite, "a") == 3  # jamais plus que la réserve


def test_les_comptes_au_repos_sont_oublies(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.core.limite._COMPTES_GARDES", 10)
    heure = [0.0]
    limite = Limite(reserve=3, par_minute=60, horloge=lambda: heure[0])
    for n in range(10):
        limite.consommer(f"ancien-{n}")
    heure[0] = 60.0
    limite.consommer("nouveau")
    assert list(limite._credits) == ["nouveau"]


def _application(monkeypatch: pytest.MonkeyPatch, utilisateur: str | None) -> FastAPI:
    monkeypatch.setattr(auth, "utilisateur_du_jeton", lambda *_: utilisateur)
    app = create_app()
    app.dependency_overrides[auth.get_settings] = lambda: Settings("https://exemple.supabase.co", "cle")
    return app


def test_reponse_429_lisible_par_le_site(monkeypatch: pytest.MonkeyPatch) -> None:
    client = TestClient(_application(monkeypatch, UTILISATEUR_A))
    _epuiser(GENERALE, UTILISATEUR_A)
    reponse = client.get(
        "/recommandations", headers={"Authorization": "Bearer x", "Origin": "https://grade-track-evolve.vercel.app"}
    )
    assert reponse.status_code == 429 and int(reponse.headers["retry-after"]) >= 1
    assert "Attendez quelques secondes" in reponse.json()["error"]["message"]
    # Sans cet en-tête, le navigateur cacherait le message.
    assert reponse.headers["access-control-allow-origin"] == "https://grade-track-evolve.vercel.app"


def test_jeton_inconnu_limite_avant_supabase(monkeypatch: pytest.MonkeyPatch) -> None:
    def interdit(*_: object) -> None:
        raise AssertionError("Supabase ne doit pas être appelé")

    monkeypatch.setattr(auth.SupabaseRestClient, "get_authenticated_user", interdit)
    client = TestClient(_application(monkeypatch, None))
    _epuiser(JETONS_INCONNUS, "tous")
    assert client.get("/recommandations", headers={"Authorization": "Bearer x"}).status_code == 429


def test_action_lourde(client_eleve_a: TestClient) -> None:
    _epuiser(LOURDE, UTILISATEUR_A)
    assert client_eleve_a.post("/classes/code/apercu", json={"code": "ABCD2345"}).status_code == 429
    assert client_eleve_a.get("/recherche/article", params={"url": "https://exemple.org"}).status_code == 429
    assert client_eleve_a.get("/health").status_code == 200


def _dependances(dependant: object) -> set[object]:
    trouvees: set[object] = set()
    for sous in dependant.dependencies:  # type: ignore[attr-defined]
        trouvees |= {sous.call} | _dependances(sous)
    return trouvees


def test_toutes_les_routes_exigent_un_compte() -> None:
    """Une route oubliée serait ouverte à tous et sans limite."""
    routes = []
    for r in create_app().routes:
        # Selon la version de FastAPI, un routeur inclus est à plat ou gardé tel quel.
        routes += r.original_router.routes if hasattr(r, "original_router") else [r]
    assert len(routes) > 200
    libres = [r.path for r in routes if auth.get_current_user_id not in _dependances(r.dependant)]
    assert libres == ["/health"]


def test_plan_de_l_api_ferme(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DOCS_API", raising=False)
    monkeypatch.setenv("RENDER_GIT_COMMIT", "57d2630abcdef")
    client = TestClient(create_app())
    assert [client.get(c).status_code for c in ("/docs", "/redoc", "/openapi.json")] == [404, 404, 404]
    assert client.get("/health").json() == {"status": "ok", "version": "57d2630"}
    monkeypatch.setenv("DOCS_API", "1")
    assert TestClient(create_app()).get("/docs").status_code == 200
