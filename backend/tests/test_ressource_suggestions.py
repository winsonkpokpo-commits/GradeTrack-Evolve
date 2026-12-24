"""Catalogue classé par matière et niveau (0027) et suggestions par matière."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.dependencies.auth import get_data_client
from app.services.ressource import code_matiere, niveau_canonique
from tests.conftest import ELEVE_A_ID, ELEVE_B_ID, UTILISATEUR_A, UTILISATEUR_B, FakeSupabaseClient

MAT_ID = "a2700000-0000-4000-8000-000000000001"
FRA_ID = "a2700000-0000-4000-8000-000000000002"
PCT_PERSO_ID = "a2700000-0000-4000-8000-000000000003"

R_MATHS_COLLEGE = "f2700000-0000-4000-8000-000000000001"
R_MATHS_LYCEE = "f2700000-0000-4000-8000-000000000002"
R_MATHS_REJETEE = "f2700000-0000-4000-8000-000000000003"
R_PCT = "f2700000-0000-4000-8000-000000000004"
R_FRA = "f2700000-0000-4000-8000-000000000005"
R_MATHS_UTILE = "f2700000-0000-4000-8000-000000000006"


def _ressource(id_: str, titre: str, matieres: list[str], niveaux: list[str]) -> dict:
    return {
        "id": id_,
        "titre": titre,
        "url": f"https://example.org/{id_[-1]}",
        "categorie": "Cours",
        "description": None,
        "matiere_id": None,
        "tags": [],
        "matieres": matieres,
        "niveaux": niveaux,
    }


def _note(eleve_id: str, matiere_id: str, valeur: float, coefficient: float = 1.0) -> dict:
    return {
        "eleve_id": eleve_id,
        "matiere_id": matiere_id,
        "valeur": valeur,
        "coefficient": coefficient,
    }


def _base(client: TestClient, *, niveau_a: str | None = "3ème", notes: list[dict] | None = None) -> None:
    database = FakeSupabaseClient(
        {
            "eleve": [
                {"id": ELEVE_A_ID, "utilisateur_id": UTILISATEUR_A, "classe_id": None, "niveau": niveau_a},
                {"id": ELEVE_B_ID, "utilisateur_id": UTILISATEUR_B, "classe_id": None, "niveau": "Tle"},
            ],
            "matiere": [
                {"id": MAT_ID, "nom": "Mathématiques", "code": "MAT"},
                {"id": FRA_ID, "nom": "Français", "code": "FRA"},
                # Matière personnelle saisie librement par l'élève : pas de code.
                {"id": PCT_PERSO_ID, "nom": "PCT", "code": None, "eleve_id": ELEVE_A_ID},
            ],
            "ressource": [
                _ressource(R_MATHS_COLLEGE, "B Maths collège", ["MAT"], ["6e", "5e", "4e", "3e"]),
                _ressource(R_MATHS_LYCEE, "A Maths lycée", ["MAT"], ["2nde", "1ere", "Tle"]),
                _ressource(R_MATHS_REJETEE, "C Maths jugée inutile", ["MAT"], []),
                _ressource(R_MATHS_UTILE, "D Maths jugée utile", ["MAT"], ["3e"]),
                _ressource(R_PCT, "Simulations PCT", ["PHC"], []),
                _ressource(R_FRA, "Conjugaison", ["FRA"], []),
            ],
            "feedback_ressource": [
                {"id": "f2710000-0000-4000-8000-000000000001", "eleve_id": ELEVE_A_ID,
                 "ressource_id": R_MATHS_REJETEE, "utile": False},
                {"id": "f2710000-0000-4000-8000-000000000002", "eleve_id": ELEVE_A_ID,
                 "ressource_id": R_MATHS_UTILE, "utile": True},
            ],
            "note": notes if notes is not None else [
                _note(ELEVE_A_ID, MAT_ID, 8.0),
                _note(ELEVE_A_ID, PCT_PERSO_ID, 6.0),
                _note(ELEVE_A_ID, PCT_PERSO_ID, 8.0),
                _note(ELEVE_A_ID, FRA_ID, 14.0),
                # Note d'un autre élève : ne doit jamais compter.
                _note(ELEVE_B_ID, FRA_ID, 2.0),
            ],
        }
    )
    client.app.dependency_overrides[get_data_client] = lambda: database


def test_niveaux_et_matieres_libres_sont_reconnus() -> None:
    assert niveau_canonique("3ème") == "3e"
    assert niveau_canonique("1ère") == "1ere"
    assert niveau_canonique("Terminale D") == "Tle"
    assert niveau_canonique("Seconde C") == "2nde"
    assert niveau_canonique("CM2") is None
    assert niveau_canonique(None) is None
    assert code_matiere({"nom": "PCT", "code": None}, {}) == "PHC"
    assert code_matiere({"nom": "Histoire-Géo", "code": None}, {}) == "HGE"
    assert code_matiere({"nom": "Mathématiques", "code": None}, {"mathematiques": "MAT"}) == "MAT"
    assert code_matiere({"nom": "Couture", "code": None}, {}) is None


def test_catalogue_filtre_par_matiere_et_niveau(client_eleve_a: TestClient) -> None:
    _base(client_eleve_a)

    reponse = client_eleve_a.get("/ressources", params={"matiere": "MAT", "niveau": "Terminale"})

    assert reponse.status_code == 200
    ids = {ligne["id"] for ligne in reponse.json()}
    # Lycée + ressource sans niveau ; jamais le collège ni une autre matière.
    assert ids == {R_MATHS_LYCEE, R_MATHS_REJETEE}
    assert reponse.json()[0]["niveaux"] == ["2nde", "1ere", "Tle"]


def test_catalogue_refuse_un_niveau_inconnu(client_eleve_a: TestClient) -> None:
    _base(client_eleve_a)

    assert client_eleve_a.get("/ressources", params={"niveau": "CM2"}).status_code == 422
    assert client_eleve_a.get("/ressources", params={"matiere": "M;AT"}).status_code == 422


def test_suggestions_pour_toutes_les_matieres_la_plus_faible_d_abord(client_eleve_a: TestClient) -> None:
    _base(client_eleve_a)

    reponse = client_eleve_a.get("/ressources/suggestions")

    assert reponse.status_code == 200
    suggestions = reponse.json()
    # La plus faible d'abord (PCT 7/20), Maths (8/20), puis Français (14/20) : on progresse à tout niveau.
    assert [s["code"] for s in suggestions] == ["PHC", "MAT", "FRA"]
    assert suggestions[0]["matiere_nom"] == "PCT"
    assert suggestions[0]["moyenne"] == 7.0
    assert [r["id"] for r in suggestions[0]["ressources"]] == [R_PCT]
    # Maths en 3e : la ressource jugée utile d'abord, jamais celle jugée inutile
    # ni celle du lycée.
    assert [r["id"] for r in suggestions[1]["ressources"]] == [R_MATHS_UTILE, R_MATHS_COLLEGE]


def test_suggestions_sans_niveau_connu_gardent_tous_les_niveaux(client_eleve_a: TestClient) -> None:
    _base(client_eleve_a, niveau_a=None)

    suggestions = client_eleve_a.get("/ressources/suggestions").json()

    maths = next(s for s in suggestions if s["code"] == "MAT")
    assert [r["id"] for r in maths["ressources"]] == [R_MATHS_UTILE, R_MATHS_LYCEE, R_MATHS_COLLEGE]


def test_suggestions_vides_sans_note(client_eleve_a: TestClient) -> None:
    _base(client_eleve_a, notes=[])

    reponse = client_eleve_a.get("/ressources/suggestions")

    assert reponse.status_code == 200
    assert reponse.json() == []


def test_suggestions_ne_lisent_que_les_notes_de_l_eleve(client_eleve_b: TestClient) -> None:
    _base(client_eleve_b, notes=[_note(ELEVE_A_ID, MAT_ID, 2.0)])

    assert client_eleve_b.get("/ressources/suggestions").json() == []


def test_suggestions_sans_jeton_interdites(app_anonyme: TestClient) -> None:
    assert app_anonyme.get("/ressources/suggestions").status_code == 401
