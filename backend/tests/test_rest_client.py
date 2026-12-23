from __future__ import annotations

import httpx
import pytest

from app.core.errors import UpstreamError
from app.db.rest_client import _SESSION, SupabaseRestClient


def test_rpc_transmet_jeton_payload_et_resultat(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    requete: dict[str, object] = {}
    resultat = {"id": "inscription-1"}

    def post(
        url: str,
        *,
        json: dict[str, object],
        headers: dict[str, str],
        timeout: float,
    ) -> httpx.Response:
        requete.update(
            {
                "url": url,
                "json": json,
                "headers": headers,
                "timeout": timeout,
            }
        )
        return httpx.Response(200, json=resultat)

    monkeypatch.setattr("app.db.rest_client._SESSION.post", post)
    client = SupabaseRestClient(
        "https://example.supabase.co/",
        "public-key",
        "user-access-token",
    )

    response = client.rpc(
        "accept_school_invitation",
        {"p_invitation_id": "invitation-1"},
    )

    assert response == resultat
    assert requete["url"] == (
        "https://example.supabase.co/rest/v1/rpc/accept_school_invitation"
    )
    assert requete["json"] == {"p_invitation_id": "invitation-1"}
    assert requete["headers"] == {
        "apikey": "public-key",
        "Authorization": "Bearer user-access-token",
    }


def test_rpc_propage_une_erreur_supabase_typee(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def post(url: str, **kwargs: object) -> httpx.Response:
        return httpx.Response(403, text="permission denied")

    monkeypatch.setattr("app.db.rest_client._SESSION.post", post)
    client = SupabaseRestClient(
        "https://example.supabase.co",
        "public-key",
        "user-access-token",
    )

    with pytest.raises(UpstreamError) as erreur:
        client.rpc("accept_school_invitation", {"p_invitation_id": "invitation-1"})

    assert erreur.value.status_code == 502
    assert erreur.value.details == {"status_code": 403}


def test_rpc_preserve_le_code_et_le_detail_metier_supabase(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def post(url: str, **kwargs: object) -> httpx.Response:
        return httpx.Response(
            400,
            json={
                "code": "PT001",
                "message": "Conversion refusee.",
                "details": "parent_conversion_requires_distinct_email",
            },
        )

    monkeypatch.setattr("app.db.rest_client._SESSION.post", post)
    client = SupabaseRestClient(
        "https://example.supabase.co",
        "public-key",
        "user-access-token",
    )

    with pytest.raises(UpstreamError) as erreur:
        client.rpc("reclamer_invitations_parent", {})

    assert erreur.value.details == {
        "status_code": 400,
        "upstream_code": "PT001",
        "upstream_details": "parent_conversion_requires_distinct_email",
    }


def test_erreur_reseau_httpx_traduite_en_upstream_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def get(url: str, **kwargs: object) -> httpx.Response:
        raise httpx.ConnectError("SSL error")

    monkeypatch.setattr("app.db.rest_client._SESSION.get", get)
    client = SupabaseRestClient(
        "https://example.supabase.co",
        "public-key",
        "user-access-token",
    )

    with pytest.raises(UpstreamError) as erreur:
        client.get_authenticated_user()

    assert erreur.value.status_code == 502
    assert "auth.users" in erreur.value.message


def test_select_in_complet_depasse_le_plafond_de_mille_lignes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    decalages: list[str] = []

    def get(url: str, *, params: dict[str, str], headers: object, timeout: float) -> httpx.Response:
        decalages.append(params["offset"])
        debut = int(params["offset"])
        assert params["inscription_id"] == 'in.("i1")' and params["order"] == "id"
        return httpx.Response(200, json=[{"id": n} for n in range(debut, min(debut + 1000, 2300))])

    monkeypatch.setattr("app.db.rest_client._SESSION.get", get)
    client = SupabaseRestClient("https://example.supabase.co/", "public-key", "jeton")
    lignes = client.select_in_complet("note", "inscription_id", ["i1"], columns="id", order="id")
    assert [l["id"] for l in lignes] == list(range(2300))
    assert decalages == ["0", "1000", "2000"]
    assert client.select_in_complet("note", "inscription_id", [], columns="id", order="id") == []


def test_une_lecture_est_retentee_une_fois_une_ecriture_jamais(monkeypatch: pytest.MonkeyPatch) -> None:
    appels: list[str] = []

    def coupure_puis_reponse(url: str, **kwargs: object) -> httpx.Response:
        appels.append(url)
        if len(appels) == 1:
            raise httpx.RemoteProtocolError("connexion fermée")
        return httpx.Response(200, json=[{"id": 1}])

    client = SupabaseRestClient("https://example.supabase.co", "public-key", "jeton")
    monkeypatch.setattr("app.db.rest_client._SESSION.get", coupure_puis_reponse)
    assert client.select_many("note") == [{"id": 1}]
    assert len(appels) == 2

    appels.clear()
    monkeypatch.setattr("app.db.rest_client._SESSION.post", coupure_puis_reponse)
    with pytest.raises(UpstreamError):
        client.insert_one("note", {"valeur": 12})
    assert len(appels) == 1


def test_le_client_partage_ne_garde_aucun_cookie() -> None:
    reponse = httpx.Response(
        200,
        headers={"set-cookie": "session=secret; Path=/"},
        request=httpx.Request("GET", "https://example.supabase.co/"),
    )
    _SESSION.cookies.extract_cookies(reponse)
    assert len(_SESSION.cookies.jar) == 0
