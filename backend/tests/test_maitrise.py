"""Maîtrise par matière et objectifs de moyenne (AI-5)."""
from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any

from fastapi.testclient import TestClient

from app.dependencies.auth import get_data_client
from app.services.maitrise import (
    coefficient_habituel,
    construire_maitrise,
    date_benin,
    note_necessaire,
)
from tests.conftest import (
    ELEVE_A_ID,
    ELEVE_B_ID,
    ELEVES,
    MATIERE_FRA_ID,
    MATIERE_MATHS_ID,
    MATIERES,
    FakeSupabaseClient,
)

CARNET_MATHS = "c4100000-0000-4000-8000-000000000001"
CARNET_LIBRE = "c4100000-0000-4000-8000-000000000002"
CARNET_B = "c4100000-0000-4000-8000-00000000000b"
INCONNUE = "66666666-6666-6666-6666-0000000000ff"


def _n(valeur: float, coefficient: float) -> dict[str, Any]:
    return {"valeur": valeur, "coefficient": coefficient}


# --- Calculs ----------------------------------------------------------------

def test_note_necessaire_arrondie_au_demi_point() -> None:
    # 10 (coef 1) et 12 (coef 2) : 34 points / 3. Objectif 12 avec un devoir coef 2 :
    # (12 × 5 − 34) / 2 = 13.
    assert note_necessaire([_n(10, 1), _n(12, 2)], 12, 2) == 13
    # (11 × 2 − 10) / 1 = 12 ; (11.2 × 2 − 10) = 12.4 → 12.5.
    assert note_necessaire([_n(10, 1)], 11.2, 1) == 12.5
    # Sans note, la note nécessaire est l'objectif.
    assert note_necessaire([], 14, 1) == 14


def test_note_necessaire_hors_de_portee_ou_deja_assuree() -> None:
    assert note_necessaire([_n(4, 3)], 15, 1) > 20
    assert note_necessaire([_n(18, 3)], 10, 1) <= 0


def test_coefficient_habituel() -> None:
    assert coefficient_habituel([]) == 1
    assert coefficient_habituel([_n(10, 2), _n(10, 2), _n(10, 1)]) == 2
    # À égalité, le plus petit.
    assert coefficient_habituel([_n(10, 3), _n(10, 1)]) == 1


def test_date_benin_bascule_a_23h_utc() -> None:
    assert date_benin(datetime(2026, 12, 21, 22, 59, tzinfo=timezone.utc)) == date(2026, 12, 21)
    assert date_benin(datetime(2026, 12, 21, 23, 0, tzinfo=timezone.utc)) == date(2026, 12, 22)


def test_construire_maitrise_compte_fiches_quiz_et_trie() -> None:
    lignes = construire_maitrise(
        matieres=MATIERES,
        notes=[
            {"matiere_id": MATIERE_MATHS_ID, "valeur": 9, "coefficient": 2},
            {"matiere_id": MATIERE_FRA_ID, "valeur": 15, "coefficient": 1},
        ],
        objectifs=[{"matiere_id": MATIERE_MATHS_ID, "moyenne_visee": 12}],
        carnets=[
            {"id": CARNET_MATHS, "titre": "Algèbre", "matiere_id": MATIERE_MATHS_ID},
            {"id": CARNET_LIBRE, "titre": "Sans matière", "matiere_id": None},
        ],
        fiches=[
            {"carnet_id": CARNET_MATHS, "boite": 4, "prochaine_revision": "2026-12-30"},
            {"carnet_id": CARNET_MATHS, "boite": 1, "prochaine_revision": "2026-12-22"},
            {"carnet_id": CARNET_MATHS, "boite": 2, "prochaine_revision": "2026-12-10"},
            {"carnet_id": CARNET_LIBRE, "boite": 5, "prochaine_revision": "2026-12-01"},
        ],
        tentatives=[
            {"carnet_id": CARNET_MATHS, "nb_questions": 5, "nb_correctes": 2, "created_at": "2026-12-01T10:00:00Z"},
            {"carnet_id": CARNET_MATHS, "nb_questions": 4, "nb_correctes": 3, "created_at": "2026-12-20T10:00:00Z"},
        ],
        aujourd_hui=date(2026, 12, 22),
    )

    assert [l["matiere_nom"] for l in lignes] == ["Mathématiques", "Français"]
    maths = lignes[0]
    assert maths["moyenne"] == 9
    assert maths["coefficient_prochain"] == 2
    assert maths["note_necessaire"] == 15  # (12 × 4 − 18) / 2
    assert maths["objectif_atteint"] is False
    assert (maths["fiches_total"], maths["fiches_maitrisees"], maths["fiches_a_reviser"]) == (3, 1, 2)
    assert maths["dernier_quiz"] == {"nb_correctes": 3, "nb_questions": 4}
    assert maths["carnets"] == [{"id": CARNET_MATHS, "titre": "Algèbre"}]
    francais = lignes[1]
    assert francais["objectif"] is None and francais["note_necessaire"] is None
    assert francais["fiches_total"] == 0 and francais["carnets"] == []


# --- Endpoints --------------------------------------------------------------

def _base() -> FakeSupabaseClient:
    return FakeSupabaseClient(
        {
            "eleve": [dict(l) for l in ELEVES],
            "matiere": [dict(m) for m in MATIERES],
            "note": [
                {"eleve_id": ELEVE_A_ID, "matiere_id": MATIERE_MATHS_ID, "valeur": 10, "coefficient": 1},
                {"eleve_id": ELEVE_B_ID, "matiere_id": MATIERE_FRA_ID, "valeur": 3, "coefficient": 1},
            ],
            "objectif_matiere": [
                {"eleve_id": ELEVE_B_ID, "matiere_id": MATIERE_FRA_ID, "moyenne_visee": 18},
            ],
            "carnet": [
                {"id": CARNET_MATHS, "eleve_id": ELEVE_A_ID, "titre": "Algèbre", "matiere_id": MATIERE_MATHS_ID},
                {"id": CARNET_B, "eleve_id": ELEVE_B_ID, "titre": "B", "matiere_id": MATIERE_FRA_ID},
            ],
            "fiche": [
                {"carnet_id": CARNET_MATHS, "eleve_id": ELEVE_A_ID, "boite": 5, "prochaine_revision": "2099-01-01"},
                {"carnet_id": CARNET_B, "eleve_id": ELEVE_B_ID, "boite": 1, "prochaine_revision": "2000-01-01"},
            ],
            "tentative_quiz": [],
        }
    )


def _brancher(client: TestClient, base: FakeSupabaseClient) -> TestClient:
    client.app.dependency_overrides[get_data_client] = lambda: base
    return client


def test_get_maitrise_ne_montre_que_les_donnees_de_l_eleve(client_eleve_a: TestClient) -> None:
    client = _brancher(client_eleve_a, _base())

    reponse = client.get("/maitrise")

    assert reponse.status_code == 200, reponse.text
    corps = reponse.json()
    assert [l["matiere_id"] for l in corps] == [MATIERE_MATHS_ID]
    assert corps[0]["moyenne"] == 10
    assert corps[0]["fiches_maitrisees"] == 1 and corps[0]["fiches_a_reviser"] == 0
    assert corps[0]["objectif"] is None


def test_put_objectif_cree_puis_modifie(client_eleve_a: TestClient) -> None:
    base = _base()
    client = _brancher(client_eleve_a, base)

    premiere = client.put(f"/objectifs/{MATIERE_MATHS_ID}", json={"moyenne_visee": 12})
    seconde = client.put(f"/objectifs/{MATIERE_MATHS_ID}", json={"moyenne_visee": 13.5})

    assert premiere.status_code == 200 and seconde.status_code == 200
    assert seconde.json() == {"matiere_id": MATIERE_MATHS_ID, "moyenne_visee": 13.5}
    a = [o for o in base._tables["objectif_matiere"] if o["eleve_id"] == ELEVE_A_ID]
    assert [o["moyenne_visee"] for o in a] == [13.5]
    maths = client.get("/maitrise").json()[0]
    assert maths["objectif"] == 13.5
    assert maths["note_necessaire"] == 17  # (13.5 × 2 − 10) / 1


def test_put_objectif_refuse_hors_bareme_et_matiere_inconnue(client_eleve_a: TestClient) -> None:
    client = _brancher(client_eleve_a, _base())

    assert client.put(f"/objectifs/{MATIERE_MATHS_ID}", json={"moyenne_visee": 21}).status_code == 422
    assert client.put(f"/objectifs/{MATIERE_MATHS_ID}", json={"moyenne_visee": -1}).status_code == 422
    assert client.put(f"/objectifs/{MATIERE_MATHS_ID}", json={"moyenne_visee": 12, "x": 1}).status_code == 422
    assert client.put(f"/objectifs/{INCONNUE}", json={"moyenne_visee": 12}).status_code == 404


def test_delete_objectif_ne_touche_que_le_sien(client_eleve_a: TestClient) -> None:
    base = _base()
    client = _brancher(client_eleve_a, base)
    client.put(f"/objectifs/{MATIERE_FRA_ID}", json={"moyenne_visee": 11})

    reponse = client.delete(f"/objectifs/{MATIERE_FRA_ID}")

    assert reponse.status_code == 204
    restants = base._tables["objectif_matiere"]
    assert restants == [{"eleve_id": ELEVE_B_ID, "matiere_id": MATIERE_FRA_ID, "moyenne_visee": 18}]
