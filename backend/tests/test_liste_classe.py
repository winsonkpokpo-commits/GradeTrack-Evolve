"""Liste d'élèves d'une classe (0039)."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from tests.conftest import CLASSE_A
from tests.test_phase7_professeur import _installer

LIGNE = "77777777-0000-4000-8000-000000000001"
INSCRIPTION = "77777777-0000-4000-8000-000000000002"
URL = f"/classes/{CLASSE_A}/liste"


def test_lire_importer_rattacher_supprimer(client_admin: TestClient) -> None:
    fake = _installer(
        client_admin,
        rpc_overrides={
            "lister_liste_classe": [
                {"id": LIGNE, "nom": "TEST", "prenom": "Awa", "date_naissance": "2014-03-02",
                 "inscription_id": None, "statut": "a_rejoindre"}
            ],
            "peut_valider_entree_classe": True,
            "importer_liste_classe": [{"ajoutes": 1, "doublons": 0, "rattaches": 1}],
        },
    )
    liste = client_admin.get(URL).json()
    assert liste["peut_gerer"] is True and liste["lignes"][0]["statut"] == "a_rejoindre"
    eleves = [{"nom": " TEST ", "prenom": "Awa", "date_naissance": "2014-03-02"}]
    assert client_admin.post(URL, json={"eleves": eleves}).json()["rattaches"] == 1
    assert fake.rpc_calls[-1][1]["p_eleves"][0]["nom"] == "TEST"
    url = f"{URL}/{LIGNE}/inscription"
    assert client_admin.put(url, json={"inscription_id": INSCRIPTION}).status_code == 204
    assert client_admin.put(url, json={"inscription_id": None}).status_code == 204
    assert fake.rpc_calls[-1][1]["p_inscription_id"] is None
    assert client_admin.delete(f"{URL}/{LIGNE}").status_code == 204


def test_refus_et_validation(client_admin: TestClient) -> None:
    refus = UpstreamError(
        "refus",
        details={"status_code": 403, "upstream_code": "PT403", "upstream_details": "liste_reservee"},
    )
    _installer(client_admin, rpc_overrides={"importer_liste_classe": refus})
    reponse = client_admin.post(URL, json={"eleves": [{"nom": "A", "prenom": "B"}]})
    assert reponse.status_code == 403 and "professeur principal" in reponse.json()["detail"]
    assert client_admin.post(URL, json={"eleves": []}).status_code == 422
    assert client_admin.post(URL, json={"eleves": [{"nom": " ", "prenom": "B"}]}).status_code == 422
