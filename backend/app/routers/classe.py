"""Router Classe — lecture seule côté élève (Phase 3.1).

Une classe n'appartient pas à un élève : elle est gérée par un
établissement. Un élève ne peut donc consulter QUE la classe à laquelle
il est rattaché via son profil ``public.eleve`` (lien
``eleve.utilisateur_id = auth.uid()`` → ``eleve.classe_id``).
Toute autre classe → erreur 403 typée.
"""
from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, status

from app.core.errors import ForbiddenError, NotFoundError, UpstreamError
from app.dependencies.auth import CurrentUserId, DataClient
from app.schemas.classe import ClasseRead
from app.schemas.ecole import (
    AcceptationInvitationRead,
    ClasseScolaireRead,
    InvitationEtablissementCreate,
    InvitationEtablissementRead,
    InvitationScolaireDetailsRead,
    LiaisonScolaireDetailsRead,
)

router = APIRouter(prefix="/classes", tags=["classes"])

_CLASSE_COLUMNS = "id,etablissement_id,nom,niveau,annee_scolaire"


@router.get(
    "/invitations",
    response_model=list[InvitationScolaireDetailsRead],
    summary="Lister les invitations scolaires visibles",
)
def list_school_invitations(
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[InvitationScolaireDetailsRead]:
    """La RPC ne divulgue les libellés qu'à l'invité vérifié ou au personnel autorisé."""
    resultat = client.rpc("lister_invitations_scolaires", {})
    if not isinstance(resultat, list):
        raise UpstreamError("La RPC des invitations a renvoyé un résultat inattendu.")
    return [InvitationScolaireDetailsRead.model_validate(ligne) for ligne in resultat]


@router.get(
    "/managed",
    response_model=list[ClasseScolaireRead],
    summary="Lister les classes que l'utilisateur peut gérer",
)
def list_managed_school_classes(
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[ClasseScolaireRead]:
    """La RPC limite la liste aux classes administrées ou explicitement attribuées."""
    resultat = client.rpc("lister_classes_scolaires_gerees", {})
    if not isinstance(resultat, list):
        raise UpstreamError("La RPC des classes gérées a renvoyé un résultat inattendu.")
    return [ClasseScolaireRead.model_validate(ligne) for ligne in resultat]


@router.post(
    "/invitations",
    response_model=InvitationEtablissementRead,
    status_code=status.HTTP_201_CREATED,
    summary="Inviter un élève dans une classe",
)
def create_school_invitation(
    donnees: InvitationEtablissementCreate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> InvitationEtablissementRead:
    """Le serveur déduit l'établissement de la classe ; RLS vérifie l'autorisation."""
    classe = client.select_one(
        "classe",
        columns="id,etablissement_id",
        filters={"id": str(donnees.classe_id)},
    )
    if classe is None:
        raise NotFoundError(f"Classe {donnees.classe_id} introuvable.")

    try:
        ligne = client.insert_one(
            "invitation_eleve_etablissement",
            {
                "etablissement_id": str(classe["etablissement_id"]),
                "classe_id": str(donnees.classe_id),
                "email_invite": donnees.email_invite,
                "expire_le": donnees.expire_le.isoformat(),
                "cree_par_utilisateur_id": current_user_id,
            },
        )
    except UpstreamError as exc:
        if (exc.details or {}).get("status_code") == 403:
            raise ForbiddenError(
                "Vous ne pouvez pas inviter d'élèves dans cette classe."
            ) from exc
        raise
    return InvitationEtablissementRead.model_validate(ligne)


@router.post(
    "/invitations/{invitation_id}/accept",
    response_model=AcceptationInvitationRead,
    summary="Accepter une invitation scolaire",
)
def accept_school_invitation(
    invitation_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> AcceptationInvitationRead:
    """La RPC vérifie l'adresse authentifiée et active la liaison atomiquement."""
    try:
        resultat = client.rpc(
            "accept_school_invitation",
            {"p_invitation_id": str(invitation_id)},
        )
    except UpstreamError as exc:
        status_code = (exc.details or {}).get("status_code")
        if status_code == 403:
            raise ForbiddenError(
                "Cette invitation ne peut pas être acceptée par ce compte."
            ) from exc
        if status_code == 404:
            raise NotFoundError("Invitation introuvable ou expirée.") from exc
        raise
    if not isinstance(resultat, str):
        raise UpstreamError("La RPC d'acceptation a renvoyé un résultat inattendu.")
    try:
        inscription_id = UUID(resultat)
    except ValueError as exc:
        raise UpstreamError(
            "La RPC d'acceptation a renvoyé un identifiant invalide."
        ) from exc
    return AcceptationInvitationRead(inscription_id=inscription_id)


@router.post(
    "/invitations/{invitation_id}/cancel",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Annuler une invitation scolaire",
)
def cancel_school_invitation(
    invitation_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    """La RPC vérifie que l'utilisateur peut gérer la classe invitante."""
    try:
        client.rpc(
            "cancel_school_invitation",
            {"p_invitation_id": str(invitation_id)},
        )
    except UpstreamError as exc:
        status_code = (exc.details or {}).get("status_code")
        if status_code == 403:
            raise ForbiddenError("Vous ne pouvez pas annuler cette invitation.") from exc
        if status_code == 404:
            raise NotFoundError("Invitation en attente introuvable.") from exc
        raise


@router.post(
    "/liaisons/{liaison_id}/revoke",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Révoquer une liaison scolaire",
)
def revoke_school_link(
    liaison_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    """La RPC conserve l'historique et coupe les accès futurs du personnel."""
    try:
        client.rpc(
            "revoke_school_link",
            {"p_liaison_id": str(liaison_id)},
        )
    except UpstreamError as exc:
        status_code = (exc.details or {}).get("status_code")
        if status_code == 403:
            raise ForbiddenError(
                "Seule l'administration de l'établissement peut révoquer cette liaison."
            ) from exc
        if status_code == 404:
            raise NotFoundError("Liaison active introuvable.") from exc
        raise


@router.get(
    "/liaisons",
    response_model=list[LiaisonScolaireDetailsRead],
    summary="Lister les liaisons scolaires actives",
)
def list_active_school_links(
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[LiaisonScolaireDetailsRead]:
    """Liste les liaisons actives visibles par l'utilisateur connectÃ© selon les policies RLS."""
    liaisons = client.select_many(
        "liaison_eleve_etablissement",
        columns="id,etablissement_id,eleve_id,statut,date_debut,date_fin",
        filters={"statut": "actif"},
    )
    if not liaisons:
        return []

    etablissements = {
        str(row["id"]): row
        for row in client.select_many(
            "etablissement",
            columns="id,nom,admin_utilisateur_id",
        )
    }
    inscriptions = client.select_many(
        "inscription_eleve_classe",
        columns="id,liaison_id,classe_id,statut",
        filters={"statut": "actif"},
    )
    inscriptions_par_liaison = {
        str(row["liaison_id"]): str(row["classe_id"])
        for row in inscriptions
        if "liaison_id" in row and "classe_id" in row
    }
    classes = {
        str(row["id"]): str(row.get("nom", ""))
        for row in client.select_many("classe", columns="id,nom")
    }
    eleves = {
        str(row["id"]): row
        for row in client.select_many("eleve", columns="id,nom,prenom")
    }

    resultats: list[LiaisonScolaireDetailsRead] = []
    for liaison in liaisons:
        etab_id_str = str(liaison.get("etablissement_id", ""))
        etab = etablissements.get(etab_id_str, {})
        etab_nom = str(etab.get("nom") or "Ã‰tablissement inconnu")
        admin_uid = str(etab.get("admin_utilisateur_id") or "")

        liaison_id_str = str(liaison.get("id", ""))
        classe_id_str = inscriptions_par_liaison.get(liaison_id_str)
        classe_nom = classes.get(classe_id_str) if classe_id_str else None

        eleve_id_str = str(liaison.get("eleve_id", ""))
        eleve_data = eleves.get(eleve_id_str, {})

        can_revoke = admin_uid == current_user_id or (
            client.rpc(
                "is_establishment_admin",
                {"p_etablissement_id": etab_id_str},
            )
            is True
        )

        resultats.append(
            LiaisonScolaireDetailsRead(
                id=UUID(liaison_id_str),
                etablissement_id=UUID(etab_id_str),
                etablissement_nom=etab_nom,
                eleve_id=UUID(eleve_id_str),
                eleve_nom=eleve_data.get("nom"),
                eleve_prenom=eleve_data.get("prenom"),
                classe_id=UUID(classe_id_str) if classe_id_str else None,
                classe_nom=classe_nom,
                statut=str(liaison.get("statut", "actif")),
                date_debut=str(liaison.get("date_debut") or "") or None,
                can_revoke=can_revoke,
            )
        )
    return resultats


@router.get("/{classe_id}", response_model=ClasseRead, summary="Consulter sa propre classe")
def get_classe(classe_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> ClasseRead:
    """Renvoie la classe de l'élève connecté ; 403 typé pour toute autre classe."""
    eleve = client.select_one(
        "eleve",
        columns="id,classe_id",
        filters={"utilisateur_id": current_user_id},
    )
    if eleve is None:
        raise ForbiddenError(
            "Aucun profil élève associé à l'utilisateur authentifié.",
            details={"utilisateur_id": current_user_id},
        )

    ma_classe_id = eleve.get("classe_id")
    if ma_classe_id is None or str(ma_classe_id) != str(classe_id):
        raise ForbiddenError(
            "Vous ne pouvez consulter que votre propre classe.",
            details={"classe_demandee": str(classe_id)},
        )

    classe = client.select_one(
        "classe",
        columns=_CLASSE_COLUMNS,
        filters={"id": str(classe_id)},
    )
    if classe is None:
        raise NotFoundError(f"Classe {classe_id} introuvable.")

    return ClasseRead.model_validate(classe)
