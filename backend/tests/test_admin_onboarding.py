"""Tests des routes d'onboarding admin établissement."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.dependencies.auth import get_data_client
from tests.conftest import FakeSupabaseClient


class FakeAdminOnboardingClient(FakeSupabaseClient):
    def __init__(self) -> None:
        super().__init__({})
        self.rpc_calls: list[tuple[str, dict[str, object]]] = []

    def rpc(self, function_name: str, payload: dict[str, object]) -> object:
        self.rpc_calls.append((function_name, payload))
        if function_name == "finaliser_creation_etablissement":
            return [{
                "etablissement_id": "33333333-3333-3333-3333-333333333333",
                "classe_id": "44444444-4444-4444-4444-444444444444",
            }]
        if function_name == "lister_etablissements_pour_demande":
            return [{
                "id": "33333333-3333-3333-3333-333333333333",
                "nom": "Collège A",
                "ville": "Paris",
            }]
        if function_name == "demander_acces_admin_etablissement":
            return "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
        if function_name == "lister_mes_demandes_admin_etablissement":
            return [{
                "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
                "etablissement_id": "33333333-3333-3333-3333-333333333333",
                "etablissement_nom": "Collège A",
                "ville": "Paris",
                "statut": "en_attente",
                "created_at": "2026-12-05T00:00:00Z",
            }]
        if function_name == "lister_demandes_admin_a_traiter":
            return [{
                "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
                "etablissement_id": "33333333-3333-3333-3333-333333333333",
                "etablissement_nom": "Collège A",
                "utilisateur_id": "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
                "email": "admin@example.test",
                "nom": "Admin",
                "prenom": "Test",
                "created_at": "2026-12-05T00:00:00Z",
            }]
        return None


def _client_avec_rpc(client: TestClient) -> FakeAdminOnboardingClient:
    database = FakeAdminOnboardingClient()
    client.app.dependency_overrides[get_data_client] = lambda: database
    return database


def test_creation_etablissement_appelle_rpc_authentifie(
    client_eleve_a: TestClient,
) -> None:
    database = _client_avec_rpc(client_eleve_a)
    response = client_eleve_a.post(
        "/admin-onboarding/establishments",
        json={
            "nom": "  Collège A ",
            "ville": " Paris ",
            "type_etablissement": "college",
            "nom_classe": " 3ème A ",
            "niveau_classe": " 3ème ",
        },
    )

    assert response.status_code == 201
    assert response.json() == {
        "etablissement_id": "33333333-3333-3333-3333-333333333333",
        "classe_id": "44444444-4444-4444-4444-444444444444",
        "referentiel_prerempli": 0,
    }
    assert database.rpc_calls == [(
        "finaliser_creation_etablissement",
        {
            "p_nom": "Collège A",
            "p_ville": "Paris",
            "p_type_etablissement": "college",
            "p_nom_classe": "3ème A",
            "p_niveau_classe": "3ème",
            "p_annee_scolaire": "",
            "p_calendrier": "trimestre",
            "p_departement": "",
            "p_commune": "",
            "p_serie_classe": "",
        },
    )]


def test_recherche_etablissements_valide_la_requete(
    client_eleve_a: TestClient,
) -> None:
    database = _client_avec_rpc(client_eleve_a)

    response = client_eleve_a.get("/admin-onboarding/establishments?q=Collège")

    assert response.status_code == 200
    assert response.json()[0]["nom"] == "Collège A"
    assert database.rpc_calls == [(
        "lister_etablissements_pour_demande",
        {"p_recherche": "Collège"},
    )]
    assert client_eleve_a.get("/admin-onboarding/establishments?q=x").status_code == 422


def test_demande_admin_etablissement_appelle_rpc(
    client_eleve_a: TestClient,
) -> None:
    database = _client_avec_rpc(client_eleve_a)

    response = client_eleve_a.post(
        "/admin-onboarding/requests/33333333-3333-3333-3333-333333333333"
    )

    assert response.status_code == 201
    assert response.json()["id"] == "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    assert database.rpc_calls == [(
        "demander_acces_admin_etablissement",
        {"p_etablissement_id": "33333333-3333-3333-3333-333333333333"},
    )]


def test_listes_demandes_admin_mappent_les_reponses_rpc(
    client_eleve_a: TestClient,
) -> None:
    database = _client_avec_rpc(client_eleve_a)

    mes_demandes = client_eleve_a.get("/admin-onboarding/requests/mine")
    demandes_a_traiter = client_eleve_a.get("/admin-onboarding/requests/pending")

    assert mes_demandes.status_code == 200
    assert mes_demandes.json()[0]["statut"] == "en_attente"
    assert demandes_a_traiter.status_code == 200
    assert demandes_a_traiter.json()[0]["email"] == "admin@example.test"
    assert database.rpc_calls == [
        ("lister_mes_demandes_admin_etablissement", {}),
        ("lister_demandes_admin_a_traiter", {}),
    ]


def test_decision_admin_est_confirmee_par_rpc(
    client_eleve_a: TestClient,
) -> None:
    database = _client_avec_rpc(client_eleve_a)

    response = client_eleve_a.post(
        "/admin-onboarding/requests/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/decision",
        json={"approuver": True, "fonction": "censeur"},
    )

    assert response.status_code == 204
    assert database.rpc_calls == [(
        "traiter_demande_direction",
        {
            "p_demande_id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            "p_approuver": True,
            "p_fonction": "censeur",
        },
    )]


def test_decision_admin_exige_une_fonction_pour_accepter(client_eleve_a: TestClient) -> None:
    database = _client_avec_rpc(client_eleve_a)
    url = "/admin-onboarding/requests/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/decision"
    assert client_eleve_a.post(url, json={"approuver": True}).status_code == 422
    assert client_eleve_a.post(url, json={"approuver": True, "fonction": "roi"}).status_code == 422
    assert client_eleve_a.post(url, json={"approuver": False}).status_code == 204
    assert database.rpc_calls[-1][1]["p_fonction"] is None


def test_routes_onboarding_sans_jeton_refusees(app_anonyme: TestClient) -> None:
    response = app_anonyme.get("/admin-onboarding/requests/mine")

    assert response.status_code == 401


def test_creation_etablissement_en_semestres_avec_serie(client_eleve_a: TestClient) -> None:
    database = _client_avec_rpc(client_eleve_a)
    database._tables["matiere"] = [
        {"id": "77777777-0000-4000-8000-000000000001", "code": "MAT", "nom": "Maths", "eleve_id": None},
        {"id": "77777777-0000-4000-8000-000000000002", "code": "SVT", "nom": "SVT", "eleve_id": None},
    ]
    database._tables["maquette_pedagogique"] = []
    response = client_eleve_a.post(
        "/admin-onboarding/establishments",
        json={
            "nom": "Lycée Test",
            "ville": "Cotonou",
            "type_etablissement": "lycee_public",
            "nom_classe": "Tle D1",
            "niveau_classe": "Tle",
            "serie_classe": "D",
            "calendrier": "semestre",
            "departement": "Littoral",
            "commune": "Cotonou",
        },
    )
    assert response.status_code == 201
    assert response.json()["referentiel_prerempli"] == 2
    _, parametres = database.rpc_calls[0]
    assert parametres["p_calendrier"] == "semestre"
    assert parametres["p_serie_classe"] == "D"
    coefficients = {str(l["matiere_id"])[-2:]: l["coefficient"] for l in database._tables["maquette_pedagogique"]}
    assert coefficients == {"01": 4, "02": 5}
