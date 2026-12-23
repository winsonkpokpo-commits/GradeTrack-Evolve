"""Logo, photos et matricules (0053)."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from tests.conftest import CLASSE_A
from tests.test_phase7_professeur import _installer

I = "66666666-0000-4000-8000-000000000053"
E = "66666666-0000-4000-8000-000000000054"
IMAGE = "data:image/jpeg;base64,AAAA"
URL = f"/classes/{CLASSE_A}/fiches"


def test_lire_et_ecrire(client_admin: TestClient) -> None:
    fiches = {"peut_gerer": True, "logo": None, "eleves": [
        {"inscription_id": I, "nom": "TEST", "prenom": "Ama", "actif": True, "matricule": "M1", "photo": IMAGE}]}
    fake = _installer(client_admin, rpc_overrides={
        "lire_fiches_classe": fiches, "enregistrer_photo": None, "enregistrer_matricule": None,
        "enregistrer_logo": None, "lire_logo": {"image": IMAGE},
        "images_mes_bulletins": {"bulletins": {I: E}, "logos": {E: IMAGE}, "photos": {}},
    })
    assert client_admin.get(URL).json()["eleves"][0]["photo"] == IMAGE
    assert client_admin.put(f"{URL}/{I}/photo", json={"image": None}).status_code == 204
    assert fake.rpc_calls[-1][1] == {"p_inscription_id": I, "p_image": None}
    assert client_admin.put(f"{URL}/{I}/matricule", json={"matricule": " M2 "}).status_code == 204
    assert fake.rpc_calls[-1][1]["p_matricule"] == "M2"
    assert client_admin.put(f"/etablissements/{E}/logo", json={"image": IMAGE}).status_code == 204
    assert client_admin.get(f"/etablissements/{E}/logo").json() == {"image": IMAGE}
    images = client_admin.get("/mes-bulletins/images", params={"eleve_id": I}).json()
    assert images["bulletins"] == {I: E} and fake.rpc_calls[-1][1] == {"p_eleve_id": I}


@pytest.mark.parametrize("image", [
    "https://exemple.test/a.png", "data:image/svg+xml;base64,AAAA", "data:image/png;base64," + "A" * 120_000,
], ids=["adresse", "svg", "lourde"])
def test_images_refusees(client_admin: TestClient, image: str) -> None:
    fake = _installer(client_admin, rpc_overrides={"enregistrer_photo": None})
    assert client_admin.put(f"{URL}/{I}/photo", json={"image": image}).status_code == 422
    assert not fake.rpc_calls


def test_messages(client_admin: TestClient) -> None:
    refus = UpstreamError("refus", details={
        "status_code": 409, "upstream_code": "PT409", "upstream_details": "matricule_deja_pris"})
    _installer(client_admin, rpc_overrides={"enregistrer_matricule": refus})
    reponse = client_admin.put(f"{URL}/{I}/matricule", json={"matricule": "M1"})
    assert reponse.status_code == 409 and "déjà ce matricule" in reponse.json()["detail"]
