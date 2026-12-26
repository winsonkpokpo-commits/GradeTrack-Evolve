"""Carnet N1 : carnets privés, sources texte / lien / PDF et recherche."""
from __future__ import annotations

import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from app.dependencies.auth import get_data_client
from app.routers import carnet as routeur_carnet
from app.services.encyclopedies import ArticleIndisponibleError
from app.services.carnet import TAILLE_MAX, decouper_en_passages
from tests.conftest import ELEVE_A_ID, ELEVE_B_ID, ELEVES, FakeSupabaseClient

CARNET_A = "c2800000-0000-4000-8000-00000000000a"
CARNET_B = "c2800000-0000-4000-8000-00000000000b"
SOURCE_A = "c2810000-0000-4000-8000-00000000000a"


def pdf_minimal(texte: str | None) -> bytes:
    """PDF d'une page ; sans texte, il imite un scan (aucun texte extractible)."""
    contenu = (
        f"BT /F1 12 Tf 72 720 Td ({texte}) Tj ET".encode("latin-1") if texte else b""
    )
    objets = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n" % len(contenu) + contenu + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    sortie = bytearray(b"%PDF-1.4\n")
    positions = []
    for numero, objet in enumerate(objets, start=1):
        positions.append(len(sortie))
        sortie += b"%d 0 obj\n" % numero + objet + b"\nendobj\n"
    debut_xref = len(sortie)
    sortie += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objets) + 1)
    for position in positions:
        sortie += b"%010d 00000 n \n" % position
    sortie += (
        b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n"
        % (len(objets) + 1, debut_xref)
    )
    return bytes(sortie)


class FakeCarnetClient(FakeSupabaseClient):
    """Double de la base avec les deux fonctions SQL de 0028."""

    def __init__(self, tables: dict[str, list[dict[str, Any]]]) -> None:
        super().__init__(tables)
        self.appels_rpc: list[tuple[str, dict[str, Any]]] = []
        self.erreur_ajout: UpstreamError | None = None

    def rpc(self, function_name: str, payload: dict[str, Any]) -> Any:
        self.appels_rpc.append((function_name, payload))
        if function_name == "ajouter_source_carnet":
            if self.erreur_ajout is not None:
                raise self.erreur_ajout
            carnet = self.select_one("carnet", filters={"id": payload["p_carnet_id"]})
            assert carnet is not None
            source_id = str(uuid.uuid4())
            self.insert_one(
                "carnet_source",
                {
                    "id": source_id,
                    "carnet_id": payload["p_carnet_id"],
                    "eleve_id": carnet["eleve_id"],
                    "type": payload["p_type"],
                    "titre": payload["p_titre"],
                    "url": payload["p_url"],
                    "nb_caracteres": sum(len(p) for p in payload["p_passages"]),
                },
            )
            for ordre, texte in enumerate(payload["p_passages"], start=1):
                self.insert_one(
                    "carnet_passage",
                    {"source_id": source_id, "eleve_id": carnet["eleve_id"],
                     "ordre": ordre, "texte": texte},
                )
            return source_id
        if function_name == "completer_lien_carnet":
            for ordre, texte in enumerate(payload["p_passages"], start=10):
                self.insert_one("carnet_passage", {"source_id": payload["p_source_id"], "eleve_id": ELEVE_A_ID,
                                                   "ordre": ordre, "texte": texte})
            return None
        if function_name == "rechercher_carnet":
            terme = payload["p_requete"].casefold()
            resultats = []
            for passage in self._tables.get("carnet_passage", []):
                source = self.select_one("carnet_source", filters={"id": passage["source_id"]})
                if source and source["carnet_id"] == payload["p_carnet_id"] and terme in passage["texte"].casefold():
                    resultats.append({
                        "source_id": source["id"], "source_titre": source["titre"],
                        "source_type": source["type"], "passage_id": passage["id"],
                        "ordre": passage["ordre"], "extrait": f"⟦{passage['texte']}⟧", "rang": 0.5,
                    })
            return resultats
        raise AssertionError(f"RPC inattendue : {function_name}")


@pytest.fixture()
def base() -> FakeCarnetClient:
    return FakeCarnetClient(
        {
            "eleve": [dict(ligne) for ligne in ELEVES],
            "carnet": [
                {"id": CARNET_A, "eleve_id": ELEVE_A_ID, "titre": "PCT", "matiere_id": None,
                 "description": None, "updated_at": "2026-12-01T00:00:00Z"},
                {"id": CARNET_B, "eleve_id": ELEVE_B_ID, "titre": "Carnet de B", "matiere_id": None,
                 "description": None, "updated_at": "2026-12-01T00:00:00Z"},
            ],
            "carnet_source": [
                {"id": SOURCE_A, "carnet_id": CARNET_A, "eleve_id": ELEVE_A_ID, "type": "texte",
                 "titre": "Cours", "url": None, "nb_caracteres": 40,
                 "created_at": "2026-12-01T00:00:00Z"},
            ],
            "carnet_passage": [
                {"id": str(uuid.uuid4()), "source_id": SOURCE_A, "eleve_id": ELEVE_A_ID,
                 "ordre": 2, "texte": "Deuxième passage."},
                {"id": str(uuid.uuid4()), "source_id": SOURCE_A, "eleve_id": ELEVE_A_ID,
                 "ordre": 1, "texte": "La loi d'Ohm : U = R × I."},
            ],
        }
    )


def _brancher(client: TestClient, base: FakeCarnetClient) -> TestClient:
    client.app.dependency_overrides[get_data_client] = lambda: base
    return client


# --------------------------------------------------------------- Découpage


def test_decoupage_regroupe_les_paragraphes_courts_et_coupe_les_longs() -> None:
    assert decouper_en_passages("  \n\n ") == []
    courts = decouper_en_passages("Premier.\n\nDeuxième.\n\nTroisième.")
    assert courts == ["Premier.\n\nDeuxième.\n\nTroisième."]

    long = " ".join(f"Phrase numéro {i} sur la loi d'Ohm." for i in range(600))
    passages = decouper_en_passages(f"Introduction.\n\n{long}\n\nConclusion.")
    assert passages[0] == "Introduction."
    assert passages[-1] == "Conclusion."
    assert all(len(p) <= TAILLE_MAX for p in passages)
    assert "Phrase numéro 0 " in passages[1]
    assert "".join(passages).count("Phrase numéro") == 600


# ----------------------------------------------------------------- Carnets


def test_lister_mes_carnets_uniquement(client_eleve_a: TestClient, base: FakeCarnetClient) -> None:
    reponse = _brancher(client_eleve_a, base).get("/carnets")

    assert reponse.status_code == 200
    assert [(c["id"], c["nb_sources"]) for c in reponse.json()] == [(CARNET_A, 1)]


def test_creer_un_carnet_pour_soi(client_eleve_a: TestClient, base: FakeCarnetClient) -> None:
    client = _brancher(client_eleve_a, base)

    reponse = client.post("/carnets", json={"titre": "  SVT — la cellule  "})

    assert reponse.status_code == 201
    assert reponse.json()["titre"] == "SVT — la cellule"
    assert base.select_one("carnet", filters={"id": reponse.json()["id"]})["eleve_id"] == ELEVE_A_ID
    # L'identifiant de l'élève ne peut pas être imposé par le client.
    assert client.post("/carnets", json={"titre": "X", "eleve_id": ELEVE_B_ID}).status_code == 422
    assert client.post("/carnets", json={"titre": "   "}).status_code == 422


def test_limite_de_carnets_traduite(client_eleve_a: TestClient, base: FakeCarnetClient,
                                    monkeypatch: pytest.MonkeyPatch) -> None:
    def refuser(*_: Any, **__: Any) -> None:
        raise UpstreamError("413", details={"upstream_code": "PT413",
                                            "upstream_details": "carnet_limit_reached"})
    monkeypatch.setattr(base, "insert_one", refuser)

    reponse = _brancher(client_eleve_a, base).post("/carnets", json={"titre": "Carnet 31"})

    assert reponse.status_code == 413
    assert "30 carnets" in reponse.json()["detail"]


def test_modifier_et_supprimer_un_carnet(client_eleve_a: TestClient, base: FakeCarnetClient) -> None:
    client = _brancher(client_eleve_a, base)

    assert client.patch(f"/carnets/{CARNET_A}", json={"titre": "PCT 3e"}).json()["titre"] == "PCT 3e"
    assert client.patch(f"/carnets/{CARNET_A}", json={}).status_code == 422
    assert client.delete(f"/carnets/{CARNET_A}").status_code == 204
    assert base.select_one("carnet", filters={"id": CARNET_A}) is None


def test_le_carnet_d_un_autre_eleve_est_introuvable(client_eleve_a: TestClient,
                                                    base: FakeCarnetClient) -> None:
    client = _brancher(client_eleve_a, base)

    assert client.get(f"/carnets/{CARNET_B}").status_code == 404
    assert client.patch(f"/carnets/{CARNET_B}", json={"titre": "pirate"}).status_code == 404
    assert client.delete(f"/carnets/{CARNET_B}").status_code == 404
    assert client.post(f"/carnets/{CARNET_B}/sources/texte",
                       json={"titre": "Intrus", "contenu": "texte"}).status_code == 404
    assert client.get(f"/carnets/{CARNET_B}/recherche", params={"q": "ohm"}).status_code == 404
    assert client.get(f"/carnets/{CARNET_B}/sources/{SOURCE_A}").status_code == 404
    assert base.appels_rpc == []
    assert base.select_one("carnet", filters={"id": CARNET_B})["titre"] == "Carnet de B"


# ----------------------------------------------------------------- Sources


def test_ajouter_un_texte_le_decoupe_en_passages(client_eleve_a: TestClient,
                                                 base: FakeCarnetClient) -> None:
    client = _brancher(client_eleve_a, base)

    reponse = client.post(
        f"/carnets/{CARNET_A}/sources/texte",
        json={"titre": "Cours du 12", "contenu": "Les résistances en série s'additionnent.\n\nFin."},
    )

    assert reponse.status_code == 201
    assert reponse.json()["type"] == "texte"
    nom, payload = base.appels_rpc[-1]
    assert nom == "ajouter_source_carnet"
    assert payload["p_passages"] == ["Les résistances en série s'additionnent.\n\nFin."]
    assert payload["p_url"] is None


def test_ajouter_un_lien_avec_ou_sans_note(client_eleve_a: TestClient, base: FakeCarnetClient) -> None:
    client = _brancher(client_eleve_a, base)

    sans_note = client.post(f"/carnets/{CARNET_A}/sources/lien",
                            json={"titre": "PhET", "url": "https://phet.colorado.edu/fr/"})
    assert sans_note.status_code == 201
    assert sans_note.json()["url"] == "https://phet.colorado.edu/fr/"
    assert base.appels_rpc[-1][1]["p_passages"] == []

    avec_note = client.post(f"/carnets/{CARNET_A}/sources/lien",
                            json={"titre": "Vidéo", "url": "https://www.lumni.fr/", "note": "Revoir à 3 min."})
    assert avec_note.status_code == 201
    assert base.appels_rpc[-1][1]["p_passages"] == ["Revoir à 3 min."]

    assert client.post(f"/carnets/{CARNET_A}/sources/lien",
                       json={"titre": "X", "url": "javascript:alert(1)"}).status_code == 422


ARTICLE = "https://fr.vikidia.org/wiki/Cellule"


def test_eureka_recoit_le_texte_d_un_article(
    client_eleve_a: TestClient, base: FakeCarnetClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    client = _brancher(client_eleve_a, base)
    monkeypatch.setattr(routeur_carnet, "texte_article", lambda url: "Une cellule a un noyau." if url == ARTICLE else None)
    chemin = f"/carnets/{CARNET_A}/sources"
    ajout = client.post(f"{chemin}/lien", json={"titre": "Cellule", "url": ARTICLE, "note": "Ma note."})
    assert ajout.status_code == 201
    assert base.appels_rpc[-1][1]["p_passages"] == ["Ma note.", "Une cellule a un noyau."]

    # Un lien ajouté avant : son texte se complète ; un autre site est refusé clairement.
    source_id = ajout.json()["id"]
    assert client.post(f"{chemin}/{source_id}/texte").status_code == 200
    assert base.appels_rpc[-1] == (
        "completer_lien_carnet", {"p_source_id": source_id, "p_passages": ["Une cellule a un noyau."]}
    )
    autre = client.post(f"{chemin}/lien", json={"titre": "PhET", "url": "https://phet.colorado.edu/fr/"}).json()["id"]
    refus = client.post(f"{chemin}/{autre}/texte")
    assert refus.status_code == 422 and "ne peut pas lire ce site" in refus.json()["detail"]
    assert client.post(f"{chemin}/{SOURCE_A}/texte").status_code == 404
    assert client.post(f"/carnets/{CARNET_B}/sources/{source_id}/texte").status_code == 404


def test_un_site_en_panne_garde_le_lien(
    client_eleve_a: TestClient, base: FakeCarnetClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def panne(_: str) -> str:
        raise ArticleIndisponibleError("panne")

    monkeypatch.setattr(routeur_carnet, "texte_article", panne)
    client = _brancher(client_eleve_a, base)
    ajout = client.post(f"/carnets/{CARNET_A}/sources/lien", json={"titre": "Cellule", "url": ARTICLE})
    assert ajout.status_code == 201 and base.appels_rpc[-1][1]["p_passages"] == []
    assert client.post(f"/carnets/{CARNET_A}/sources/{ajout.json()['id']}/texte").status_code == 502


def test_limite_de_sources_traduite(client_eleve_a: TestClient, base: FakeCarnetClient) -> None:
    base.erreur_ajout = UpstreamError(
        "413", details={"upstream_code": "PT413", "upstream_details": "source_limit_reached"}
    )

    reponse = _brancher(client_eleve_a, base).post(
        f"/carnets/{CARNET_A}/sources/texte", json={"titre": "51e", "contenu": "texte"}
    )

    assert reponse.status_code == 413
    assert "50 sources" in reponse.json()["detail"]


def test_ajouter_un_pdf_extrait_son_texte(client_eleve_a: TestClient, base: FakeCarnetClient) -> None:
    client = _brancher(client_eleve_a, base)

    reponse = client.post(
        f"/carnets/{CARNET_A}/sources/pdf",
        files={"fichier": ("chapitre-2.pdf", pdf_minimal("La loi d Ohm relie U et I."), "application/pdf")},
    )

    assert reponse.status_code == 201, reponse.text
    assert reponse.json()["type"] == "pdf"
    assert reponse.json()["titre"] == "chapitre-2"
    assert "loi d Ohm" in " ".join(base.appels_rpc[-1][1]["p_passages"])


def test_pdf_refuse_s_il_est_illisible_scanne_ou_trop_gros(client_eleve_a: TestClient,
                                                         base: FakeCarnetClient) -> None:
    client = _brancher(client_eleve_a, base)
    url = f"/carnets/{CARNET_A}/sources/pdf"

    pas_un_pdf = client.post(url, files={"fichier": ("notes.pdf", b"hello", "application/pdf")})
    assert pas_un_pdf.status_code == 422

    scan = client.post(url, files={"fichier": ("scan.pdf", pdf_minimal(None), "application/pdf")})
    assert scan.status_code == 422
    assert "photo ou d'un scan" in scan.json()["detail"]

    gros = b"%PDF-1.4\n" + b"0" * (10 * 1024 * 1024)
    assert client.post(url, files={"fichier": ("gros.pdf", gros, "application/pdf")}).status_code == 413
    assert base.appels_rpc == []


def test_lire_une_source_dans_l_ordre(client_eleve_a: TestClient, base: FakeCarnetClient) -> None:
    reponse = _brancher(client_eleve_a, base).get(f"/carnets/{CARNET_A}/sources/{SOURCE_A}")

    assert reponse.status_code == 200
    assert [p["ordre"] for p in reponse.json()["passages"]] == [1, 2]


def test_renommer_et_supprimer_une_source(client_eleve_a: TestClient, base: FakeCarnetClient) -> None:
    client = _brancher(client_eleve_a, base)

    assert client.patch(f"/carnets/{CARNET_A}/sources/{SOURCE_A}",
                        json={"titre": "Cours Ohm"}).json()["titre"] == "Cours Ohm"
    assert client.delete(f"/carnets/{CARNET_A}/sources/{SOURCE_A}").status_code == 204
    assert client.get(f"/carnets/{CARNET_A}/sources/{SOURCE_A}").status_code == 404


# --------------------------------------------------------------- Recherche


def test_rechercher_renvoie_les_passages_surlignes(client_eleve_a: TestClient,
                                                   base: FakeCarnetClient) -> None:
    client = _brancher(client_eleve_a, base)

    reponse = client.get(f"/carnets/{CARNET_A}/recherche", params={"q": "ohm"})

    assert reponse.status_code == 200
    [resultat] = reponse.json()
    assert resultat["ordre"] == 1
    assert resultat["extrait"].startswith("⟦")
    assert client.get(f"/carnets/{CARNET_A}/recherche", params={"q": ""}).status_code == 422
    assert client.get(f"/carnets/{CARNET_A}/recherche", params={"q": "x" * 201}).status_code == 422


# ------------------------------------------------------------------ Accès


def test_carnets_reserves_aux_eleves(client_admin: TestClient, base: FakeCarnetClient) -> None:
    assert _brancher(client_admin, base).get("/carnets").status_code == 403


def test_carnets_sans_jeton_interdits(app_anonyme: TestClient) -> None:
    assert app_anonyme.get("/carnets").status_code == 401
    assert app_anonyme.post("/carnets", json={"titre": "X"}).status_code == 401
