"""E1 : profil d'établissement béninois, série et référentiel prérempli."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from app.services.modeles_referentiel import modele_pour, normaliser_niveau
from tests.conftest import CLASSE_A, ETABLISSEMENT
from tests.test_phase7_professeur import _installer

CATALOGUE = [
    {"id": f"77777777-0000-4000-8000-0000000000{i:02d}", "nom": nom, "code": code, "eleve_id": None}
    for i, (code, nom) in enumerate(
        [
            ("FRA", "Français"), ("ANG", "Anglais"), ("EFS", "Économie familiale et sociale"),
            ("HGE", "Histoire-Géographie"), ("PHI", "Philosophie"), ("MAT", "Mathématiques"),
            ("PHC", "Physique, Chimie et Technologie"), ("SVT", "SVT"),
            ("EPS", "EPS"), ("CON", "Conduite"),
        ],
        start=1,
    )
] + [
    # Matière personnelle d'un élève portant un code : jamais reprise.
    {"id": "77777777-0000-4000-8000-000000000099", "nom": "Perso", "code": "MAT", "eleve_id": "x"},
]


def _coefficients(fake) -> dict[str, float]:
    codes = {m["id"]: m["code"] for m in CATALOGUE}
    return {
        codes[str(l["matiere_id"])]: float(l["coefficient"])
        for l in fake._tables["maquette_pedagogique"]
        if str(l["classe_id"]) != CLASSE_A
    }


def test_niveaux_ecrits_de_plusieurs_facons() -> None:
    assert normaliser_niveau("3ème") == "3e"
    assert normaliser_niveau(" Seconde ") == "2nde"
    assert normaliser_niveau("1ère") == "1re"
    assert normaliser_niveau("Terminale") == "Tle"
    assert normaliser_niveau("CM2") is None


def test_modeles_suivent_les_bulletins_reels() -> None:
    seconde_c, source = modele_pour("2nde", "C")
    assert source is True
    assert dict(seconde_c) == {
        "FRA": 1, "ANG": 2, "EFS": 1, "HGE": 1, "PHI": 2, "MAT": 3,
        "PHC": 3, "SVT": 3, "EPS": 1, "CON": 1,
    }
    assert sum(c for _, c in seconde_c) == 18  # total du bulletin de 2nde C
    serie_d, _ = modele_pour("Tle", "d")
    assert sum(c for _, c in serie_d) == 24  # total du bulletin de 1re D
    assert dict(modele_pour("1re", "C")[0])["MAT"] == 6
    assert all(c == 1 for _, c in modele_pour("6ème", None)[0])
    generique, source = modele_pour("2nde", "B")
    assert source is False and ("SES", 2) in generique
    assert modele_pour("CM2", None) == ((), False)


def test_creer_une_classe_preremplit_son_referentiel(client_admin: TestClient) -> None:
    fake = _installer(client_admin, {"matiere": [dict(m) for m in CATALOGUE]})
    reponse = client_admin.post(
        "/classes",
        json={"etablissement_id": ETABLISSEMENT, "nom": "2nde C1", "niveau": "2nde", "serie": "C"},
    )
    assert reponse.status_code == 201
    corps = reponse.json()
    assert corps["serie"] == "C"
    assert corps["referentiel_prerempli"] == 10
    coefficients = _coefficients(fake)
    assert coefficients["MAT"] == 3 and coefficients["FRA"] == 1 and coefficients["CON"] == 1


def test_creer_une_classe_sans_modele(client_admin: TestClient) -> None:
    fake = _installer(client_admin, {"matiere": [dict(m) for m in CATALOGUE]})
    reponse = client_admin.post(
        "/classes",
        json={
            "etablissement_id": ETABLISSEMENT, "nom": "Tle D", "niveau": "Tle",
            "serie": "D", "appliquer_modele": False,
        },
    )
    assert reponse.status_code == 201
    assert reponse.json()["referentiel_prerempli"] == 0
    assert _coefficients(fake) == {}


def test_un_refus_de_la_base_ne_bloque_pas_la_classe(client_admin: TestClient) -> None:
    fake = _installer(client_admin, {"matiere": [dict(m) for m in CATALOGUE]})

    def refus(table: str, payloads: list) -> list:
        raise UpstreamError("refus", details={"status_code": 403})

    fake.insert_many = refus  # type: ignore[method-assign]
    reponse = client_admin.post(
        "/classes",
        json={"etablissement_id": ETABLISSEMENT, "nom": "1re D", "niveau": "1re", "serie": "D"},
    )
    assert reponse.status_code == 201
    assert reponse.json()["referentiel_prerempli"] == 0


def test_preremplir_une_classe_existante(client_admin: TestClient) -> None:
    # La classe A a déjà une matière : refus, pour ne rien écraser.
    _installer(client_admin, {"matiere": [dict(m) for m in CATALOGUE]})
    assert client_admin.post(f"/classes/{CLASSE_A}/maquette/modele").status_code == 409

    fake = _installer(
        client_admin,
        {"matiere": [dict(m) for m in CATALOGUE], "maquette_pedagogique": []},
    )
    fake._tables["classe"][0].update({"niveau": "1re", "serie": "D"})
    reponse = client_admin.post(f"/classes/{CLASSE_A}/maquette/modele")
    assert reponse.status_code == 200
    noms = {item["matiere_nom"]: item["coefficient"] for item in reponse.json()}
    assert noms["SVT"] == 5 and noms["Mathématiques"] == 4


def test_preremplir_sans_modele_connu(client_admin: TestClient) -> None:
    fake = _installer(
        client_admin,
        {"matiere": [dict(m) for m in CATALOGUE], "maquette_pedagogique": []},
    )
    fake._tables["classe"][0].update({"niveau": "BTS 1"})
    assert client_admin.post(f"/classes/{CLASSE_A}/maquette/modele").status_code == 422


def test_modifier_le_profil(client_admin: TestClient) -> None:
    profil = {
        "id": ETABLISSEMENT, "nom": "CPEG Test", "ville": "Abomey-Calavi",
        "type_etablissement": "college_prive", "pays": "Bénin",
        "departement": "Atlantique", "commune": "Abomey-Calavi", "calendrier": "trimestre",
    }
    fake = _installer(
        client_admin,
        rpc_overrides={"modifier_profil_etablissement": None, "lister_etablissements_admin": [profil]},
    )
    reponse = client_admin.put(
        f"/classes/establishments/{ETABLISSEMENT}/profil",
        json={
            "nom": " CPEG Test ", "ville": "Abomey-Calavi", "type_etablissement": "college_prive",
            "departement": "Atlantique", "commune": "Abomey-Calavi", "calendrier": "trimestre",
        },
    )
    assert reponse.status_code == 200
    assert reponse.json()["calendrier"] == "trimestre"
    nom, parametres = fake.rpc_calls[0]
    assert nom == "modifier_profil_etablissement"
    assert parametres["p_nom"] == "CPEG Test"


def test_modifier_le_profil_refuse(client_admin: TestClient) -> None:
    _installer(
        client_admin,
        rpc_overrides={
            "modifier_profil_etablissement": UpstreamError("refus", details={"status_code": 403}),
        },
    )
    reponse = client_admin.put(
        f"/classes/establishments/{ETABLISSEMENT}/profil",
        json={"nom": "X Y", "ville": "Cotonou", "type_etablissement": "lycee", "calendrier": "semestre"},
    )
    assert reponse.status_code == 403
    invalide = client_admin.put(
        f"/classes/establishments/{ETABLISSEMENT}/profil",
        json={"nom": "X Y", "ville": "Cotonou", "type_etablissement": "lycee", "calendrier": "annuel"},
    )
    assert invalide.status_code == 422
