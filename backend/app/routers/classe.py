"""Router Classe — consentement scolaire, gestion de classe, maquette et EDT (Phase 7)."""
from __future__ import annotations

from typing import NoReturn
from uuid import UUID

from fastapi import APIRouter, HTTPException, status

from app.core.errors import ConflictError, ForbiddenError, NotFoundError, UpstreamError
from app.dependencies.auth import CurrentUserId, DataClient
from app.schemas.classe import ClasseCreeRead, ClasseRead
from app.schemas.ecole import (
    AcceptationInvitationProfesseurRead,
    AcceptationInvitationRead,
    AffectationProfesseurCreate,
    AffectationProfesseurRead,
    ClasseScolaireCreate,
    ClasseScolaireRead,
    EleveClasseRead,
    EmploiDuTempsCreate,
    EmploiDuTempsEleveRead,
    EmploiDuTempsRead,
    EtablissementAdminRead,
    InvitationEtablissementCreate,
    InvitationEtablissementRead,
    InvitationProfesseurClasseRead,
    InvitationProfesseurRecueRead,
    InvitationScolaireDetailsRead,
    LiaisonScolaireDetailsRead,
    MaquetteItemCreate,
    MaquetteItemRead,
    ProfilEtablissementUpdate,
    TrimestreClasseCreate,
)
from app.schemas.note import NoteOfficielleRead
from app.schemas.trimestre import TrimestreRead
from app.services.modeles_referentiel import preremplir_referentiel
from app.services.rpc_ecole import appeler

router = APIRouter(prefix="/classes", tags=["classes"])

_CLASSE_COLUMNS = "id,etablissement_id,nom,niveau,annee_scolaire"


_MESSAGES_MATIERES = {
    "attribution_reservee": "Professeur ajouté, mais seule l'administration attribue les matières.",
    "annee_close": "L'année de cette classe est close.",
    "matiere_hors_referentiel": "Professeur ajouté, mais une matière choisie n'est plus dans le référentiel.",
    "professeur_hors_classe": "Ce professeur n'enseigne pas dans cette classe.",
}


def _traduire_erreur_supabase(
    exc: UpstreamError,
    *,
    forbidden_msg: str,
    not_found_msg: str,
    bad_request_msg: str = "Requête refusée par la validation scolaire.",
) -> NoReturn:
    if (exc.details or {}).get("upstream_details") == "referentiel_verrouille":
        raise HTTPException(
            status_code=409,
            detail="Une période de cette classe est close : ses matières et coefficients ne changent plus. "
            "La direction peut rouvrir la période.",
        ) from exc
    status_code = (exc.details or {}).get("status_code")
    if status_code == 403:
        raise ForbiddenError(forbidden_msg) from exc
    if status_code == 404:
        raise NotFoundError(not_found_msg) from exc
    if status_code == 409:
        raise HTTPException(status_code=409, detail=exc.message) from exc
    if status_code == 400:
        raise HTTPException(status_code=400, detail=bad_request_msg) from exc
    raise exc


def _classe_geree_ou_erreur(client: DataClient, classe_id: UUID) -> dict:
    classe = client.select_one(
        "classe",
        columns="id,etablissement_id",
        filters={"id": str(classe_id)},
    )
    if classe is None:
        raise NotFoundError(f"Classe {classe_id} introuvable.")
    autorise = client.rpc("can_manage_class", {"p_classe_id": str(classe_id)})
    if autorise is not True:
        raise ForbiddenError("Vous n'êtes pas autorisé à gérer cette classe.")
    return classe


def _matieres_noms_map(client: DataClient) -> dict[str, str]:
    lignes = client.select_many("matiere", columns="id,nom")
    return {str(ligne["id"]): str(ligne.get("nom", "")) for ligne in lignes}


# ------------------------------------------------------------ Routes statiques


@router.get(
    "/establishments/admin",
    response_model=list[EtablissementAdminRead],
    summary="Lister les établissements administrés",
)
def list_admin_establishments(
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[EtablissementAdminRead]:
    resultat = client.rpc("lister_etablissements_admin", {})
    if not isinstance(resultat, list):
        raise UpstreamError("La RPC des établissements a renvoyé un résultat inattendu.")
    return [EtablissementAdminRead.model_validate(ligne) for ligne in resultat]


@router.post(
    "",
    response_model=ClasseCreeRead,
    status_code=status.HTTP_201_CREATED,
    summary="Créer une classe dans un établissement administré",
)
def create_school_class(
    donnees: ClasseScolaireCreate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> ClasseCreeRead:
    valeurs = {
        "etablissement_id": str(donnees.etablissement_id),
        "nom": donnees.nom,
        "niveau": donnees.niveau,
        "annee_scolaire": donnees.annee_scolaire,
    }
    if donnees.serie:
        valeurs["serie"] = donnees.serie
    try:
        ligne = client.insert_one("classe", valeurs)
    except UpstreamError as exc:
        _traduire_erreur_supabase(
            exc,
            forbidden_msg="Seul un administrateur de l'établissement peut créer une classe.",
            not_found_msg="Établissement introuvable.",
        )
    prerempli = 0
    if donnees.appliquer_modele:
        prerempli = preremplir_referentiel(
            client,
            classe_id=str(ligne["id"]),
            etablissement_id=str(donnees.etablissement_id),
            niveau=donnees.niveau,
            serie=donnees.serie,
            annee_scolaire=donnees.annee_scolaire,
        )
    return ClasseCreeRead.model_validate(ligne | {"referentiel_prerempli": prerempli})


@router.put(
    "/establishments/{etablissement_id}/profil",
    response_model=EtablissementAdminRead,
    summary="Modifier le profil d'un établissement administré",
)
def update_establishment_profile(
    etablissement_id: UUID,
    donnees: ProfilEtablissementUpdate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> EtablissementAdminRead:
    try:
        client.rpc(
            "modifier_profil_etablissement",
            {
                "p_etablissement_id": str(etablissement_id),
                "p_nom": donnees.nom,
                "p_ville": donnees.ville,
                "p_type_etablissement": donnees.type_etablissement,
                "p_departement": donnees.departement,
                "p_commune": donnees.commune,
                "p_calendrier": donnees.calendrier,
            },
        )
    except UpstreamError as exc:
        _traduire_erreur_supabase(
            exc,
            forbidden_msg="Seul un administrateur de l'établissement peut modifier son profil.",
            not_found_msg="Établissement introuvable.",
        )
    for ligne in client.rpc("lister_etablissements_admin", {}) or []:
        if str(ligne.get("id")) == str(etablissement_id):
            return EtablissementAdminRead.model_validate(ligne)
    raise NotFoundError("Établissement introuvable.")


@router.get(
    "/emploi-du-temps/eleve",
    response_model=list[EmploiDuTempsEleveRead],
    summary="Consulter l'emploi du temps scolaire officiel de l'élève connecté",
)
def list_student_official_schedule(
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[EmploiDuTempsEleveRead]:
    resultat = client.rpc("lister_emploi_du_temps_scolaire_eleve", {})
    if not isinstance(resultat, list):
        raise UpstreamError("La RPC d'emploi du temps scolaire a renvoyé un résultat inattendu.")
    return [EmploiDuTempsEleveRead.model_validate(ligne) for ligne in resultat]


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
        _traduire_erreur_supabase(
            exc,
            forbidden_msg="Vous ne pouvez pas inviter d'élèves dans cette classe.",
            not_found_msg="Classe introuvable.",
        )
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
        _traduire_erreur_supabase(
            exc,
            forbidden_msg="Cette invitation ne peut pas être acceptée par ce compte.",
            not_found_msg="Invitation introuvable ou expirée.",
        )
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
        _traduire_erreur_supabase(
            exc,
            forbidden_msg="Vous ne pouvez pas annuler cette invitation.",
            not_found_msg="Invitation en attente introuvable.",
        )


@router.get(
    "/invitations-professeur/recues",
    response_model=list[InvitationProfesseurRecueRead],
    summary="Lister les invitations à enseigner reçues par l'utilisateur connecté",
)
def list_received_professor_invitations(
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[InvitationProfesseurRecueRead]:
    lignes = client.rpc("lister_invitations_professeur_recues", {})
    if not isinstance(lignes, list):
        raise UpstreamError("La RPC des invitations reçues a renvoyé un résultat inattendu.")
    return [InvitationProfesseurRecueRead.model_validate(ligne) for ligne in lignes]


@router.post(
    "/invitations-professeur/{invitation_id}/accepter",
    response_model=AcceptationInvitationProfesseurRead,
    summary="Accepter une invitation à enseigner",
)
def accept_professor_invitation(
    invitation_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> AcceptationInvitationProfesseurRead:
    try:
        resultat = client.rpc(
            "accepter_invitation_professeur", {"p_invitation_id": str(invitation_id)}
        )
    except UpstreamError as exc:
        details = exc.details or {}
        if details.get("upstream_details") == "teacher_conversion_requires_distinct_email":
            raise ConflictError(
                "Ce compte ne peut pas devenir Professeur : il contient déjà des données "
                "ou un autre rôle. Utilisez une adresse e-mail distincte."
            ) from exc
        _traduire_erreur_supabase(
            exc,
            forbidden_msg="Une adresse e-mail vérifiée correspondant à l'invitation est requise.",
            not_found_msg="Invitation introuvable ou expirée.",
            bad_request_msg="Invitation introuvable ou expirée.",
        )
    if not isinstance(resultat, str):
        raise UpstreamError("La RPC d'acceptation a renvoyé un résultat inattendu.")
    try:
        professeur_id = UUID(resultat)
    except ValueError as exc:
        raise UpstreamError("Identifiant professeur invalide renvoyé par Supabase.") from exc
    return AcceptationInvitationProfesseurRead(professeur_id=professeur_id)


@router.post(
    "/invitations-professeur/{invitation_id}/refuser",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Refuser une invitation à enseigner",
)
def decline_professor_invitation(
    invitation_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    try:
        client.rpc("refuser_invitation_professeur", {"p_invitation_id": str(invitation_id)})
    except UpstreamError as exc:
        _traduire_erreur_supabase(
            exc,
            forbidden_msg="Cette invitation ne vous est pas destinée.",
            not_found_msg="Invitation en attente introuvable.",
            bad_request_msg="Invitation en attente introuvable.",
        )


@router.post(
    "/invitations-professeur/{invitation_id}/cancel",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Annuler une invitation professeur (administration)",
)
def cancel_professor_invitation(
    invitation_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    try:
        client.rpc("annuler_invitation_professeur", {"p_invitation_id": str(invitation_id)})
    except UpstreamError as exc:
        _traduire_erreur_supabase(
            exc,
            forbidden_msg="Seul un administrateur de l'établissement peut annuler l'invitation.",
            not_found_msg="Invitation en attente introuvable.",
            bad_request_msg="Invitation en attente introuvable.",
        )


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
        _traduire_erreur_supabase(
            exc,
            forbidden_msg="Seule l'administration de l'établissement peut révoquer cette liaison.",
            not_found_msg="Liaison active introuvable.",
        )


@router.post(
    "/liaisons/{liaison_id}/quitter",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Mettre fin à sa propre liaison scolaire (élève)",
)
def quit_school_link(
    liaison_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    """L'élève coupe l'accès de l'établissement ; il conserve ses notes."""
    try:
        client.rpc(
            "quitter_liaison_scolaire",
            {"p_liaison_id": str(liaison_id)},
        )
    except UpstreamError as exc:
        _traduire_erreur_supabase(
            exc,
            forbidden_msg="Seul l'élève concerné peut mettre fin à cette liaison.",
            not_found_msg="Liaison active introuvable.",
        )


@router.get(
    "/liaisons",
    response_model=list[LiaisonScolaireDetailsRead],
    summary="Lister les liaisons scolaires actives",
)
def list_active_school_links(
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[LiaisonScolaireDetailsRead]:
    """La RPC filtre les liaisons visibles et calcule les actions permises."""
    lignes = client.rpc("lister_liaisons_scolaires", {})
    if not isinstance(lignes, list):
        raise UpstreamError(
            "La RPC lister_liaisons_scolaires a renvoyé un résultat inattendu."
        )
    return [LiaisonScolaireDetailsRead.model_validate(ligne) for ligne in lignes]


# --------------------------------------------- Routes de gestion par classe


@router.get(
    "/{classe_id}/eleves",
    response_model=list[EleveClasseRead],
    summary="Lister les élèves activement inscrits dans une classe gérée",
)
def list_class_students(
    classe_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[EleveClasseRead]:
    try:
        resultat = client.rpc(
            "lister_eleves_classe_scolaire",
            {"p_classe_id": str(classe_id)},
        )
    except UpstreamError as exc:
        _traduire_erreur_supabase(
            exc,
            forbidden_msg="Vous n'êtes pas autorisé à consulter les élèves de cette classe.",
            not_found_msg=f"Classe {classe_id} introuvable.",
        )
    if not isinstance(resultat, list):
        raise UpstreamError("La RPC des élèves de classe a renvoyé un résultat inattendu.")
    return [EleveClasseRead.model_validate(ligne) for ligne in resultat]


@router.post(
    "/{classe_id}/professeurs",
    response_model=AffectationProfesseurRead,
    status_code=status.HTTP_201_CREATED,
    summary="Ajouter un professeur à une classe (affectation directe ou invitation)",
)
def assign_professor_to_class(
    classe_id: UUID,
    donnees: AffectationProfesseurCreate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> AffectationProfesseurRead:
    """Un membre de l'équipe est affecté ; tout autre compte reçoit une invitation à accepter."""
    try:
        resultat = client.rpc(
            "ajouter_professeur_classe",
            {
                "p_classe_id": str(classe_id),
                "p_email": donnees.email,
                "p_specialite": donnees.specialite or "",
            },
        )
    except UpstreamError as exc:
        _traduire_erreur_supabase(
            exc,
            forbidden_msg="Seul un administrateur de l'établissement peut ajouter un professeur.",
            not_found_msg="Classe introuvable.",
            bad_request_msg="Adresse e-mail invalide.",
        )
    if not isinstance(resultat, list) or len(resultat) != 1:
        raise UpstreamError("La RPC d'ajout de professeur a renvoyé un résultat inattendu.")
    ajout = AffectationProfesseurRead.model_validate(resultat[0])
    if donnees.matieres:
        matieres = [str(m) for m in donnees.matieres]
        if ajout.professeur_id is not None:
            professeur = str(ajout.professeur_id)
            appeler(
                client,
                "attribuer_matieres",
                {
                    "p_classe_id": str(classe_id),
                    "p_attributions": [
                        {"matiere_id": m, "professeur_id": professeur} for m in matieres
                    ],
                },
                _MESSAGES_MATIERES,
            )
        else:
            appeler(
                client,
                "choisir_matieres_invitation",
                {"p_invitation_id": str(ajout.invitation_id), "p_matieres": matieres},
                _MESSAGES_MATIERES,
            )
    return ajout


@router.get(
    "/{classe_id}/invitations-professeur",
    response_model=list[InvitationProfesseurClasseRead],
    summary="Lister les invitations professeur en attente d'une classe",
)
def list_professor_invitations(
    classe_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[InvitationProfesseurClasseRead]:
    try:
        lignes = client.rpc(
            "lister_invitations_professeur_classe", {"p_classe_id": str(classe_id)}
        )
    except UpstreamError as exc:
        _traduire_erreur_supabase(
            exc,
            forbidden_msg="Seul un administrateur de l'établissement peut voir ces invitations.",
            not_found_msg="Classe introuvable.",
        )
    if not isinstance(lignes, list):
        raise UpstreamError("La RPC des invitations professeur a renvoyé un résultat inattendu.")
    return [InvitationProfesseurClasseRead.model_validate(ligne) for ligne in lignes]


@router.get(
    "/{classe_id}/maquette",
    response_model=list[MaquetteItemRead],
    summary="Lister les matières et coefficients du référentiel d'une classe",
)
def list_class_maquette(
    classe_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[MaquetteItemRead]:
    _classe_geree_ou_erreur(client, classe_id)
    lignes = client.select_many(
        "maquette_pedagogique",
        columns="id,etablissement_id,classe_id,matiere_id,coefficient,objectifs,annee_scolaire",
        filters={"classe_id": str(classe_id)},
    )
    noms = _matieres_noms_map(client)
    items = [
        MaquetteItemRead.model_validate(
            ligne | {"matiere_nom": noms.get(str(ligne.get("matiere_id")), "")}
        )
        for ligne in lignes
    ]
    items.sort(key=lambda item: (item.matiere_nom or "").casefold())
    return items


@router.post(
    "/{classe_id}/maquette",
    response_model=MaquetteItemRead,
    status_code=status.HTTP_201_CREATED,
    summary="Ajouter une matière au référentiel d'une classe",
)
def add_class_maquette_item(
    classe_id: UUID,
    donnees: MaquetteItemCreate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> MaquetteItemRead:
    classe = _classe_geree_ou_erreur(client, classe_id)
    matiere = client.select_one(
        "matiere",
        columns="id,nom",
        filters={"id": str(donnees.matiere_id)},
    )
    if matiere is None:
        raise NotFoundError(f"Matière {donnees.matiere_id} introuvable.")

    existantes = client.select_many(
        "maquette_pedagogique",
        columns="id,matiere_id",
        filters={"classe_id": str(classe_id), "matiere_id": str(donnees.matiere_id)},
    )
    if existantes:
        raise HTTPException(
            status_code=409,
            detail="Cette matière est déjà présente dans le référentiel de la classe.",
        )

    try:
        ligne = client.insert_one(
            "maquette_pedagogique",
            {
                "etablissement_id": str(classe["etablissement_id"]),
                "classe_id": str(classe_id),
                "matiere_id": str(donnees.matiere_id),
                "coefficient": donnees.coefficient,
                "objectifs": donnees.objectifs,
                "annee_scolaire": donnees.annee_scolaire,
            },
        )
    except UpstreamError as exc:
        _traduire_erreur_supabase(
            exc,
            forbidden_msg="Vous ne pouvez pas modifier le référentiel de cette classe.",
            not_found_msg="Classe ou matière introuvable.",
        )
    return MaquetteItemRead.model_validate(
        ligne | {"matiere_nom": str(matiere.get("nom", ""))}
    )


@router.post(
    "/{classe_id}/maquette/modele",
    response_model=list[MaquetteItemRead],
    summary="Préremplir le référentiel vide d'une classe d'après son niveau et sa série",
)
def apply_class_template(
    classe_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[MaquetteItemRead]:
    _classe_geree_ou_erreur(client, classe_id)
    classe = client.select_one("classe", columns="*", filters={"id": str(classe_id)})
    if classe is None:
        raise NotFoundError(f"Classe {classe_id} introuvable.")
    if client.select_many(
        "maquette_pedagogique", columns="id", filters={"classe_id": str(classe_id)}
    ):
        raise HTTPException(
            status_code=409,
            detail="Le référentiel de cette classe est déjà commencé : ajustez-le matière par matière.",
        )
    ajoutees = preremplir_referentiel(
        client,
        classe_id=str(classe_id),
        etablissement_id=str(classe["etablissement_id"]),
        niveau=str(classe.get("niveau") or ""),
        serie=classe.get("serie"),
        annee_scolaire=classe.get("annee_scolaire"),
    )
    if ajoutees == 0:
        raise HTTPException(
            status_code=422,
            detail="Aucun modèle pour ce niveau : ajoutez les matières à la main.",
        )
    return list_class_maquette(classe_id, client, current_user_id)


@router.delete(
    "/{classe_id}/maquette/{item_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Retirer une matière du référentiel d'une classe",
)
def delete_class_maquette_item(
    classe_id: UUID,
    item_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    _classe_geree_ou_erreur(client, classe_id)
    item = client.select_one(
        "maquette_pedagogique",
        columns="id,classe_id",
        filters={"id": str(item_id), "classe_id": str(classe_id)},
    )
    if item is None:
        raise NotFoundError(f"Entrée de maquette {item_id} introuvable.")
    try:
        client.delete_rows(
            "maquette_pedagogique",
            filters={"id": str(item_id), "classe_id": str(classe_id)},
        )
    except UpstreamError as exc:
        _traduire_erreur_supabase(
            exc,
            forbidden_msg="Vous n'êtes pas autorisé à modifier le référentiel de cette classe.",
            not_found_msg="Entrée de maquette introuvable.",
        )


@router.get(
    "/{classe_id}/trimestres",
    response_model=list[TrimestreRead],
    summary="Lister les périodes officielles d'une classe gérée",
)
def list_class_trimestres(
    classe_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[TrimestreRead]:
    _classe_geree_ou_erreur(client, classe_id)
    lignes = client.select_many(
        "trimestre",
        columns="id,classe_id,eleve_id,nom,date_debut,date_fin",
        filters={"classe_id": str(classe_id)},
    )
    lignes.sort(
        key=lambda ligne: (
            ligne.get("date_debut") is None,
            str(ligne.get("date_debut") or ""),
            str(ligne.get("nom", "")).casefold(),
        )
    )
    return [TrimestreRead.model_validate(ligne) for ligne in lignes]


@router.post(
    "/{classe_id}/trimestres",
    response_model=TrimestreRead,
    status_code=status.HTTP_201_CREATED,
    summary="Créer une période officielle pour une classe gérée",
)
def create_class_trimestre(
    classe_id: UUID,
    donnees: TrimestreClasseCreate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> TrimestreRead:
    _classe_geree_ou_erreur(client, classe_id)
    try:
        ligne = client.insert_one(
            "trimestre",
            donnees.model_dump(mode="json")
            | {"classe_id": str(classe_id), "eleve_id": None},
        )
    except UpstreamError as exc:
        _traduire_erreur_supabase(
            exc,
            forbidden_msg="Vous ne pouvez pas créer de période pour cette classe.",
            not_found_msg="Classe introuvable.",
        )
    return TrimestreRead.model_validate(ligne)


@router.delete(
    "/{classe_id}/trimestres/{trimestre_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Supprimer une période officielle d'une classe gérée",
)
def delete_class_trimestre(
    classe_id: UUID,
    trimestre_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    _classe_geree_ou_erreur(client, classe_id)
    ligne = client.select_one(
        "trimestre",
        columns="id,classe_id",
        filters={"id": str(trimestre_id), "classe_id": str(classe_id)},
    )
    if ligne is None:
        raise NotFoundError(f"Trimestre {trimestre_id} introuvable.")
    client.delete_rows(
        "trimestre",
        filters={"id": str(trimestre_id), "classe_id": str(classe_id)},
    )


@router.get(
    "/{classe_id}/emploi-du-temps",
    response_model=list[EmploiDuTempsRead],
    summary="Lister les créneaux officiels d'emploi du temps d'une classe",
)
def list_class_schedule(
    classe_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[EmploiDuTempsRead]:
    _classe_geree_ou_erreur(client, classe_id)
    lignes = client.select_many(
        "emploi_du_temps",
        columns="id,classe_id,matiere_id,jour_semaine,heure_debut,heure_fin,salle",
        filters={"classe_id": str(classe_id)},
    )
    noms = _matieres_noms_map(client)
    lignes.sort(key=lambda l: (int(l.get("jour_semaine", 0)), str(l.get("heure_debut", ""))))
    return [
        EmploiDuTempsRead.model_validate(
            ligne | {"matiere_nom": noms.get(str(ligne.get("matiere_id")), "") or None}
        )
        for ligne in lignes
    ]


@router.post(
    "/{classe_id}/emploi-du-temps",
    response_model=EmploiDuTempsRead,
    status_code=status.HTTP_201_CREATED,
    summary="Ajouter un créneau officiel à l'emploi du temps d'une classe",
)
def create_class_schedule_slot(
    classe_id: UUID,
    donnees: EmploiDuTempsCreate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> EmploiDuTempsRead:
    _classe_geree_ou_erreur(client, classe_id)
    matiere = client.select_one(
        "matiere",
        columns="id,nom",
        filters={"id": str(donnees.matiere_id)},
    )
    if matiere is None:
        raise NotFoundError(f"Matière {donnees.matiere_id} introuvable.")

    try:
        ligne = client.insert_one(
            "emploi_du_temps",
            {
                "classe_id": str(classe_id),
                "eleve_id": None,
                "matiere_id": str(donnees.matiere_id),
                "jour_semaine": donnees.jour_semaine,
                "heure_debut": donnees.heure_debut,
                "heure_fin": donnees.heure_fin,
                "salle": donnees.salle,
            },
        )
    except UpstreamError as exc:
        _traduire_erreur_supabase(
            exc,
            forbidden_msg="Vous ne pouvez pas modifier l'emploi du temps de cette classe.",
            not_found_msg="Classe ou matière introuvable.",
        )
    return EmploiDuTempsRead.model_validate(
        ligne | {"matiere_nom": str(matiere.get("nom", ""))}
    )


@router.delete(
    "/{classe_id}/emploi-du-temps/{creneau_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Supprimer un créneau officiel d'emploi du temps",
)
def delete_class_schedule_slot(
    classe_id: UUID,
    creneau_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    _classe_geree_ou_erreur(client, classe_id)
    creneau = client.select_one(
        "emploi_du_temps",
        columns="id,classe_id",
        filters={"id": str(creneau_id), "classe_id": str(classe_id)},
    )
    if creneau is None:
        raise NotFoundError(f"Créneau {creneau_id} introuvable.")
    client.delete_rows(
        "emploi_du_temps",
        filters={"id": str(creneau_id), "classe_id": str(classe_id)},
    )


@router.get(
    "/{classe_id}/notes",
    response_model=list[NoteOfficielleRead],
    summary="Lister les notes officielles d'une classe gérée",
)
def list_class_official_notes(
    classe_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[NoteOfficielleRead]:
    _classe_geree_ou_erreur(client, classe_id)
    inscriptions = client.select_many(
        "inscription_eleve_classe",
        columns="id,statut",
        filters={"classe_id": str(classe_id)},
    )
    # « ancien » : élève d'une année close, dont les notes restent consultables.
    inscription_ids = {
        str(item["id"]) for item in inscriptions if item.get("statut") in ("actif", "ancien")
    }
    if not inscription_ids:
        return []

    notes = client.select_in_complet(
        "note",
        "inscription_id",
        sorted(inscription_ids),
        columns=(
            "id,eleve_id,inscription_id,matiere_id,trimestre_id,valeur,"
            "coefficient,date_evaluation,type_evaluation,commentaire,"
            "saisie_par_utilisateur_id,evaluation_id"
        ),
        order="date_evaluation.desc,id",
    )
    return [NoteOfficielleRead.model_validate(note) for note in notes]


@router.delete(
    "/{classe_id}/notes/{note_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Supprimer une note officielle d'une classe gérée",
)
def delete_class_official_note(
    classe_id: UUID,
    note_id: UUID,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    _classe_geree_ou_erreur(client, classe_id)
    note = client.select_one(
        "note",
        columns="id,inscription_id,evaluation_id",
        filters={"id": str(note_id)},
    )
    if note is None or note.get("inscription_id") is None:
        raise NotFoundError(f"Note officielle {note_id} introuvable.")
    if note.get("evaluation_id") is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cette note se modifie dans son évaluation.",
        )
    inscription = client.select_one(
        "inscription_eleve_classe",
        columns="id,classe_id",
        filters={"id": str(note["inscription_id"]), "classe_id": str(classe_id)},
    )
    if inscription is None:
        raise ForbiddenError("Cette note n'appartient pas à cette classe.")
    client.delete_rows("note", filters={"id": str(note_id)})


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
