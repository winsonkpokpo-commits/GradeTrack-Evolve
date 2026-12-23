"""Bulletins et conseil de classe (0045)."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from tests.conftest import CLASSE_A
from tests.test_phase7_professeur import _installer

T = "55555555-0000-4000-8000-000000000045"
M = "44444444-0000-4000-8000-000000000045"
I = "66666666-0000-4000-8000-000000000045"
URL = f"/classes/{CLASSE_A}/bulletins/{T}"
CONTENU = {
    "ecole": {"nom": "École Test", "ville": "Ville", "commune": None, "departement": None, "entete": None},
    "annee": "2026-2027",
    "periode": {"rang": 1, "nom": "T1", "derniere": False, "calendrier": "trimestre"},
    "classe": {"nom": "6e A", "niveau": "6e", "serie": None, "effectif": 2, "professeur_principal": None,
               "classes": 2, "min": 11.6, "max": 15.2, "moyenne": 13.4},
    "eleve": {"nom": "TEST", "prenom": "Ama", "date_naissance": "2013-01-02"},
    "matieres": [{"matiere_id": M, "nom": "Maths", "coefficient": 4, "interrogations": 15, "devoirs": [15],
                  "composition": 15, "moyenne": 15, "rang": 1, "ex_aequo": False, "etat": "complete", "min": 12,
                  "max": 15, "moyenne_classe": 13.5, "professeur": "Prof TEST", "appreciation": "Bien",
                  "appreciation_saisie": None}],
    "points": 76, "coefficients": 5, "moyenne": 15.2, "rang": 1, "ex_aequo": False, "etat": "complete",
    "bilans": [{"rang_periode": 1, "nom": "T1", "moyenne": 15.2, "rang": 1, "ex_aequo": False}],
    "annuelle": None, "appreciation": None, "distinction": "felicitations", "sanction": None,
    "decision": None, "heures_absence": None,
}
BULLETINS = {
    "close_le": None, "publiee_le": None, "derniere": False,
    "droits": {"cloturer": True, "conseil": True, "matieres": [M]},
    "reglages": {"etablissement_id": T, "entete": None, "tableau_honneur": 12, "encouragements": 13,
                 "felicitations": 14, "passage": 10},
    "journal": [], "eleves": [{"inscription_id": I, "contenu": CONTENU, "distinction_choisie": None}],
}


def _refus(code: str, detail: str) -> UpstreamError:
    return UpstreamError("refus", details={"upstream_code": code, "upstream_details": detail})


def test_lire_les_bulletins(client_admin: TestClient) -> None:
    fake = _installer(client_admin, rpc_overrides={"lire_bulletins": BULLETINS})
    corps = client_admin.get(URL).json()
    contenu = corps["eleves"][0]["contenu"]
    assert contenu["distinction"] == "felicitations"
    # Bulletin clôturé avant 0053 : ni groupe, ni matricule.
    assert contenu["groupes"] == [] and contenu["eleve"]["matricule"] is None
    assert corps["droits"]["matieres"] == [M] and corps["reglages"]["passage"] == 10
    assert fake.rpc_calls[0][1] == {"p_classe_id": CLASSE_A, "p_trimestre_id": T}


def test_appreciations_et_conseil(client_admin: TestClient) -> None:
    fake = _installer(
        client_admin, rpc_overrides={"enregistrer_appreciations": None, "enregistrer_conseil": None}
    )
    corps = {"lignes": [{"inscription_id": I, "texte": "  Régulier  "}]}
    assert client_admin.put(f"{URL}/appreciations/{M}", json=corps).status_code == 204
    assert fake.rpc_calls[0][1]["p_lignes"] == [{"inscription_id": I, "texte": "Régulier"}]
    corps = {"lignes": [{"inscription_id": I, "distinction": "aucune", "heures_absence": 3}]}
    assert client_admin.put(f"{URL}/conseil", json=corps).status_code == 204
    assert fake.rpc_calls[1][1]["p_lignes"][0]["sanction"] is None
    for faux in ({"sanction": "prison"}, {"heures_absence": -1}, {"appreciation": "x" * 401}):
        mauvais = {"lignes": [{"inscription_id": I} | faux]}
        assert client_admin.put(f"{URL}/conseil", json=mauvais).status_code == 422


def test_cloture_reouverture_publication(client_admin: TestClient) -> None:
    fake = _installer(
        client_admin,
        rpc_overrides={"cloturer_periode": 2, "rouvrir_periode": None, "publier_bulletins": None},
    )
    assert client_admin.put(f"{URL}/cloture", json={"close": True}).status_code == 204
    assert client_admin.put(f"{URL}/cloture", json={"close": False}).status_code == 422
    assert client_admin.put(f"{URL}/cloture", json={"close": False, "motif": "Erreur"}).status_code == 204
    assert client_admin.put(f"{URL}/publication", json={"publier": True}).status_code == 204
    assert [appel[0] for appel in fake.rpc_calls] == ["cloturer_periode", "rouvrir_periode", "publier_bulletins"]


@pytest.mark.parametrize(
    ("code", "detail", "statut"),
    [("PT409", "moyennes_incompletes", 409), ("PT403", "cloture_reservee", 403)],
)
def test_refus_expliques(client_admin: TestClient, code: str, detail: str, statut: int) -> None:
    _installer(client_admin, rpc_overrides={"cloturer_periode": _refus(code, detail)})
    reponse = client_admin.put(f"{URL}/cloture", json={"close": True})
    assert reponse.status_code == statut and detail not in reponse.text


def test_reglages(client_admin: TestClient) -> None:
    fake = _installer(client_admin, rpc_overrides={"regler_bulletins": None})
    reglages = {"entete": "BP 1", "tableau_honneur": 12, "encouragements": 13, "felicitations": 14, "passage": 10}
    url = f"/etablissements/{T}/reglages-bulletins"
    assert client_admin.put(url, json=reglages).status_code == 204
    assert fake.rpc_calls[0][1]["p_tableau_honneur"] == 12 and fake.rpc_calls[0][1]["p_entete"] == "BP 1"
    assert client_admin.put(url, json=reglages | {"passage": 21}).status_code == 422


def test_mes_bulletins(client_admin: TestClient) -> None:
    publie = {"id": I, "publie_le": "2027-01-10T08:00:00Z", "contenu": CONTENU}
    fake = _installer(client_admin, rpc_overrides={"mes_bulletins": [publie]})
    assert client_admin.get("/mes-bulletins").json()[0]["contenu"]["eleve"]["prenom"] == "Ama"
    client_admin.get("/mes-bulletins", params={"eleve_id": I})
    assert [appel[1]["p_eleve_id"] for appel in fake.rpc_calls] == [None, I]


def test_referentiel_verrouille_explique() -> None:
    """Un coefficient d'une période close : le refus dit quoi faire."""
    from fastapi import HTTPException

    from app.routers.classe import _traduire_erreur_supabase

    refus = UpstreamError(
        "refus", details={"status_code": 409, "upstream_code": "PT409", "upstream_details": "referentiel_verrouille"}
    )
    with pytest.raises(HTTPException) as exc:
        _traduire_erreur_supabase(refus, forbidden_msg="", not_found_msg="")
    assert exc.value.status_code == 409 and "rouvrir la période" in exc.value.detail
