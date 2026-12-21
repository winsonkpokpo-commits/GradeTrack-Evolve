"""Tests des endpoints Phase 7 : classes gérées, maquette, EDT officiel et notes officielles."""
from __future__ import annotations

from uuid import UUID

from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from app.dependencies.auth import get_data_client
from tests.conftest import (
    CLASSE_A,
    ELEVE_A_ID,
    ETABLISSEMENT,
    MATIERE_MATHS_ID,
    MATIERES,
    TRIMESTRE_A1_ID,
    TRIMESTRES,
    UTILISATEUR_A,
    UTILISATEUR_ADMIN,
    FakeSupabaseClient,
)

INSCRIPTION_ID = "11111111-2222-3333-4444-555555555555"
LIAISON_ID = "22222222-2222-3333-4444-555555555555"
MAQUETTE_ID = "33333333-2222-3333-4444-555555555555"
EDT_ID = "44444444-2222-3333-4444-555555555555"
NOTE_OFF_ID = "55555555-2222-3333-4444-555555555555"
PROF_ID = "66666666-2222-3333-4444-555555555555"


class _FakePhase7Client(FakeSupabaseClient):
    def __init__(
        self,
        tables: dict[str, list[dict[str, object]]],
        *,
        can_manage: bool = True,
        rpc_overrides: dict[str, object] | None = None,
        insert_error: UpstreamError | None = None,
    ) -> None:
        super().__init__(tables)  # type: ignore[arg-type]
        self.can_manage = can_manage
        self.rpc_overrides = rpc_overrides or {}
        self.insert_error = insert_error
        self.rpc_calls: list[tuple[str, dict[str, object]]] = []

    def insert_one(self, table: str, payload: dict[str, object]) -> dict[str, object]:
        if self.insert_error is not None:
            raise self.insert_error
        return super().insert_one(table, dict(payload))

    def rpc(self, function_name: str, payload: dict[str, object]) -> object:
        self.rpc_calls.append((function_name, payload))
        if function_name == "can_manage_class":
            return self.can_manage
        if function_name in self.rpc_overrides:
            val = self.rpc_overrides[function_name]
            if isinstance(val, UpstreamError):
                raise val
            return val
        return []


def _installer(
    client: TestClient,
    tables: dict[str, list[dict[str, object]]] | None = None,
    *,
    can_manage: bool = True,
    rpc_overrides: dict[str, object] | None = None,
    insert_error: UpstreamError | None = None,
) -> _FakePhase7Client:
    base_tables: dict[str, list[dict[str, object]]] = {
        "classe": [
            {
                "id": CLASSE_A,
                "etablissement_id": ETABLISSEMENT,
                "nom": "3ème A",
                "niveau": "3ème",
                "annee_scolaire": "2026-2027",
            }
        ],
        "matiere": [dict(m) for m in MATIERES],
        "trimestre": [dict(t) for t in TRIMESTRES],
        "eleve": [{"id": ELEVE_A_ID, "utilisateur_id": UTILISATEUR_A}],
        "liaison_eleve_etablissement": [
            {
                "id": LIAISON_ID,
                "etablissement_id": ETABLISSEMENT,
                "eleve_id": ELEVE_A_ID,
                "statut": "actif",
            }
        ],
        "inscription_eleve_classe": [
            {
                "id": INSCRIPTION_ID,
                "liaison_id": LIAISON_ID,
                "classe_id": CLASSE_A,
                "statut": "actif",
            }
        ],
        "maquette_pedagogique": [
            {
                "id": MAQUETTE_ID,
                "etablissement_id": ETABLISSEMENT,
                "classe_id": CLASSE_A,
                "matiere_id": MATIERE_MATHS_ID,
                "coefficient": 2.0,
                "objectifs": "Algèbre",
                "annee_scolaire": "2026-2027",
            }
        ],
        "emploi_du_temps": [
            {
                "id": EDT_ID,
                "classe_id": CLASSE_A,
                "eleve_id": None,
                "matiere_id": MATIERE_MATHS_ID,
                "jour_semaine": 1,
                "heure_debut": "08:00:00",
                "heure_fin": "09:00:00",
                "salle": "B102",
            }
        ],
        "note": [
            {
                "id": NOTE_OFF_ID,
                "eleve_id": ELEVE_A_ID,
                "inscription_id": INSCRIPTION_ID,
                "matiere_id": MATIERE_MATHS_ID,
                "trimestre_id": TRIMESTRE_A1_ID,
                "valeur": 16.5,
                "coefficient": 2.0,
                "date_evaluation": "2026-10-12",
                "type_evaluation": "devoir",
                "commentaire": "Excellent",
                "saisie_par_utilisateur_id": UTILISATEUR_ADMIN,
            }
        ],
    }
    if tables:
        base_tables.update(tables)
    fake = _FakePhase7Client(
        base_tables,
        can_manage=can_manage,
        rpc_overrides=rpc_overrides,
        insert_error=insert_error,
    )
    client.app.dependency_overrides[get_data_client] = lambda: fake  # type: ignore[attr-defined]
    return fake


def test_lister_etablissements_admin_et_creer_classe(client_admin: TestClient) -> None:
    _installer(
        client_admin,
        rpc_overrides={
            "lister_etablissements_admin": [
                {"id": ETABLISSEMENT, "nom": "Lycée A", "ville": "Paris", "type_etablissement": "lycee"}
            ]
        },
    )

    resp_etabs = client_admin.get("/classes/establishments/admin")
    assert resp_etabs.status_code == 200
    assert resp_etabs.json()[0]["nom"] == "Lycée A"

    resp_create = client_admin.post(
        "/classes",
        json={
            "etablissement_id": ETABLISSEMENT,
            "nom": "2nde B",
            "niveau": "2nde",
            "annee_scolaire": "2026-2027",
        },
    )
    assert resp_create.status_code == 201
    assert resp_create.json()["nom"] == "2nde B"


def test_creer_classe_refuse_non_admin_403(client_eleve_a: TestClient) -> None:
    _installer(
        client_eleve_a,
        insert_error=UpstreamError("refus", details={"status_code": 403}),
    )
    resp = client_eleve_a.post(
        "/classes",
        json={"etablissement_id": ETABLISSEMENT, "nom": "2nde C", "niveau": "2nde"},
    )
    assert resp.status_code == 403


def test_eleves_et_affectation_professeur(client_admin: TestClient) -> None:
    fake = _installer(
        client_admin,
        rpc_overrides={
            "lister_eleves_classe_scolaire": [
                {
                    "inscription_id": INSCRIPTION_ID,
                    "liaison_id": LIAISON_ID,
                    "eleve_id": ELEVE_A_ID,
                    "nom": "Dupont",
                    "prenom": "Claire",
                    "email": "claire@eleve.fr",
                    "date_debut": "2026-09-01",
                }
            ],
            "ajouter_professeur_classe": [
                {"resultat": "affecte", "professeur_id": PROF_ID, "invitation_id": None}
            ],
        },
    )

    eleves = client_admin.get(f"/classes/{CLASSE_A}/eleves")
    assert eleves.status_code == 200
    assert eleves.json()[0]["email"] == "claire@eleve.fr"

    prof = client_admin.post(
        f"/classes/{CLASSE_A}/professeurs",
        json={"email": "  Prof@Ecole.FR ", "specialite": "Maths"},
    )
    assert prof.status_code == 201
    assert prof.json()["resultat"] == "affecte"
    assert UUID(prof.json()["professeur_id"]) == UUID(PROF_ID)
    assert ("ajouter_professeur_classe", {
        "p_classe_id": CLASSE_A,
        "p_email": "prof@ecole.fr",
        "p_specialite": "Maths",
    }) in fake.rpc_calls


def test_maquette_trimestres_et_emploi_du_temps_classe(client_admin: TestClient) -> None:
    _installer(client_admin)

    maq_get = client_admin.get(f"/classes/{CLASSE_A}/maquette")
    assert maq_get.status_code == 200
    assert maq_get.json()[0]["matiere_nom"] == "Mathématiques"

    # Doublon matière -> 409
    maq_dup = client_admin.post(
        f"/classes/{CLASSE_A}/maquette",
        json={"matiere_id": MATIERE_MATHS_ID, "coefficient": 2},
    )
    assert maq_dup.status_code == 409

    # Ajout autre matière -> 201 puis suppression -> 204
    maq_add = client_admin.post(
        f"/classes/{CLASSE_A}/maquette",
        json={"matiere_id": MATIERES[0]["id"], "coefficient": 1.5},
    )
    assert maq_add.status_code == 201
    new_maq_id = maq_add.json()["id"]
    assert client_admin.delete(f"/classes/{CLASSE_A}/maquette/{new_maq_id}").status_code == 204

    # Trimestres classe
    tri_add = client_admin.post(
        f"/classes/{CLASSE_A}/trimestres",
        json={"nom": "Trimestre 3", "date_debut": "2026-03-01", "date_fin": "2026-06-30"},
    )
    assert tri_add.status_code == 201
    assert client_admin.get(f"/classes/{CLASSE_A}/trimestres").status_code == 200
    assert (
        client_admin.delete(f"/classes/{CLASSE_A}/trimestres/{tri_add.json()['id']}").status_code
        == 204
    )

    # Emploi du temps classe
    edt_add = client_admin.post(
        f"/classes/{CLASSE_A}/emploi-du-temps",
        json={
            "matiere_id": MATIERE_MATHS_ID,
            "jour_semaine": 2,
            "heure_debut": "10:00",
            "heure_fin": "11:30",
            "salle": "A1",
        },
    )
    assert edt_add.status_code == 201
    assert len(client_admin.get(f"/classes/{CLASSE_A}/emploi-du-temps").json()) == 2
    assert (
        client_admin.delete(
            f"/classes/{CLASSE_A}/emploi-du-temps/{edt_add.json()['id']}"
        ).status_code
        == 204
    )


def test_notes_officielles_classe_et_provenance_eleve(
    client_admin: TestClient,
    client_eleve_a: TestClient,
) -> None:
    _installer(client_admin)

    notes_get = client_admin.get(f"/classes/{CLASSE_A}/notes")
    assert notes_get.status_code == 200
    assert len(notes_get.json()) == 1
    assert notes_get.json()[0]["inscription_id"] == INSCRIPTION_ID

    note_post = client_admin.post(
        f"/classes/{CLASSE_A}/notes",
        json={
            "inscription_id": INSCRIPTION_ID,
            "matiere_id": MATIERE_MATHS_ID,
            "trimestre_id": TRIMESTRE_A1_ID,
            "valeur": 18,
            "coefficient": 2,
            "type_evaluation": "examen",
        },
    )
    assert note_post.status_code == 201
    created_id = note_post.json()["id"]
    assert client_admin.delete(f"/classes/{CLASSE_A}/notes/{created_id}").status_code == 204

    # Côté élève : provenance & emploi du temps officiel
    _installer(
        client_eleve_a,
        can_manage=False,
        rpc_overrides={
            "lister_emploi_du_temps_scolaire_eleve": [
                {
                    "id": EDT_ID,
                    "etablissement_id": ETABLISSEMENT,
                    "etablissement_nom": "Lycée A",
                    "classe_id": CLASSE_A,
                    "classe_nom": "3ème A",
                    "matiere_id": MATIERE_MATHS_ID,
                    "matiere_nom": "Mathématiques",
                    "jour_semaine": 1,
                    "heure_debut": "08:00:00",
                    "heure_fin": "09:00:00",
                    "salle": "B102",
                }
            ]
        },
    )

    prov = client_eleve_a.get("/notes/provenance")
    assert prov.status_code == 200
    assert prov.json() == [{"note_id": NOTE_OFF_ID, "inscription_id": INSCRIPTION_ID}]

    edt_eleve = client_eleve_a.get("/classes/emploi-du-temps/eleve")
    assert edt_eleve.status_code == 200
    assert edt_eleve.json()[0]["classe_nom"] == "3ème A"

    # Un élève ne peut pas lire les notes d'une classe gérée via la route personnel
    assert client_eleve_a.get(f"/classes/{CLASSE_A}/notes").status_code == 403
