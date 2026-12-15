"""Tests lecture seule Phase 8 pour les comptes Parent."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from app.dependencies.auth import get_current_user_id, get_data_client
from tests.conftest import (
    ELEVE_A_ID,
    ELEVE_B_ID,
    ELEVES,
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
        if function_name in {
            "creer_demande_lien_parent",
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
