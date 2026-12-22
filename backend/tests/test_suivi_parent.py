"""Tests lecture seule Phase 8 pour les comptes Parent."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from app.dependencies.auth import get_current_user_id, get_data_client
from tests.conftest import (
    ELEVE_A_ID,
    ELEVE_B_ID,
    ELEVES,
    MATIERE_MATHS_ID,
    MATIERES,
    NOTE_A1_ID,
    NOTES,
    UTILISATEUR_A,
    FakeSupabaseClient,
)

class FakeParentClient(FakeSupabaseClient):
    def __init__(self, tables: dict[str, list[dict[str, object]]]) -> None:
        super().__init__(tables)
        self.rpc_calls: list[tuple[str, dict[str, object]]] = []
        self.rpc_result: object = True
        self.rpc_error: UpstreamError | None = None

    def rpc(self, function_name: str, payload: dict[str, object]) -> object:
        self.rpc_calls.append((function_name, payload))
        if self.rpc_error is not None:
            raise self.rpc_error
        if function_name == "lister_eleves_parent":
            return [{
                "eleve_id": ELEVE_A_ID,
                "utilisateur_id": UTILISATEUR_A,
                "nom": "Martin",
                "prenom": "Lina",
                "email": "eleve@test.local",
                "lien": "mere",
                "consenti_le": "2026-12-15T12:00:00+00:00",
            }]
        if function_name == "lister_demandes_parent_eleve":
            return []
        if function_name == "lister_libelles_suivi":
            return [
                {"genre": "matiere", "id": MATIERE_MATHS_ID, "nom": "Mathématiques", "date_debut": None},
                {"genre": "matiere", "id": "d1000000-0000-4000-8000-0000000000ff", "nom": "Autre", "date_debut": None},
            ]
        if function_name == "lister_parents_eleve":
            return [{
                "utilisateur_parent_id": "d4000000-0000-4000-8000-000000000003",
                "nom": "Martin",
                "prenom": "Paul",
                "email": "parent@test.local",
                "lien": "pere",
                "statut": "actif",
                "consenti_le": "2026-12-15T12:00:00+00:00",
            }]
        if function_name in {
            "creer_demande_lien_parent",
            "revoquer_lien_parent",
            "activer_lien_parent",
            "lister_invitations_parent_a_reclamer",
            "reclamer_invitations_parent",
        }:
            return self.rpc_result
        raise AssertionError(f"RPC inattendu: {function_name}")


def test_parent_actif_liste_son_enfant_et_ses_notes(client_eleve_a: TestClient) -> None:
    parent_id = "d4000000-0000-4000-8000-000000000001"
    database = FakeParentClient({
        "utilisateur": [
            {"id": parent_id, "role": "parent", "nom": "Durand", "prenom": "Camille", "email": "parent@test.local"},
            {"id": UTILISATEUR_A, "role": "eleve", "nom": "Martin", "prenom": "Lina", "email": "eleve@test.local"},
        ],
        "eleve": [dict(ligne) for ligne in ELEVES],
        "parent": [{
            "utilisateur_id": parent_id,
            "eleve_id": ELEVE_A_ID,
            "lien": "mere",
            "statut": "actif",
            "consenti_le": "2026-12-15T12:00:00+00:00",
        }],
        "note": [dict(ligne) for ligne in NOTES],
    })
    client_eleve_a.app.dependency_overrides[get_data_client] = lambda: database
    client_eleve_a.app.dependency_overrides[get_current_user_id] = lambda: parent_id

    enfants = client_eleve_a.get("/suivi/enfants")
    assert enfants.status_code == 200
    assert enfants.json()[0]["eleve_id"] == ELEVE_A_ID

    notes = client_eleve_a.get(f"/suivi/enfants/{ELEVE_A_ID}/notes")
    assert notes.status_code == 200
    assert notes.json()[0]["id"] == NOTE_A1_ID
    noms = {n["matiere_id"]: n["matiere_nom"] for n in notes.json()}
    assert noms[MATIERE_MATHS_ID] == "Mathématiques"
    assert ("lister_libelles_suivi", {"p_eleve_id": ELEVE_A_ID}) in database.rpc_calls


def test_sans_0035_le_suivi_garde_les_noms_du_catalogue(client_eleve_a: TestClient) -> None:
    parent_id = "d4000000-0000-4000-8000-000000000001"
    database = FakeParentClient({
        "utilisateur": [{"id": parent_id, "role": "parent"}],
        "eleve": [dict(ligne) for ligne in ELEVES],
        "parent": [{"utilisateur_id": parent_id, "eleve_id": ELEVE_A_ID, "lien": "mere", "statut": "actif"}],
        "note": [dict(ligne) for ligne in NOTES],
        "matiere": [dict(ligne) for ligne in MATIERES],
    })
    database.rpc_error = UpstreamError("404", details={"upstream_code": "PGRST202"})
    client_eleve_a.app.dependency_overrides[get_data_client] = lambda: database
    client_eleve_a.app.dependency_overrides[get_current_user_id] = lambda: parent_id

    notes = client_eleve_a.get(f"/suivi/enfants/{ELEVE_A_ID}/notes")

    assert notes.status_code == 200
    noms = {n["matiere_id"]: n["matiere_nom"] for n in notes.json()}
    attendus = {str(m["id"]): m["nom"] for m in MATIERES}
    assert noms and all(noms[i] == attendus[i] for i in noms)


def test_parent_sans_lien_actif_est_refuse(client_eleve_a: TestClient) -> None:
    parent_id = "d4000000-0000-4000-8000-000000000002"
    database = FakeSupabaseClient({
        "utilisateur": [{"id": parent_id, "role": "parent"}],
        "eleve": [dict(ligne) for ligne in ELEVES],
        "parent": [{
            "utilisateur_id": parent_id,
            "eleve_id": ELEVE_B_ID,
            "lien": "pere",
            "statut": "en_attente",
        }],
        "note": [dict(ligne) for ligne in NOTES],
    })
    client_eleve_a.app.dependency_overrides[get_data_client] = lambda: database
    client_eleve_a.app.dependency_overrides[get_current_user_id] = lambda: parent_id

    response = client_eleve_a.get(f"/suivi/enfants/{ELEVE_B_ID}/notes")
    assert response.status_code == 403
    assert "Aucun lien Parent-eleve actif" in response.json()["error"]["message"]


def test_eleve_demande_un_lien_parent_sans_reveler_si_le_compte_existe(
    client_eleve_a: TestClient,
) -> None:
    database = FakeParentClient({
        "utilisateur": [{"id": UTILISATEUR_A, "role": "eleve"}],
        "eleve": [dict(ligne) for ligne in ELEVES],
    })
    client_eleve_a.app.dependency_overrides[get_data_client] = lambda: database

    response = client_eleve_a.post(
        "/famille/demandes",
        json={"parent_email": "parent@test.local", "lien": "mere"},
    )

    assert response.status_code == 202
    assert "connecter avec Google" in response.json()["message"]
    assert database.rpc_calls == [(
        "creer_demande_lien_parent",
        {"p_parent_email": "parent@test.local", "p_lien": "mere"},
    )]


def test_compte_eleve_peut_reclamer_une_invitation_parent(
    client_eleve_a: TestClient,
) -> None:
    parent_id = "d4000000-0000-4000-8000-000000000004"
    database = FakeParentClient({
        "utilisateur": [{"id": parent_id, "role": "eleve"}],
    })
    database.rpc_result = 1
    client_eleve_a.app.dependency_overrides[get_data_client] = lambda: database
    client_eleve_a.app.dependency_overrides[get_current_user_id] = lambda: parent_id

    response = client_eleve_a.post("/famille/invitations-parent/reclamer")

    assert response.status_code == 200
    assert response.json() == {
        "nombre_invitations": 1,
        "compte_converti": True,
    }
    assert database.rpc_calls == [("reclamer_invitations_parent", {})]


def test_conversion_eleve_avec_activite_demande_une_adresse_distincte(
    client_eleve_a: TestClient,
) -> None:
    parent_id = "d4000000-0000-4000-8000-000000000005"
    database = FakeParentClient({
        "utilisateur": [{"id": parent_id, "role": "eleve"}],
    })
    database.rpc_error = UpstreamError(
        "Supabase a répondu 400.",
        details={
            "status_code": 400,
            "upstream_code": "PT001",
            "upstream_details": "parent_conversion_requires_distinct_email",
        },
    )
    client_eleve_a.app.dependency_overrides[get_data_client] = lambda: database
    client_eleve_a.app.dependency_overrides[get_current_user_id] = lambda: parent_id

    response = client_eleve_a.post("/famille/invitations-parent/reclamer")

    assert response.status_code == 409
    assert "adresse e-mail distincte" in response.json()["error"]["message"]


def test_eleve_accepte_une_demande_parent_precise(
    client_eleve_a: TestClient,
) -> None:
    parent_id = "d4000000-0000-4000-8000-000000000003"
    database = FakeParentClient({
        "utilisateur": [{"id": UTILISATEUR_A, "role": "eleve"}],
        "eleve": [dict(ligne) for ligne in ELEVES],
    })
    client_eleve_a.app.dependency_overrides[get_data_client] = lambda: database

    response = client_eleve_a.post(
        f"/famille/demandes/{parent_id}/accepter",
    )

    assert response.status_code == 200
    assert database.rpc_calls == [(
        "activer_lien_parent",
        {
            "p_eleve_id": ELEVE_A_ID,
            "p_utilisateur_parent_id": parent_id,
        },
    )]


def test_conversion_refusee_avec_code_pt409(client_eleve_a: TestClient) -> None:
    parent_id = "d4000000-0000-4000-8000-000000000005"
    database = FakeParentClient({
        "utilisateur": [{"id": parent_id, "role": "eleve"}],
    })
    database.rpc_error = UpstreamError(
        "Supabase a répondu 409.",
        details={
            "status_code": 409,
            "upstream_code": "PT409",
            "upstream_details": "parent_conversion_requires_distinct_email",
        },
    )
    client_eleve_a.app.dependency_overrides[get_data_client] = lambda: database
    client_eleve_a.app.dependency_overrides[get_current_user_id] = lambda: parent_id

    response = client_eleve_a.post("/famille/invitations-parent/reclamer")

    assert response.status_code == 409
    assert "adresse e-mail distincte" in response.json()["error"]["message"]


def test_eleve_liste_ses_parents(client_eleve_a: TestClient) -> None:
    database = FakeParentClient({
        "utilisateur": [{"id": UTILISATEUR_A, "role": "eleve"}],
    })
    client_eleve_a.app.dependency_overrides[get_data_client] = lambda: database

    response = client_eleve_a.get("/famille/parents")

    assert response.status_code == 200
    assert response.json()[0]["statut"] == "actif"
    assert database.rpc_calls == [("lister_parents_eleve", {})]


def test_parent_ne_peut_pas_lister_les_parents_eleve(client_eleve_a: TestClient) -> None:
    parent_id = "d4000000-0000-4000-8000-000000000003"
    database = FakeParentClient({
        "utilisateur": [{"id": parent_id, "role": "parent"}],
    })
    client_eleve_a.app.dependency_overrides[get_data_client] = lambda: database
    client_eleve_a.app.dependency_overrides[get_current_user_id] = lambda: parent_id

    response = client_eleve_a.get("/famille/parents")

    assert response.status_code == 403
    assert database.rpc_calls == []


def test_eleve_revoque_un_seul_parent(client_eleve_a: TestClient) -> None:
    parent_id = "d4000000-0000-4000-8000-000000000003"
    database = FakeParentClient({
        "utilisateur": [{"id": UTILISATEUR_A, "role": "eleve"}],
        "eleve": [dict(ligne) for ligne in ELEVES],
    })
    client_eleve_a.app.dependency_overrides[get_data_client] = lambda: database

    response = client_eleve_a.post(f"/famille/parents/{parent_id}/revoquer")

    assert response.status_code == 200
    assert database.rpc_calls == [(
        "revoquer_lien_parent",
        {"p_eleve_id": ELEVE_A_ID, "p_utilisateur_parent_id": parent_id},
    )]


def test_revocation_parent_deja_inactif_404(client_eleve_a: TestClient) -> None:
    database = FakeParentClient({
        "utilisateur": [{"id": UTILISATEUR_A, "role": "eleve"}],
        "eleve": [dict(ligne) for ligne in ELEVES],
    })
    database.rpc_result = False
    client_eleve_a.app.dependency_overrides[get_data_client] = lambda: database

    response = client_eleve_a.post(
        "/famille/parents/d4000000-0000-4000-8000-000000000003/revoquer"
    )

    assert response.status_code == 404


def test_parents_sans_jeton_401(app_anonyme: TestClient) -> None:
    assert app_anonyme.get("/famille/parents").status_code == 401
    assert app_anonyme.post(
        "/famille/parents/d4000000-0000-4000-8000-000000000003/revoquer"
    ).status_code == 401
