"""Planning proposé (calculé), validé par l'élève, puis détaillé par l'IA simulée."""
from __future__ import annotations

import json
from datetime import date, datetime, time
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.routers import planning as routeur
from app.services.ia import IaIndisponibleError
from app.services.planning import proposer
from tests.conftest import ELEVE_A_ID, ELEVE_B_ID, ELEVES
from tests.test_generation import FakeQuotaClient, FausseIa, _brancher

LUNDI = datetime(2026, 1, 5, 12, 0)


def _dispo(jour: int, debut: str = "17:00", fin: str = "19:00") -> dict[str, Any]:
    return {"type_recurrence": "hebdomadaire", "jour_semaine": jour, "date_disponible": None,
            "heure_debut": debut, "heure_fin": fin}


def _travail(matiere: str, rendu: str, fait: bool = False, texte: str = "Exercice 3") -> dict[str, Any]:
    return {"matiere": matiere, "travail": texte, "a_rendre_le": rendu, "fait": fait}


def _maitrise(nom: str, moyenne: float | None, coef: float = 1, fiches: int = 0) -> dict[str, Any]:
    return {"matiere_nom": nom, "moyenne": moyenne, "coefficient_prochain": coef, "objectif": None,
            "objectif_atteint": False, "fiches_a_reviser": fiches}


def _proposer(**donnees: Any) -> dict[str, Any]:
    base: dict[str, Any] = {"maintenant": LUNDI, "disponibilites": [], "cours": [], "seances": [],
                            "travaux": [], "maitrise": []}
    return proposer(**(base | donnees))


def test_le_travail_passe_avant_les_revisions_et_avant_son_echeance() -> None:
    resultat = _proposer(
        travaux=[_travail("SVT", "2026-01-08"), _travail("Anglais", "2026-01-06"),
                 _travail("Anglais", "2026-01-06", texte="Lire le texte"), _travail("EPS", "2026-01-07", fait=True)],
        maitrise=[_maitrise("Mathématiques", 9, coef=3, fiches=4), _maitrise("Français", 17)],
    )
    par_titre = {s["titre"]: s for s in resultat["seances"]}
    anglais = par_titre["Anglais : travail pour le 6 janvier"]
    assert (anglais["date_session"], anglais["heure_debut"]) == (date(2026, 1, 5), time(18))
    assert anglais["objectif"] == "Exercice 3\nLire le texte"
    assert par_titre["SVT : travail pour le 8 janvier"]["date_session"] < date(2026, 1, 8)
    assert not any("EPS" in titre for titre in par_titre)
    maths = [s for s in resultat["seances"] if s["matiere"] == "Mathématiques"]
    assert len(maths) == 2 and abs((maths[0]["date_session"] - maths[1]["date_session"]).days) > 1
    assert maths[0]["raison"] == "4 fiches à revoir"
    # Un bon élève reçoit aussi une séance.
    assert "Français : révision" in par_titre
    assert resultat["creneaux_supposes"] is True


def test_respecte_les_cours_les_seances_prevues_et_les_moments_libres() -> None:
    prevue = {"titre": "Mon exposé", "date_session": "2026-01-07", "heure_debut": "17:00:00",
              "heure_fin": "18:00:00", "statut": "prevue"}
    resultat = _proposer(
        disponibilites=[_dispo(2), _dispo(3)],
        cours=[{"jour_semaine": 2, "heure_debut": "16:00", "heure_fin": "18:00"}],
        seances=[prevue],
        maitrise=[_maitrise(nom, 10) for nom in ("Anglais", "Français", "SVT")],
    )
    creneaux = [(s["date_session"].day, s["heure_debut"], s["heure_fin"]) for s in resultat["seances"]]
    assert creneaux == [(6, time(18), time(18, 45)), (7, time(18, 15), time(19))]
    assert resultat["creneaux_supposes"] is False


def test_ne_repropose_pas_ce_qui_est_deja_prevu_ou_annule() -> None:
    def seance(titre: str, statut: str) -> dict[str, Any]:
        return {"titre": titre, "date_session": "2026-01-06", "heure_debut": "18:00", "heure_fin": "18:45",
                "statut": statut}

    resultat = _proposer(
        seances=[seance("SVT : travail pour le 8 janvier", "annulee"), seance("Français : révision", "prevue")],
        travaux=[_travail("SVT", "2026-01-08")],
        maitrise=[_maitrise("Français", 8)],
    )
    assert resultat["seances"] == []


def test_dit_quel_travail_n_a_pas_de_place() -> None:
    resultat = _proposer(disponibilites=[_dispo(5)], travaux=[_travail("SVT", "2026-01-07")])
    assert resultat["seances"] == [] and resultat["sans_place"] == ["SVT : travail pour le 7 janvier"]


def test_ne_propose_rien_dans_le_passe_du_jour() -> None:
    resultat = _proposer(maintenant=datetime(2026, 1, 5, 18, 20), travaux=[_travail("SVT", "2026-01-06")])
    assert [(s["heure_debut"], s["heure_fin"]) for s in resultat["seances"]] == [(time(18, 45), time(19, 30))]


class ClientPlanning(FakeQuotaClient):
    travaux: list[dict[str, Any]] = []

    def rpc(self, function_name: str, payload: dict[str, Any]) -> Any:
        if function_name == "lister_emploi_du_temps_scolaire_eleve":
            return []
        if function_name == "mon_cahier":
            return {"travaux": self.travaux}
        return super().rpc(function_name, payload)


@pytest.fixture()
def donnees(monkeypatch: pytest.MonkeyPatch) -> ClientPlanning:
    monkeypatch.setattr(routeur, "maintenant_benin", lambda: LUNDI)
    client = ClientPlanning({"eleve": [dict(e) for e in ELEVES], "disponibilite_eleve": [], "plan_etude": [],
                             "seance_etude": []})
    client.travaux = [_travail("SVT", "2026-01-08"), _travail("Anglais", "2026-01-09", texte="Lire le texte")]
    return client


def _valider(client: TestClient) -> Any:
    proposition = client.get("/planning/proposition").json()
    cles = ("titre", "objectif", "date_session", "heure_debut", "heure_fin")
    return client.post("/planning", json={"seances": [{c: s[c] for c in cles} for s in proposition["seances"]]})


def test_proposer_n_ecrit_rien_puis_valider_enregistre(client_eleve_a: TestClient, donnees: ClientPlanning) -> None:
    client = _brancher(client_eleve_a, donnees, None)
    assert len(client.get("/planning/proposition").json()["seances"]) == 2
    assert donnees._tables["plan_etude"] == donnees._tables["disponibilite_eleve"] == []

    reponse = _valider(client)
    assert reponse.status_code == 201, reponse.text
    assert reponse.json()["titre"] == "Semaine du 5 janvier"
    assert len(donnees._tables["seance_etude"]) == 2
    assert {d["eleve_id"] for d in donnees._tables["disponibilite_eleve"]} == {ELEVE_A_ID}
    assert client.get("/planning/proposition").json()["seances"] == []


def test_refuse_en_bloc_un_horaire_occupe_ou_passe(client_eleve_a: TestClient, donnees: ClientPlanning) -> None:
    client = _brancher(client_eleve_a, donnees, None)
    seance = {"titre": "A", "date_session": "2026-01-06", "heure_debut": "18:00", "heure_fin": "18:45"}
    assert client.post("/planning", json={"seances": [seance, seance | {"titre": "B"}]}).status_code == 409
    assert client.post("/planning", json={"seances": [seance | {"date_session": "2026-01-04"}]}).status_code == 422
    assert client.post("/planning", json={"seances": [seance | {"heure_debut": "06:00"}]}).status_code == 422
    assert donnees._tables["plan_etude"] == donnees._tables["disponibilite_eleve"] == []


def test_eureka_detaille_une_seule_fois_sans_notes(client_eleve_a: TestClient, donnees: ClientPlanning) -> None:
    faux = FausseIa(json.dumps({"seances": [
        {"numero": 1, "etapes": ["• 15 min : relire", "", 4, "30 min : faire"]}, {"numero": 9, "etapes": ["x"]}, "?"]}))
    client = _brancher(client_eleve_a, donnees, faux)
    plan_id = _valider(client).json()["id"]
    reponse = client.post(f"/planning/{plan_id}/etapes")
    assert reponse.status_code == 200, reponse.text
    assert [s["objectif"] for s in reponse.json()] == ["Exercice 3\n• 15 min : relire\n• 30 min : faire", "Lire le texte"]
    assert "Durée : 45 min" in faux.messages[0] and "moyenne" not in faux.messages[0].lower()
    assert ELEVE_A_ID not in faux.messages[0]
    assert donnees.utilisees == 1


def test_une_panne_d_eureka_garde_le_planning_et_rend_la_demande(
    client_eleve_a: TestClient, donnees: ClientPlanning
) -> None:
    client = _brancher(client_eleve_a, donnees, FausseIa(IaIndisponibleError("panne")))
    plan_id = _valider(client).json()["id"]
    assert client.post(f"/planning/{plan_id}/etapes").status_code == 503
    assert donnees.utilisees == 0 and len(donnees._tables["seance_etude"]) == 2


def test_le_plan_d_un_autre_est_introuvable(client_eleve_a: TestClient, donnees: ClientPlanning) -> None:
    plan_id = "bbbbbbbb-bbbb-bbbb-bbbb-000000000101"
    donnees.insert_one("plan_etude", {"id": plan_id, "eleve_id": ELEVE_B_ID, "statut": "actif"})
    client = _brancher(client_eleve_a, donnees, FausseIa())
    assert client.post(f"/planning/{plan_id}/etapes").status_code == 404
