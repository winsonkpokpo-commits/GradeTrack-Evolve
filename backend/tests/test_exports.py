"""Exports Excel et journal des téléchargements (0051)."""
from __future__ import annotations

from datetime import datetime
from io import BytesIO

from fastapi.testclient import TestClient
from openpyxl import load_workbook

from app.core.errors import UpstreamError
from tests.conftest import CLASSE_A
from tests.test_phase7_professeur import _installer

M = "44444444-0000-4000-8000-000000000051"
URL = f"/classes/{CLASSE_A}/exports"
TABLE = {
    "classe": "6e A", "detail": "Maths",
    "colonnes": [{"titre": "Nom", "type": "texte"}, {"titre": "Né le", "type": "date"}, {"titre": "Devoir", "type": "note"}],
    "lignes": [["=1+1", "2014-05-06", 12.5], ["Ama\x07", None, "Absent"], ["Koffi", None, None]],
}


def test_fichier_excel(client_admin: TestClient) -> None:
    fake = _installer(client_admin, rpc_overrides={"exporter_classe": TABLE})
    reponse = client_admin.post(URL, json={"type": "notes", "matiere_id": M})
    assert reponse.status_code == 200 and "spreadsheetml" in reponse.headers["content-type"]
    assert fake.rpc_calls[-1] == (
        "exporter_classe", {"p_classe_id": str(CLASSE_A), "p_type": "notes", "p_matiere_id": M, "p_rang": None}
    )
    page = load_workbook(BytesIO(reponse.content))["Notes"]
    assert page["A1"].value == "6e A · Notes · Maths"
    assert [c.value for c in page[4][:3]] == ["Nom", "Né le", "Devoir"]
    # Un nom qui commence par « = » reste du texte.
    assert (page["A5"].value, page["A5"].data_type) == ("=1+1", "s")
    assert page["B5"].value == datetime(2014, 5, 6) and page["C5"].value == 12.5
    assert (page["A6"].value, page["C6"].value, page["C7"].value) == ("Ama", "Absent", None)


def test_classe_vide(client_admin: TestClient) -> None:
    _installer(client_admin, rpc_overrides={"exporter_classe": TABLE | {"detail": None, "lignes": []}})
    reponse = client_admin.post(URL, json={"type": "liste"})
    assert load_workbook(BytesIO(reponse.content))["Liste"]["A1"].value == "6e A · Liste"


def test_choix_et_journal(client_admin: TestClient) -> None:
    ligne = {"id": 1, "type": "notes", "detail": "Maths", "classe": "6e A", "nb_lignes": 2, "le": "2027-01-11T10:00:00Z", "auteur": None}
    _installer(client_admin, rpc_overrides={
        "exports_classe": {"direction": True, "matieres": [{"id": M, "nom": "Maths"}], "periodes": [{"rang": 1, "nom": "T1"}]},
        "lister_exports": [ligne],
    })
    assert client_admin.get(URL).json()["matieres"][0]["nom"] == "Maths"
    assert client_admin.get(f"/etablissements/{M}/exports").json()[0]["classe"] == "6e A"
    assert client_admin.post(URL, json={"type": "tout"}).status_code == 422
    assert client_admin.post(URL, json={"type": "moyennes", "rang": 4}).status_code == 422


def test_refus(client_admin: TestClient) -> None:
    refus = UpstreamError("refus", details={"upstream_code": "PT403", "upstream_details": "export_reserve"})
    _installer(client_admin, rpc_overrides={"exporter_classe": refus})
    reponse = client_admin.post(URL, json={"type": "absences"})
    assert reponse.status_code == 403 and "direction" in reponse.text
