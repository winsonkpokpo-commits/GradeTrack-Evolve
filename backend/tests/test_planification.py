"""Tests des disponibilités, plans et séances d'étude."""
from __future__ import annotations

from datetime import date, timedelta

from fastapi.testclient import TestClient

from app.dependencies.auth import get_data_client
from tests.conftest import ELEVE_A_ID, ELEVE_B_ID, ELEVES, FakeSupabaseClient

PLAN_A_ID = "aaaaaaaa-aaaa-aaaa-aaaa-000000000101"
PLAN_B_ID = "bbbbbbbb-bbbb-bbbb-bbbb-000000000101"


def _client_db_isole(client: TestClient) -> FakeSupabaseClient:
    database = FakeSupabaseClient(
        {
            "eleve": [dict(ligne) for ligne in ELEVES],
            "disponibilite_eleve": [],
            "plan_etude": [],
            "seance_etude": [],
        }
    )
    client.app.dependency_overrides[get_data_client] = lambda: database
    return database


def _prochaine_date_jour_iso(jour: int) -> date:
    aujourd_hui = date.today()
    decalage = (jour - aujourd_hui.isoweekday()) % 7
    return aujourd_hui + timedelta(days=decalage)


def _creer_plan(database: FakeSupabaseClient, *, eleve_id: str = ELEVE_A_ID) -> None:
    database.insert_one(
        "plan_etude",
        {
            "id": PLAN_A_ID if eleve_id == ELEVE_A_ID else PLAN_B_ID,
            "eleve_id": eleve_id,
            "titre": "Révisions",
            "type_periode": "hebdomadaire",
            "date_debut": date.today().isoformat(),
            "date_fin": None,
            "contenu": None,
            "statut": "actif",
        },
    )


def _ajouter_disponibilite(
    database: FakeSupabaseClient,
    *,
    jour: int,
    debut: str = "16:00:00",
    fin: str = "18:00:00",
) -> None:
    database.insert_one(
        "disponibilite_eleve",
        {
            "eleve_id": ELEVE_A_ID,
            "type_recurrence": "hebdomadaire",
            "jour_semaine": jour,
            "date_disponible": None,
            "heure_debut": debut,
            "heure_fin": fin,
        },
    )


def test_creation_de_plan_personnel(client_eleve_a: TestClient) -> None:
    database = _client_db_isole(client_eleve_a)
    response = client_eleve_a.post(
        "/plans-etude",
        json={
            "titre": "  Révisions du soir ",
            "type_periode": "hebdomadaire",
            "date_debut": date.today().isoformat(),
        },
    )

    assert response.status_code == 201
    assert response.json()["titre"] == "Révisions du soir"
    assert response.json()["eleve_id"] == ELEVE_A_ID
    assert response.json()["statut"] == "actif"
    assert database.select_one("plan_etude", filters={"id": response.json()["id"]})


def test_disponibilite_ponctuelle_et_recurrente_sont_acceptees(
    client_eleve_a: TestClient,
) -> None:
    _client_db_isole(client_eleve_a)
    date_cible = _prochaine_date_jour_iso(3)

    recurrente = client_eleve_a.post(
        "/disponibilites",
        json={
            "type_recurrence": "hebdomadaire",
            "jour_semaine": 3,
            "heure_debut": "16:00",
            "heure_fin": "18:00",
        },
    )
    ponctuelle = client_eleve_a.post(
        "/disponibilites",
        json={
            "type_recurrence": "ponctuelle",
            "date_disponible": date_cible.isoformat(),
            "heure_debut": "09:00",
            "heure_fin": "11:00",
        },
    )

    assert recurrente.status_code == 201
    assert recurrente.json()["jour_semaine"] == 3
    assert ponctuelle.status_code == 201
    assert ponctuelle.json()["date_disponible"] == date_cible.isoformat()


def test_disponibilite_rejette_les_champs_incompatibles(
    client_eleve_a: TestClient,
) -> None:
    _client_db_isole(client_eleve_a)
    response = client_eleve_a.post(
        "/disponibilites",
        json={
            "type_recurrence": "hebdomadaire",
            "jour_semaine": 1,
            "date_disponible": date.today().isoformat(),
            "heure_debut": "16:00",
            "heure_fin": "18:00",
        },
    )

    assert response.status_code == 422


def test_disponibilite_rejette_un_chevauchement(client_eleve_a: TestClient) -> None:
    database = _client_db_isole(client_eleve_a)
    _ajouter_disponibilite(database, jour=2)

    response = client_eleve_a.post(
        "/disponibilites",
        json={
            "type_recurrence": "hebdomadaire",
            "jour_semaine": 2,
            "heure_debut": "17:00",
            "heure_fin": "19:00",
        },
    )

    assert response.status_code == 409


def test_seance_dans_un_creneau_recurrent_est_acceptee(
    client_eleve_a: TestClient,
) -> None:
    database = _client_db_isole(client_eleve_a)
    jour = date.today().isoweekday()
    _creer_plan(database)
    _ajouter_disponibilite(database, jour=jour)

    response = client_eleve_a.post(
        f"/plans-etude/{PLAN_A_ID}/seances",
        json={
            "titre": "Exercices",
            "date_session": date.today().isoformat(),
            "heure_debut": "16:30",
            "heure_fin": "17:15",
        },
    )

    assert response.status_code == 201
    assert response.json()["plan_etude_id"] == PLAN_A_ID
    assert response.json()["statut"] == "prevue"


def test_seance_dans_un_creneau_ponctuel_est_acceptee(
    client_eleve_a: TestClient,
) -> None:
    database = _client_db_isole(client_eleve_a)
    _creer_plan(database)
    database.insert_one(
        "disponibilite_eleve",
        {
            "eleve_id": ELEVE_A_ID,
            "type_recurrence": "ponctuelle",
            "jour_semaine": None,
            "date_disponible": date.today().isoformat(),
            "heure_debut": "09:00:00",
            "heure_fin": "11:00:00",
        },
    )

    response = client_eleve_a.post(
        f"/plans-etude/{PLAN_A_ID}/seances",
        json={
            "titre": "Révision spéciale",
            "date_session": date.today().isoformat(),
            "heure_debut": "09:30",
            "heure_fin": "10:30",
        },
    )

    assert response.status_code == 201
    assert response.json()["date_session"] == date.today().isoformat()


def test_seance_hors_disponibilite_est_rejetee(client_eleve_a: TestClient) -> None:
    database = _client_db_isole(client_eleve_a)
    _creer_plan(database)
    _ajouter_disponibilite(database, jour=date.today().isoweekday())

    response = client_eleve_a.post(
        f"/plans-etude/{PLAN_A_ID}/seances",
        json={
            "titre": "Exercices",
            "date_session": date.today().isoformat(),
            "heure_debut": "18:00",
            "heure_fin": "19:00",
        },
    )

    assert response.status_code == 422


def test_seances_chevauchantes_sont_rejetees(client_eleve_a: TestClient) -> None:
    database = _client_db_isole(client_eleve_a)
    _creer_plan(database)
    _ajouter_disponibilite(database, jour=date.today().isoweekday())
    premiere = client_eleve_a.post(
        f"/plans-etude/{PLAN_A_ID}/seances",
        json={
            "titre": "Mathématiques",
            "date_session": date.today().isoformat(),
            "heure_debut": "16:00",
            "heure_fin": "17:00",
        },
    )
    assert premiere.status_code == 201

    response = client_eleve_a.post(
        f"/plans-etude/{PLAN_A_ID}/seances",
        json={
            "titre": "Français",
            "date_session": date.today().isoformat(),
            "heure_debut": "16:30",
            "heure_fin": "17:30",
        },
    )

    assert response.status_code == 409


def test_un_eleve_ne_peut_pas_lire_le_plan_d_un_autre(
    client_eleve_a: TestClient,
) -> None:
    database = _client_db_isole(client_eleve_a)
    _creer_plan(database, eleve_id=ELEVE_B_ID)

    response = client_eleve_a.get(f"/plans-etude/{PLAN_B_ID}/seances")

    assert response.status_code == 404


def test_statut_de_seance_peut_etre_mis_a_jour(client_eleve_a: TestClient) -> None:
    database = _client_db_isole(client_eleve_a)
    _creer_plan(database)
    seance_id = "cccccccc-cccc-cccc-cccc-000000000101"
    database.insert_one(
        "seance_etude",
        {
            "id": seance_id,
            "plan_etude_id": PLAN_A_ID,
            "titre": "Lecture",
            "objectif": None,
            "date_session": date.today().isoformat(),
            "heure_debut": "16:00:00",
            "heure_fin": "17:00:00",
            "statut": "prevue",
        },
    )

    response = client_eleve_a.patch(
        f"/plans-etude/{PLAN_A_ID}/seances/{seance_id}",
        json={"statut": "terminee"},
    )

    assert response.status_code == 200
    assert response.json()["statut"] == "terminee"
