"""Équipe de direction (0040)."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from tests.test_phase7_professeur import _installer

ETAB = "77777777-0000-4000-8000-000000000040"
MEMBRE = "77777777-0000-4000-8000-000000000041"
URL = f"/etablissements/{ETAB}/equipe"


def test_lister_changer_retirer(client_admin: TestClient) -> None:
    fake = _installer(
        client_admin,
        rpc_overrides={
            "lister_equipe_direction": [
                {"utilisateur_id": MEMBRE, "nom": "TEST", "prenom": "Awa", "email": None,
                 "fonction": "censeur", "est_createur": False, "est_moi": False}
            ],
            "modifier_membre_direction": None,
        },
    )
    assert client_admin.get(URL).json()[0]["fonction"] == "censeur"
    assert client_admin.put(f"{URL}/{MEMBRE}", json={"fonction": "surveillant"}).status_code == 204
    assert fake.rpc_calls[-1][1] == {
        "p_etablissement_id": ETAB, "p_utilisateur_id": MEMBRE, "p_fonction": "surveillant",
    }
    assert client_admin.delete(f"{URL}/{MEMBRE}").status_code == 204
    assert fake.rpc_calls[-1][1]["p_fonction"] is None


def test_refus_explique_et_validation(client_admin: TestClient) -> None:
    refus = UpstreamError(
        "refus",
        details={"status_code": 409, "upstream_code": "PT409", "upstream_details": "soi_meme"},
    )
    _installer(client_admin, rpc_overrides={"modifier_membre_direction": refus})
    reponse = client_admin.delete(f"{URL}/{MEMBRE}")
    assert reponse.status_code == 409 and "autre directeur" in reponse.json()["detail"]
    # Une fonction vide ne doit jamais valoir un retrait.
    assert client_admin.put(f"{URL}/{MEMBRE}", json={"fonction": None}).status_code == 422
