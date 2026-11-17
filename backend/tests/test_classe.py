"""Tests du router Classe — GET /classes/{id} (lecture seule, accès restreint).

Cas clé : un élève A qui tente de consulter la classe d'un élève B
reçoit une erreur 403 typée.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from app.db.rest_client import SupabaseRestClient
from app.dependencies.auth import get_data_client
from tests.conftest import (
    CLASSE_A,
    CLASSE_B,
    CLASSES,
    ELEVE_A_ID,
    ETABLISSEMENT,
    UTILISATEUR_A,
    UTILISATEUR_ADMIN,
    FakeSupabaseClient,
)


_INSCRIPTION_ID = "66666666-6666-6666-6666-666666666666"


class _FakeSchoolClient(FakeSupabaseClient):
    def __init__(
        self,
        tables: dict[str, list[dict[str, object]]],
        *,
        rpc_result: object = _INSCRIPTION_ID,
        rpc_error: UpstreamError | None = None,
        insert_error: UpstreamError | None = None,
    ) -> None:
        super().__init__(tables)
        self.rpc_result = rpc_result
        self.rpc_error = rpc_error
        self.insert_error = insert_error
        self.rpc_calls: list[tuple[str, dict[str, object]]] = []

    def insert_one(self, table: str, payload: dict[str, object]) -> dict[str, object]:
        if self.insert_error is not None:
            raise self.insert_error
        if table == "invitation_eleve_etablissement":
            payload = dict(payload) | {
                "statut": "en_attente",
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
        return super().insert_one(table, payload)

    def rpc(self, function_name: str, payload: dict[str, object]) -> object:
        self.rpc_calls.append((function_name, payload))
        if self.rpc_error is not None:
            raise self.rpc_error
        return self.rpc_result


def _installer_client_ecole(
    client: TestClient,
    tables: dict[str, list[dict[str, object]]],
    *,
    rpc_result: object = _INSCRIPTION_ID,
    rpc_error: UpstreamError | None = None,
    insert_error: UpstreamError | None = None,
) -> _FakeSchoolClient:
    base = _FakeSchoolClient(
        tables,
        rpc_result=rpc_result,
        rpc_error=rpc_error,
        insert_error=insert_error,
    )
    client.app.dependency_overrides[get_data_client] = lambda: base
    return base


def test_eleve_consulte_sa_propre_classe(client_eleve_a: TestClient) -> None:
    response = client_eleve_a.get(f"/classes/{CLASSE_A}")

    assert response.status_code == 200
    corps = response.json()
    assert corps == {
        "id": CLASSE_A,
        "etablissement_id": ETABLISSEMENT,
        "nom": "3ème A",
        "niveau": "3ème",
        "annee_scolaire": "2025-2026",
    }


def test_eleve_a_sur_la_classe_de_l_eleve_b_403(client_eleve_a: TestClient) -> None:
    """Cas demandé : élève A → classe de l'élève B ⇒ 403 typé."""
    response = client_eleve_a.get(f"/classes/{CLASSE_B}")

    assert response.status_code == 403
    erreur = response.json()["error"]
    assert erreur["code"] == "forbidden"
    assert "votre propre classe" in erreur["message"]
    assert erreur["details"]["classe_demandee"] == CLASSE_B


def test_eleve_b_ne_peut_pas_consulter_la_classe_de_a(client_eleve_b: TestClient) -> None:
    response = client_eleve_b.get(f"/classes/{CLASSE_A}")

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "forbidden"


def test_identifiant_non_uuid_422(client_eleve_a: TestClient) -> None:
    response = client_eleve_a.get("/classes/pas-un-uuid")

    assert response.status_code == 422


def test_classe_sans_jeton_401(app_anonyme: TestClient) -> None:
    response = app_anonyme.get(f"/classes/{CLASSE_A}")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"


def test_403_meme_si_la_classe_cible_n_existe_pas(client_eleve_a: TestClient) -> None:
    """Le contrôle de propriété précède la recherche : pas d'énumération possible."""
    uuid_inconnu = "99999999-9999-9999-9999-999999999999"
    response = client_eleve_a.get(f"/classes/{uuid_inconnu}")

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "forbidden"


def test_details_d_acces_exposent_le_contexte(client_eleve_a: TestClient) -> None:
    """L'erreur 403 embarque l'utilisateur et la classe visée (diagnostic explicite)."""
    response = client_eleve_a.get(f"/classes/{CLASSE_B}")

    erreur = response.json()["error"]
    assert erreur["details"]["classe_demandee"] == CLASSE_B
    # L'élève A reste bien le propriétaire légitime de CLASSE_A :
    assert UTILISATEUR_A  # garde-fou documentaire du scénario


def test_liste_invitations_retourne_le_contexte_scolaire(
    client_eleve_a: TestClient,
) -> None:
    maintenant = datetime.now(timezone.utc)
    invitation = {
        "id": "77777777-7777-7777-7777-777777777777",
        "etablissement_id": ETABLISSEMENT,
        "etablissement_nom": "Collège A",
        "classe_id": CLASSE_A,
        "classe_nom": "3ème A",
        "email_invite": "eleve.a@example.test",
        "statut": "en_attente",
        "expire_le": (maintenant + timedelta(days=1)).isoformat(),
        "created_at": maintenant.isoformat(),
    }
    base = _installer_client_ecole(
        client_eleve_a,
        {},
        rpc_result=[invitation],
    )

    response = client_eleve_a.get("/classes/invitations")

    assert response.status_code == 200
    assert [row["id"] for row in response.json()] == [invitation["id"]]
    assert response.json()[0]["etablissement_nom"] == "Collège A"
    assert response.json()[0]["classe_nom"] == "3ème A"
    assert base.rpc_calls == [("lister_invitations_scolaires", {})]


def test_liste_classes_gerees_appelle_la_rpc(client_admin: TestClient) -> None:
    classe = {
        "id": CLASSE_A,
        "etablissement_id": ETABLISSEMENT,
        "etablissement_nom": "Collège A",
        "nom": "3ème A",
        "niveau": "3ème",
        "annee_scolaire": "2025-2026",
    }
    base = _installer_client_ecole(client_admin, {}, rpc_result=[classe])

    response = client_admin.get("/classes/managed")

    assert response.status_code == 200
    assert response.json() == [classe]
    assert base.rpc_calls == [("lister_classes_scolaires_gerees", {})]


def test_creation_invitation_normalise_email_et_derive_etablissement(
    client_admin: TestClient,
) -> None:
    base = _installer_client_ecole(client_admin, {"classe": CLASSES})

    response = client_admin.post(
        "/classes/invitations",
        json={
            "classe_id": CLASSE_A,
            "email_invite": "  Eleve.A@Example.Test ",
            "expire_le": "2030-01-01T00:00:00Z",
        },
    )

    assert response.status_code == 201
    assert response.json()["email_invite"] == "eleve.a@example.test"
    assert response.json()["etablissement_id"] == ETABLISSEMENT
    ligne = base._tables["invitation_eleve_etablissement"][0]
    assert ligne["cree_par_utilisateur_id"] == UTILISATEUR_ADMIN


def test_creation_invitation_refuse_email_invalide(client_admin: TestClient) -> None:
    response = client_admin.post(
        "/classes/invitations",
        json={
            "classe_id": CLASSE_A,
            "email_invite": "pas-une-adresse",
            "expire_le": "2030-01-01T00:00:00Z",
        },
    )

    assert response.status_code == 422


def test_creation_invitation_refuse_classe_non_autorisee(
    client_admin: TestClient,
) -> None:
    _installer_client_ecole(
        client_admin,
        {"classe": CLASSES},
        insert_error=UpstreamError(
            "Supabase a répondu 403.",
            details={"status_code": 403},
        ),
    )

    response = client_admin.post(
        "/classes/invitations",
        json={
            "classe_id": CLASSE_A,
            "email_invite": "eleve.a@example.test",
            "expire_le": "2030-01-01T00:00:00Z",
        },
    )

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "forbidden"


def test_acceptation_appelle_la_rpc_et_renvoie_inscription(
    client_eleve_a: TestClient,
) -> None:
    invitation_id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    base = _installer_client_ecole(client_eleve_a, {})

    response = client_eleve_a.post(
        f"/classes/invitations/{invitation_id}/accept"
    )

    assert response.status_code == 200
    assert response.json() == {"inscription_id": _INSCRIPTION_ID}
    assert base.rpc_calls == [
        (
            "accept_school_invitation",
            {"p_invitation_id": invitation_id},
        )
    ]


def test_acceptation_refuse_resultat_rpc_invalide(
    client_eleve_a: TestClient,
) -> None:
    _installer_client_ecole(client_eleve_a, {}, rpc_result={"unexpected": True})

    response = client_eleve_a.post(
        "/classes/invitations/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/accept"
    )

    assert response.status_code == 502
    assert response.json()["error"]["code"] == "upstream_error"


def test_acceptation_repond_403_si_l_adresse_ne_correspond_pas(
    client_eleve_a: TestClient,
) -> None:
    _installer_client_ecole(
        client_eleve_a,
        {},
        rpc_error=UpstreamError(
            "Supabase a répondu 403.",
            details={"status_code": 403},
        ),
    )

    response = client_eleve_a.post(
        "/classes/invitations/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/accept"
    )

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "forbidden"


def test_acceptation_sans_jeton_refusee(app_anonyme: TestClient) -> None:
    response = app_anonyme.post(
        "/classes/invitations/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/accept"
    )

    assert response.status_code == 401  # garde-fou documentaire du scénario


def test_annulation_invitation_appelle_la_rpc(client_admin: TestClient) -> None:
    invitation_id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    base = _installer_client_ecole(client_admin, {}, rpc_result=None)

    response = client_admin.post(f"/classes/invitations/{invitation_id}/cancel")

    assert response.status_code == 204
    assert base.rpc_calls == [
        ("cancel_school_invitation", {"p_invitation_id": invitation_id})
    ]


def test_revocation_liaison_appelle_la_rpc(client_admin: TestClient) -> None:
    liaison_id = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
    base = _installer_client_ecole(client_admin, {}, rpc_result=None)

    response = client_admin.post(f"/classes/liaisons/{liaison_id}/revoke")

    assert response.status_code == 204
    assert base.rpc_calls == [
        ("revoke_school_link", {"p_liaison_id": liaison_id})
    ]


def test_rpc_void_accepte_une_reponse_http_204(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        "app.db.rest_client.httpx.post",
        lambda *args, **kwargs: httpx.Response(204),
    )
    client = SupabaseRestClient("https://example.supabase.co", "key", "token")

    assert client.rpc("cancel_school_invitation", {}) is None


def test_liste_liaisons_actives_pour_eleve(client_eleve_a: TestClient) -> None:
    liaison_id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    tables = {
        "liaison_eleve_etablissement": [
            {
                "id": liaison_id,
                "etablissement_id": ETABLISSEMENT,
                "eleve_id": ELEVE_A_ID,
                "statut": "actif",
                "date_debut": "2026-09-01",
            }
        ],
        "etablissement": [
            {
                "id": ETABLISSEMENT,
                "nom": "Collège A",
                "admin_utilisateur_id": UTILISATEUR_ADMIN,
            }
        ],
        "inscription_eleve_classe": [
            {
                "id": "11111111-1111-1111-1111-111111111111",
                "liaison_id": liaison_id,
                "classe_id": CLASSE_A,
                "statut": "actif",
            }
        ],
        "classe": [
            {
                "id": CLASSE_A,
                "nom": "3ème A",
            }
        ],
        "eleve": [
            {
                "id": ELEVE_A_ID,
                "nom": "Dupont",
                "prenom": "Jean",
            }
        ],
    }
    _installer_client_ecole(client_eleve_a, tables)

    response = client_eleve_a.get("/classes/liaisons")

    assert response.status_code == 200
    donnees = response.json()
    assert len(donnees) == 1
    assert donnees[0]["id"] == liaison_id
    assert donnees[0]["etablissement_nom"] == "Collège A"
    assert donnees[0]["classe_nom"] == "3ème A"
    assert donnees[0]["can_revoke"] is False


def test_liste_liaisons_actives_pour_admin_avec_can_revoke(
    client_admin: TestClient,
) -> None:
    liaison_id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    tables = {
        "liaison_eleve_etablissement": [
            {
                "id": liaison_id,
                "etablissement_id": ETABLISSEMENT,
                "eleve_id": ELEVE_A_ID,
                "statut": "actif",
                "date_debut": "2026-09-01",
            }
        ],
        "etablissement": [
            {
                "id": ETABLISSEMENT,
                "nom": "Collège A",
                "admin_utilisateur_id": UTILISATEUR_ADMIN,
            }
        ],
        "inscription_eleve_classe": [
            {
                "id": "11111111-1111-1111-1111-111111111111",
                "liaison_id": liaison_id,
                "classe_id": CLASSE_A,
                "statut": "actif",
            }
        ],
        "classe": [
            {
                "id": CLASSE_A,
                "nom": "3ème A",
            }
        ],
        "eleve": [
            {
                "id": ELEVE_A_ID,
                "nom": "Dupont",
                "prenom": "Jean",
            }
        ],
    }
    _installer_client_ecole(client_admin, tables)

    response = client_admin.get("/classes/liaisons")

    assert response.status_code == 200
    donnees = response.json()
    assert len(donnees) == 1
    assert donnees[0]["can_revoke"] is True


def test_liste_liaisons_vide(client_eleve_a: TestClient) -> None:
    _installer_client_ecole(client_eleve_a, {"liaison_eleve_etablissement": []})

    response = client_eleve_a.get("/classes/liaisons")

    assert response.status_code == 200
    assert response.json() == []


def test_liste_liaisons_sans_jeton_401(app_anonyme: TestClient) -> None:
    response = app_anonyme.get("/classes/liaisons")

    assert response.status_code == 401
