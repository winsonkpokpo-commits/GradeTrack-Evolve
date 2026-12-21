"""Tests des invitations professeur (0025) : invitation, acceptation, refus, annulation."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from tests.conftest import CLASSE_A, ETABLISSEMENT
from tests.test_phase7_professeur import PROF_ID, _installer

INVITATION_ID = "77777777-2222-3333-4444-555555555555"


def test_ajout_professeur_sans_compte_equipe_envoie_une_invitation(
    client_admin: TestClient,
) -> None:
    fake = _installer(
        client_admin,
        rpc_overrides={
            "ajouter_professeur_classe": [
                {"resultat": "invite", "professeur_id": None, "invitation_id": INVITATION_ID}
            ]
        },
    )

    response = client_admin.post(
        f"/classes/{CLASSE_A}/professeurs", json={"email": "nouveau@ecole.fr"}
    )

    assert response.status_code == 201
    assert response.json() == {
        "resultat": "invite",
        "professeur_id": None,
        "invitation_id": INVITATION_ID,
    }
    assert fake.rpc_calls == [(
        "ajouter_professeur_classe",
        {"p_classe_id": CLASSE_A, "p_email": "nouveau@ecole.fr", "p_specialite": ""},
    )]


def test_ajout_professeur_refuse_pour_non_admin_403(client_eleve_a: TestClient) -> None:
    _installer(
        client_eleve_a,
        rpc_overrides={
            "ajouter_professeur_classe": UpstreamError("refus", details={"status_code": 403})
        },
    )

    response = client_eleve_a.post(
        f"/classes/{CLASSE_A}/professeurs", json={"email": "nouveau@ecole.fr"}
    )

    assert response.status_code == 403


def test_ajout_professeur_resultat_inattendu_502(client_admin: TestClient) -> None:
    _installer(client_admin, rpc_overrides={"ajouter_professeur_classe": []})

    response = client_admin.post(
        f"/classes/{CLASSE_A}/professeurs", json={"email": "nouveau@ecole.fr"}
    )

    assert response.status_code == 502


def test_liste_invitations_professeur_classe(client_admin: TestClient) -> None:
    fake = _installer(
        client_admin,
        rpc_overrides={
            "lister_invitations_professeur_classe": [
                {
                    "id": INVITATION_ID,
                    "email_invite": "nouveau@ecole.fr",
                    "specialite": "SVT",
                    "expire_le": "2027-01-04T00:00:00+00:00",
                    "created_at": "2026-12-21T00:00:00+00:00",
                }
            ]
        },
    )

    response = client_admin.get(f"/classes/{CLASSE_A}/invitations-professeur")

    assert response.status_code == 200
    assert response.json()[0]["email_invite"] == "nouveau@ecole.fr"
    assert fake.rpc_calls == [
        ("lister_invitations_professeur_classe", {"p_classe_id": CLASSE_A})
    ]


def test_annulation_invitation_professeur(client_admin: TestClient) -> None:
    fake = _installer(client_admin, rpc_overrides={"annuler_invitation_professeur": None})

    response = client_admin.post(f"/classes/invitations-professeur/{INVITATION_ID}/cancel")

    assert response.status_code == 204
    assert fake.rpc_calls == [
        ("annuler_invitation_professeur", {"p_invitation_id": INVITATION_ID})
    ]


def test_invitations_recues(client_eleve_a: TestClient) -> None:
    fake = _installer(
        client_eleve_a,
        rpc_overrides={
            "lister_invitations_professeur_recues": [
                {
                    "id": INVITATION_ID,
                    "etablissement_id": ETABLISSEMENT,
                    "etablissement_nom": "Collège A",
                    "classe_id": CLASSE_A,
                    "classe_nom": "3ème A",
                    "specialite": None,
                    "expire_le": "2027-01-04T00:00:00+00:00",
                }
            ]
        },
    )

    response = client_eleve_a.get("/classes/invitations-professeur/recues")

    assert response.status_code == 200
    assert response.json()[0]["classe_nom"] == "3ème A"
    assert fake.rpc_calls == [("lister_invitations_professeur_recues", {})]


def test_acceptation_invitation_professeur(client_eleve_a: TestClient) -> None:
    fake = _installer(
        client_eleve_a, rpc_overrides={"accepter_invitation_professeur": PROF_ID}
    )

    response = client_eleve_a.post(
        f"/classes/invitations-professeur/{INVITATION_ID}/accepter"
    )

    assert response.status_code == 200
    assert response.json() == {"professeur_id": PROF_ID}
    assert fake.rpc_calls == [
        ("accepter_invitation_professeur", {"p_invitation_id": INVITATION_ID})
    ]


def test_acceptation_compte_avec_donnees_409(client_eleve_a: TestClient) -> None:
    _installer(
        client_eleve_a,
        rpc_overrides={
            "accepter_invitation_professeur": UpstreamError(
                "Supabase a répondu 409.",
                details={
                    "status_code": 409,
                    "upstream_code": "PT409",
                    "upstream_details": "teacher_conversion_requires_distinct_email",
                },
            )
        },
    )

    response = client_eleve_a.post(
        f"/classes/invitations-professeur/{INVITATION_ID}/accepter"
    )

    assert response.status_code == 409
    assert "adresse e-mail distincte" in response.json()["error"]["message"]


def test_acceptation_adresse_non_verifiee_403(client_eleve_a: TestClient) -> None:
    _installer(
        client_eleve_a,
        rpc_overrides={
            "accepter_invitation_professeur": UpstreamError(
                "refus", details={"status_code": 403}
            )
        },
    )

    response = client_eleve_a.post(
        f"/classes/invitations-professeur/{INVITATION_ID}/accepter"
    )

    assert response.status_code == 403


def test_refus_invitation_professeur(client_eleve_a: TestClient) -> None:
    fake = _installer(client_eleve_a, rpc_overrides={"refuser_invitation_professeur": None})

    response = client_eleve_a.post(
        f"/classes/invitations-professeur/{INVITATION_ID}/refuser"
    )

    assert response.status_code == 204
    assert fake.rpc_calls == [
        ("refuser_invitation_professeur", {"p_invitation_id": INVITATION_ID})
    ]


def test_invitations_professeur_sans_jeton_401(app_anonyme: TestClient) -> None:
    assert app_anonyme.get("/classes/invitations-professeur/recues").status_code == 401
    assert app_anonyme.post(
        f"/classes/invitations-professeur/{INVITATION_ID}/accepter"
    ).status_code == 401
    assert app_anonyme.post(
        f"/classes/invitations-professeur/{INVITATION_ID}/refuser"
    ).status_code == 401
    assert app_anonyme.post(
        f"/classes/invitations-professeur/{INVITATION_ID}/cancel"
    ).status_code == 401
    assert app_anonyme.get(f"/classes/{CLASSE_A}/invitations-professeur").status_code == 401
