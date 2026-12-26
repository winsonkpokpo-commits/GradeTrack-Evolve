"""Recherche sans IA, lecture d'un article et recherche aidée par Eureka."""
from __future__ import annotations

import json
from typing import Any
from urllib.parse import urlsplit

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from app.dependencies.auth import get_data_client
from app.routers.generation import get_client_ia
from app.services import encyclopedies
from app.services.recherche import analyser, chercher_sites, chercher_themes, themes
from tests.conftest import ELEVES, FakeSupabaseClient


# ------------------------------------------------------------------ Sans IA

def test_themes_bien_formes() -> None:
    urls = [l["url"] for t in themes() for l in t["liens"]]
    assert len(themes()) >= 70 and all(t["liens"] and t["mots"] and t["niveaux"] for t in themes())
    assert {urlsplit(u).hostname for u in urls} <= set(encyclopedies.SITES) | {"phet.colorado.edu"}
    assert all(u.startswith("https://") for u in urls)


@pytest.mark.parametrize("requete", ["talès 4e", "4eme thales", "exercices sur Thalès en 4ème", "thalès"])
def test_thales_se_trouve_meme_mal_ecrit(requete: str) -> None:
    liens = chercher_themes(analyser(requete, []), "4e")
    assert liens and "Thalès" in liens[0]["theme"]


def test_analyse_classe_matiere_et_correction() -> None:
    demande = analyser("les vecteur maths 2nde", [])
    assert (demande.matiere, demande.niveau, demande.mots) == ("MAT", "2nde", ("vecteur",))
    assert demande.correction is None
    assert analyser("talès", []).correction == "thales"
    # Un mot des cours de l'élève n'est pas une faute.
    assert analyser("talas", ["Le Talas"]).correction is None
    assert analyser("4 opérations", []).niveau is None


def test_ordre_des_mots_indifferent_et_mots_sans_rapport() -> None:
    a = [l["url"] for l in chercher_themes(analyser("théorème de Thalès", []), None)]
    b = [l["url"] for l in chercher_themes(analyser("thalès théorème", []), None)]
    assert a == b
    assert chercher_themes(analyser("zzzzqqq", []), "4e") == []


def test_matiere_et_classe_seules_donnent_les_themes() -> None:
    liens = chercher_themes(analyser("maths 4e", []), None)
    assert liens and all("MAT" in l["matieres"] and "4e" in l["niveaux"] for l in liens)
    assert chercher_themes(analyser("les cours", []), "4e") == []


def test_sites_du_catalogue() -> None:
    sites = [
        {"titre": "GeoGebra", "url": "https://a.b", "tags": ["géométrie"], "matieres": ["MAT"], "niveaux": []},
        {"titre": "Dictées", "url": "https://c.d", "tags": ["orthographe"], "matieres": ["FRA"], "niveaux": []},
    ]
    assert [s["titre"] for s in chercher_sites(analyser("geometrie", ["géométrie"]), sites)] == ["GeoGebra"]


# --------------------------------------------------------------------- API

class FauxClient(FakeSupabaseClient):
    def __init__(self) -> None:
        eleves = [dict(e) | {"niveau": "4ème"} for e in ELEVES]
        super().__init__({"eleve": eleves, "ressource": [], "carnet_source": []})
        self.requetes: list[str] = []
        self.trouve: str | None = None
        self.utilisees = 0

    def rpc(self, function_name: str, payload: dict[str, Any]) -> Any:
        if function_name == "rechercher_mes_cours":
            self.requetes.append(payload["p_requete"])
            if payload["p_requete"] != self.trouve:
                return []
            return [{"origine": "classe", "carnet_id": None, "carnet_titre": None, "source_id": None,
                     "passage_id": None, "matiere": "Maths", "titre": "Leçon", "extrait": "⟦Thalès⟧", "rang": 0.5}]
        if function_name == "reserver_generation_ia":
            if self.utilisees >= payload["p_limite"]:
                raise UpstreamError("429", details={"upstream_code": "PT429"})
            self.utilisees += 1
            return payload["p_limite"] - self.utilisees
        if function_name == "annuler_generation_ia":
            self.utilisees -= 1
            return None
        raise AssertionError(function_name)


class IaScriptee:
    def __init__(self, *reponses: Any) -> None:
        self.reponses = list(reponses)
        self.recus: list[str] = []

    def completer(self, systeme: str, utilisateur: str, *, max_tokens: int) -> str:
        self.recus.append(utilisateur)
        return json.dumps(self.reponses.pop(0))

    def lire_image(self, *_: Any, **__: Any) -> str:
        raise AssertionError


@pytest.fixture()
def base() -> FauxClient:
    return FauxClient()


def _brancher(client: TestClient, base: FauxClient, ia: IaScriptee | None = None) -> TestClient:
    client.app.dependency_overrides[get_data_client] = lambda: base
    client.app.dependency_overrides[get_client_ia] = lambda: ia
    return client


def test_recherche_corrige_puis_trouve_le_cours(client_eleve_a: TestClient, base: FauxClient) -> None:
    base.trouve = "thales"
    corps = _brancher(client_eleve_a, base).get("/recherche", params={"q": "talès 4e"}).json()
    assert base.requetes == ["tales", "thales"]
    assert corps["correction"] == "thales"
    assert corps["cours"][0]["titre"] == "Leçon" and corps["ressources"]


def test_recherche_elargit_a_un_des_mots(client_eleve_a: TestClient, base: FauxClient) -> None:
    _brancher(client_eleve_a, base).get("/recherche", params={"q": "triangle rectangle"})
    assert base.requetes == ["triangle rectangle", "triangle or rectangle"]


def test_classe_seule_ne_cherche_pas_dans_les_cours(client_eleve_a: TestClient, base: FauxClient) -> None:
    corps = _brancher(client_eleve_a, base).get("/recherche", params={"q": "maths 4e"}).json()
    assert base.requetes == [] and corps["cours"] == [] and corps["ressources"]


def test_themes_de_ma_classe(client_eleve_a: TestClient, base: FauxClient) -> None:
    corps = _brancher(client_eleve_a, base).get("/recherche/themes").json()
    assert corps and all("4e" in t["niveaux"] for t in corps)


def test_recherche_demande_une_connexion(client_anonyme: TestClient) -> None:
    for chemin in ("/recherche?q=thales", "/recherche/themes", "/recherche/article?url=https://fr.vikidia.org/wiki/A"):
        assert client_anonyme.get(chemin).status_code == 401
    assert client_anonyme.post("/recherche/eureka", json={"demande": "les intégrales"}).status_code == 401


# ------------------------------------------------------------------ Eureka

PAGES = [
    {"titre": "Intégrale", "url": "https://fr.wikipedia.org/wiki/Int%C3%A9grale", "site": "Wikipédia", "extrait": "aire"},
    {"titre": "Windows 7", "url": "https://fr.vikidia.org/wiki/Windows_7", "site": "Vikidia", "extrait": "intégrale"},
]


def _pages(monkeypatch: pytest.MonkeyPatch, pages: list[dict[str, Any]]) -> list[Any]:
    recus: list[Any] = []

    def chercher(requetes: list[str], niveau: str | None) -> list[dict[str, Any]]:
        recus.append((requetes, niveau))
        return pages

    monkeypatch.setattr("app.services.recherche_ia.chercher", chercher)
    monkeypatch.setattr("app.services.recherche_ia.avec_introductions", lambda pages: pages)
    return recus


def test_eureka_ne_rend_que_des_pages_reelles(
    client_eleve_a: TestClient, base: FauxClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    recus = _pages(monkeypatch, PAGES)
    ia = IaScriptee(
        {"scolaire": True, "recherches": ["calcul intégral", "primitive"]},
        {"pages": [{"numero": "1", "raison": "Pour comprendre l'aire."}, {"numero": 1, "raison": "double"},
                   {"numero": 9, "raison": "inventée"}, {"numero": True, "raison": "x"}, {"numero": 2}]},
    )
    reponse = _brancher(client_eleve_a, base, ia).post("/recherche/eureka", json={"demande": "les intégrales"})
    assert reponse.status_code == 200
    corps = reponse.json()
    assert [p["url"] for p in corps["pages"]] == [PAGES[0]["url"]] and corps["restantes"] == 19
    assert recus == [(["calcul intégral", "primitive"], "4e")]
    # Seuls la classe, la demande et les pages partent.
    assert ia.recus[0] == "Classe : 4e\nDemande : les intégrales"


def test_eureka_refuse_le_hors_sujet_et_rend_la_demande(
    client_eleve_a: TestClient, base: FauxClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    recus = _pages(monkeypatch, PAGES)
    client = _brancher(client_eleve_a, base, IaScriptee({"scolaire": False, "recherches": ["x"]}))
    assert client.post("/recherche/eureka", json={"demande": "paris sportifs"}).status_code == 422
    assert recus == [] and base.utilisees == 0


@pytest.mark.parametrize("pages, tri", [([], None), (PAGES, {"pages": []})])
def test_eureka_sans_resultat_ne_coute_rien(
    client_eleve_a: TestClient, base: FauxClient, monkeypatch: pytest.MonkeyPatch, pages: Any, tri: Any
) -> None:
    _pages(monkeypatch, pages)
    ia = IaScriptee({"scolaire": True, "recherches": ["abc"]}, tri)
    corps = _brancher(client_eleve_a, base, ia).post("/recherche/eureka", json={"demande": "abc def"}).json()
    assert corps == {"pages": [], "restantes": 20} and base.utilisees == 0


def test_eureka_reponse_illisible_ou_absente(
    client_eleve_a: TestClient, base: FauxClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    _pages(monkeypatch, PAGES)
    client = _brancher(client_eleve_a, base, IaScriptee({"scolaire": True, "recherches": []}))
    assert client.post("/recherche/eureka", json={"demande": "abc"}).status_code == 503
    assert base.utilisees == 0
    assert _brancher(client_eleve_a, base).post("/recherche/eureka", json={"demande": "abc"}).status_code == 503
    assert client.post("/recherche/eureka", json={"demande": "ab"}).status_code == 422


# ------------------------------------------------------------ Encyclopédies

def _reseau(monkeypatch: pytest.MonkeyPatch, repondre: Any) -> list[tuple[str, dict[str, Any], dict[str, str]]]:
    appels: list[Any] = []

    def get(url: str, *, params: Any, headers: Any, **_: Any) -> httpx.Response:
        appels.append((url, params, headers))
        return repondre(url, params)

    monkeypatch.setattr(encyclopedies.httpx, "get", get)
    return appels


def _json(url: str, corps: Any, statut: int = 200) -> httpx.Response:
    return httpx.Response(statut, json=corps, request=httpx.Request("GET", url))


def test_chercher_ecarte_ebauches_et_homonymies_et_survit_a_une_panne(monkeypatch: pytest.MonkeyPatch) -> None:
    def repondre(url: str, _: Any) -> httpx.Response:
        if "wikiversity" in url:
            return _json(url, {}, 429)
        if "wikipedia" in url:
            raise httpx.ConnectTimeout("lent")
        return _json(url, {"query": {"search": [
            {"title": "Théorème de Thalès", "size": 5000, "snippet": 'Le <span class="searchmatch">th&eacute;orème</span>'},
            {"title": "Ébauche", "size": 300, "snippet": ""},
            {"title": "Thalès (homonymie)", "size": 5000, "snippet": ""},
        ]}})

    appels = _reseau(monkeypatch, repondre)
    pages = encyclopedies.chercher(["thalès"], "4e")
    assert pages == [{"titre": "Théorème de Thalès", "site": "Vikidia", "extrait": "Le théorème",
                      "url": "https://fr.vikidia.org/wiki/Th%C3%A9or%C3%A8me_de_Thal%C3%A8s"}]
    assert len(appels) == 3 and all(a[2] == {"User-Agent": "recherche-scolaire/1.0"} for a in appels)
    # Au lycée, Vikidia laisse la place à Wikilivres.
    appels.clear()
    encyclopedies.chercher(["thalès"], "Tle")
    assert not any("vikidia" in a[0] for a in appels) and any("wikibooks" in a[0] for a in appels)


PAGE = """<div><div class="homonymie"><p>Voir aussi un autre</p></div>
<figure><a><img src="//upload.wikimedia.org/a.png" width="300" alt="x"></a><figcaption>Le <b>cycle</b></figcaption></figure>
<p>L'aire vaut 4 cm<sup>2</sup><sup class="reference"><a>[1]</a></sup> &amp; H<sub>2</sub>O<br>fin.<script>alert(1)</script></p>
<table><tr><td><p>tableau</p></td></tr></table>
<h2><span>Formule</span></h2><p>On a <span><span class="mwe-math-mathml-inline"><math><mi>a</mi></math></span><img
 class="mwe-math-fallback-image-inline" alt="{\\displaystyle a^{2}+b^{2}}" src="https://wikimedia.org/x"></span>.</p>
<ul><li>Un</li><li>Deux</li></ul><img src="https://pirate.example/x.png" width="300"><h3>Vide</h3>
<h2>Voir aussi</h2><ul><li>Lien</li></ul></div>"""


def test_lire_article_ne_garde_que_du_texte(client_eleve_a: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    appels = _reseau(monkeypatch, lambda url, _: _json(url, {"parse": {"title": "Aire", "text": PAGE}}))
    reponse = client_eleve_a.get("/recherche/article", params={"url": "https://fr.vikidia.org/wiki/Aire_%28maths%29"})
    assert reponse.status_code == 200
    assert appels[0][0] == "https://fr.vikidia.org/w/api.php" and appels[0][1]["page"] == "Aire (maths)"
    assert [(b["type"], b["texte"]) for b in reponse.json()["blocs"]] == [
        ("image", "Le cycle"),
        ("paragraphe", "L'aire vaut 4 cm² & H₂O fin."),
        ("titre", "Formule"),
        ("paragraphe", "On a $a^{2}+b^{2}$."),
        ("puce", "Un"),
        ("puce", "Deux"),
    ]


@pytest.mark.parametrize("url", [
    "http://fr.vikidia.org/wiki/A", "https://fr.vikidia.org.pirate.example/wiki/A", "https://127.0.0.1/wiki/A",
    "https://fr.vikidia.org@pirate.example/wiki/A", "https://fr.vikidia.org/w/api.php", "https://[mauvais/wiki/A", "x",
])
def test_lire_article_refuse_les_autres_adresses(
    client_eleve_a: TestClient, monkeypatch: pytest.MonkeyPatch, url: str
) -> None:
    appels = _reseau(monkeypatch, lambda *_: pytest.fail("aucun appel attendu"))
    assert client_eleve_a.get("/recherche/article", params={"url": url}).status_code == 422
    assert appels == []


def test_article_absent_ou_site_en_panne(client_eleve_a: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    for corps in ({"error": {"code": "missingtitle"}}, {"parse": {"title": "A", "text": "<table></table>"}}):
        _reseau(monkeypatch, lambda url, _, c=corps: _json(url, c))
        assert client_eleve_a.get(
            "/recherche/article", params={"url": "https://fr.vikidia.org/wiki/A"}
        ).status_code == 502


def test_eureka_trie_sur_le_vrai_debut_des_articles(monkeypatch: pytest.MonkeyPatch) -> None:
    demandes: list[tuple[str, str]] = []

    def appeler(hote: str, params: dict[str, Any]) -> dict[str, Any]:
        demandes.append((hote, params["titles"]))
        if hote == "fr.wikiversity.org":
            raise httpx.ConnectError("panne")
        return {"query": {"pages": [{"title": "Intégrale", "extract": "Une intégrale\nmesure une aire."}]}}

    monkeypatch.setattr(encyclopedies, "_appeler", appeler)
    autre = {"titre": "Aire", "url": "https://fr.wikiversity.org/wiki/Aire", "site": "Wikiversité", "extrait": "bout"}
    lues = encyclopedies.avec_introductions([PAGES[0], autre])
    assert [p["extrait"] for p in lues] == ["Une intégrale mesure une aire.", "bout"]
    assert sorted(demandes) == [("fr.wikipedia.org", "Intégrale"), ("fr.wikiversity.org", "Aire")]
    assert encyclopedies.avec_introductions([]) == []
