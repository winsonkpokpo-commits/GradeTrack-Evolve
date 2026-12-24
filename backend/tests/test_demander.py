"""« Demander à mon cours » : réponse de l'IA tirée des seules sources, citée."""
from __future__ import annotations

import json
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.dependencies.auth import get_data_client
from app.routers.generation import get_client_ia
from app.services import ia
from tests.conftest import ELEVE_A_ID, ELEVE_B_ID, ELEVES
from tests.test_generation import FakeQuotaClient, FausseIa

CARNET_A = "c3100000-0000-4000-8000-00000000000a"
CARNET_VIDE = "c3100000-0000-4000-8000-0000000000ee"
CARNET_B = "c3100000-0000-4000-8000-00000000000b"
S1 = "53100000-0000-4000-8000-000000000001"
S2 = "53100000-0000-4000-8000-000000000002"
SB = "53100000-0000-4000-8000-00000000000b"
P1 = "93100000-0000-4000-8000-000000000001"
P2 = "93100000-0000-4000-8000-000000000002"
P3 = "93100000-0000-4000-8000-000000000003"


class FakeRechercheClient(FakeQuotaClient):
    def __init__(self, tables: dict[str, list[dict[str, Any]]]) -> None:
        super().__init__(tables)
        self.recherches: list[str] = []

    def rpc(self, function_name: str, payload: dict[str, Any]) -> Any:
        if function_name == "rechercher_carnet":
            self.recherches.append(payload["p_requete"])
            # Les résultats arrivent par pertinence, pas dans l'ordre du cours.
            return [{"passage_id": P3}, {"passage_id": P1}]
        return super().rpc(function_name, payload)


def _base(nb_caracteres: int = 120) -> FakeRechercheClient:
    return FakeRechercheClient(
        {
            "eleve": [dict(ligne) for ligne in ELEVES],
            "carnet": [
                {"id": CARNET_A, "eleve_id": ELEVE_A_ID, "titre": "PCT"},
                {"id": CARNET_VIDE, "eleve_id": ELEVE_A_ID, "titre": "Vide"},
                {"id": CARNET_B, "eleve_id": ELEVE_B_ID, "titre": "B"},
            ],
            "carnet_source": [
                {"id": S1, "carnet_id": CARNET_A, "eleve_id": ELEVE_A_ID, "titre": "Électricité",
                 "nb_caracteres": nb_caracteres, "created_at": "2026-12-01T00:00:00Z"},
                {"id": S2, "carnet_id": CARNET_A, "eleve_id": ELEVE_A_ID, "titre": "Résistances",
                 "nb_caracteres": 40, "created_at": "2026-12-02T00:00:00Z"},
                {"id": SB, "carnet_id": CARNET_B, "eleve_id": ELEVE_B_ID, "titre": "Secret de B",
                 "nb_caracteres": 10, "created_at": "2026-12-01T00:00:00Z"},
            ],
            "carnet_passage": [
                {"id": P3, "source_id": S2, "eleve_id": ELEVE_A_ID, "ordre": 1,
                 "texte": "En série, les résistances s'additionnent."},
                {"id": P2, "source_id": S1, "eleve_id": ELEVE_A_ID, "ordre": 2,
                 "texte": "La tension se mesure en volts."},
                {"id": P1, "source_id": S1, "eleve_id": ELEVE_A_ID, "ordre": 1,
                 "texte": "La loi d'Ohm : U = R × I."},
                {"id": "93100000-0000-4000-8000-0000000000bb", "source_id": SB, "eleve_id": ELEVE_B_ID,
                 "ordre": 1, "texte": "Texte de B."},
            ],
        }
    )


def _brancher(client: TestClient, base: FakeRechercheClient, ia_: FausseIa | None) -> TestClient:
    client.app.dependency_overrides[get_data_client] = lambda: base
    client.app.dependency_overrides[get_client_ia] = lambda: ia_
    return client


def _reponse_ia(texte: str, trouve: bool = True) -> FausseIa:
    return FausseIa(json.dumps({"trouve": trouve, "reponse": texte}, ensure_ascii=False))


def test_un_carnet_court_est_envoye_en_entier_et_la_reponse_est_citee(client_eleve_a: TestClient) -> None:
    base = _base()
    fausse = _reponse_ia("U = R × I [P1]. En série, elles s'additionnent [P3]. Hors sujet [P7].")
    client = _brancher(client_eleve_a, base, fausse)

    reponse = client.post(f"/carnets/{CARNET_A}/demander", json={"question": "  C'est quoi la loi d'Ohm ?  "})

    assert reponse.status_code == 200, reponse.text
    corps = reponse.json()
    assert corps["trouve"] is True
    assert corps["reponse"] == "U = R × I [1]. En série, elles s'additionnent [3]. Hors sujet."
    assert [(c["numero"], c["passage_id"], c["source_titre"], c["ordre"]) for c in corps["citations"]] == [
        (1, P1, "Électricité", 1),
        (3, P3, "Résistances", 1),
    ]
    assert corps["utilisations_restantes"] == 19
    message = fausse.messages[0]
    # Tout le carnet, dans l'ordre des sources puis des passages ; rien de B.
    assert message.index("[P1]\nLa loi d'Ohm") < message.index("[P2]\nLa tension") < message.index("[P3]\nEn série")
    assert "Texte de B" not in message
    assert "QUESTION\nC'est quoi la loi d'Ohm ?\n" in message
    assert base.recherches == []


def test_un_long_carnet_passe_par_la_recherche(client_eleve_a: TestClient) -> None:
    base = _base(nb_caracteres=ia.TEXTE_MAX + 1)
    fausse = _reponse_ia("En série, elles s'additionnent [P1].")
    client = _brancher(client_eleve_a, base, fausse)

    corps = client.post(f"/carnets/{CARNET_A}/demander",
                        json={"question": "Comment s'additionnent les résistances en série ?"}).json()

    assert base.recherches == ["additionnent or résistances or série"]
    # Passages dans l'ordre de pertinence de la recherche.
    assert fausse.messages[0].index("[P1]\nEn série") < fausse.messages[0].index("[P2]\nLa loi")
    assert corps["citations"][0]["passage_id"] == P3


def test_sans_source_pas_d_appel_ni_de_quota(client_eleve_a: TestClient) -> None:
    base = _base()
    fausse = _reponse_ia("ne doit pas servir [P1]")
    client = _brancher(client_eleve_a, base, fausse)

    corps = client.post(f"/carnets/{CARNET_VIDE}/demander", json={"question": "Loi d'Ohm ?"}).json()

    assert corps["trouve"] is False
    assert "Je ne trouve rien" in corps["reponse"]
    assert fausse.messages == [] and base.utilisees == 0


def test_reponse_non_trouvee_dans_les_sources(client_eleve_a: TestClient) -> None:
    client = _brancher(client_eleve_a, _base(), _reponse_ia("Le cours ne parle pas de photosynthèse.", trouve=False))
    corps = client.post(f"/carnets/{CARNET_A}/demander", json={"question": "La photosynthèse ?"}).json()
    assert corps["trouve"] is False
    assert corps["citations"] == []


def test_une_reponse_sans_citation_n_est_pas_presentee_comme_trouvee(client_eleve_a: TestClient) -> None:
    client = _brancher(client_eleve_a, _base(), _reponse_ia("La loi d'Ohm dit U = RI."))
    corps = client.post(f"/carnets/{CARNET_A}/demander", json={"question": "Loi d'Ohm ?"}).json()
    assert corps["trouve"] is False


@pytest.mark.parametrize("question", ["", "   ", "x" * 501])
def test_question_invalide(client_eleve_a: TestClient, question: str) -> None:
    client = _brancher(client_eleve_a, _base(), _reponse_ia("ok [P1]"))
    assert client.post(f"/carnets/{CARNET_A}/demander", json={"question": question}).status_code == 422


def test_le_carnet_d_un_autre_eleve_est_introuvable(client_eleve_a: TestClient) -> None:
    base = _base()
    client = _brancher(client_eleve_a, base, _reponse_ia("ok [P1]"))
    assert client.post(f"/carnets/{CARNET_B}/demander", json={"question": "Secret ?"}).status_code == 404
    assert base.utilisees == 0


def test_reponse_illisible_rend_le_quota(client_eleve_a: TestClient) -> None:
    base = _base()
    client = _brancher(client_eleve_a, base, FausseIa("pas du json"))
    assert client.post(f"/carnets/{CARNET_A}/demander", json={"question": "Loi d'Ohm ?"}).status_code == 503
    assert base.utilisees == 0


def test_quota_partage_atteint(client_eleve_a: TestClient) -> None:
    base = _base()
    base.limite_atteinte = True
    client = _brancher(client_eleve_a, base, _reponse_ia("ok [P1]"))
    reponse = client.post(f"/carnets/{CARNET_A}/demander", json={"question": "Loi d'Ohm ?"})
    assert reponse.status_code == 429
    assert "20 utilisations de l'IA du jour" in reponse.json()["error"]["message"]


def test_ia_non_configuree_et_anonyme(client_eleve_a: TestClient, client_anonyme: TestClient) -> None:
    client = _brancher(client_eleve_a, _base(), None)
    assert client.post(f"/carnets/{CARNET_A}/demander", json={"question": "Q ?"}).status_code == 503
    assert client_anonyme.post(f"/carnets/{CARNET_A}/demander", json={"question": "Q ?"}).status_code == 401


# ----------------------------------------------------------------- Conversation


def test_une_suite_envoie_la_conversation_et_les_passages_cites(client_eleve_a: TestClient) -> None:
    base = _base(nb_caracteres=ia.TEXTE_MAX + 1)
    fausse = _reponse_ia("Plus la résistance est grande, moins le courant passe [P1].")
    client = _brancher(client_eleve_a, base, fausse)
    historique = [{"question": "La tension ?", "reponse": "Elle se mesure en volts [3].",
                   "passage_ids": [P2, "93100000-0000-4000-8000-0000000000bb"]}]

    corps = client.post(f"/carnets/{CARNET_A}/demander",
                        json={"question": "Explique plus simplement.", "historique": historique}).json()

    message = fausse.messages[0]
    # Rien à chercher dans « plus simplement » : le passage cité avant suffit, et rien de B.
    assert base.recherches == []
    assert "[P1]\nLa tension se mesure en volts." in message and "Texte de B" not in message
    # Les anciens numéros ne désignent plus les mêmes passages : ils sont retirés.
    assert "Élève : La tension ?\nToi : Elle se mesure en volts" in message and "[3]" not in message
    assert corps["citations"][0]["passage_id"] == P2 and corps["interroge"] is False


def test_l_ia_interroge_l_eleve(client_eleve_a: TestClient) -> None:
    base = _base(nb_caracteres=ia.TEXTE_MAX + 1)
    fausse = FausseIa(json.dumps({"trouve": True, "interroge": True, "reponse": "Que vaut U ?"}))
    client = _brancher(client_eleve_a, base, fausse)
    corps = client.post(f"/carnets/{CARNET_A}/demander", json={"question": "Interroge-moi sur ce cours."}).json()
    # Une question n'a pas besoin de citation ; sans mot précis, elle porte sur le dernier cours.
    assert corps["interroge"] is True and corps["trouve"] is True
    assert base.recherches == [] and "En série" in fausse.messages[0]


def test_historique_borne(client_eleve_a: TestClient) -> None:
    client = _brancher(client_eleve_a, _base(), _reponse_ia("ok [P1]"))
    tour = {"question": "Q", "reponse": "R"}
    for historique in ([tour] * 4, [tour | {"reponse": "x" * 3001}], [tour | {"passage_ids": ["x"]}]):
        reponse = client.post(f"/carnets/{CARNET_A}/demander", json={"question": "Q ?", "historique": historique})
        assert reponse.status_code == 422
