"""Code de classe, demandes d'entrée et professeur principal (0037).

Toutes les règles d'accès sont dans les fonctions SQL, appelées avec le JWT de
l'utilisateur ; ce routeur ne fait que traduire leurs refus en messages.
"""
from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, status
from pydantic import BaseModel, ConfigDict, StringConstraints

from app.core.errors import UpstreamError
from app.dependencies.auth import ActionLourde, CurrentUserId, DataClient
from app.services.rpc_ecole import appeler, appeler_liste

router = APIRouter(prefix="/classes", tags=["code-classe"])

_MESSAGES = {
    "annee_close": "L'année de cette classe est close : elle se consulte, mais ne se modifie plus.",
    "classe_non_geree": "Vous n'êtes pas autorisé à gérer cette classe.",
    "designation_reservee_admin": "Seul un administrateur de l'établissement désigne le professeur principal.",
    "professeur_hors_classe": "Ce professeur n'enseigne pas dans cette classe.",
    "validation_reservee": "Réservé à l'administration et au professeur principal de la classe.",
    "reserve_eleve": "Seul un compte élève peut rejoindre une classe.",
    "email_non_verifie": "Confirmez d'abord votre adresse e-mail.",
    "code_inconnu": "Ce code ne correspond à aucune classe. Vérifiez-le auprès de votre établissement.",
    "deja_inscrit": "Vous êtes déjà dans cette classe.",
    "deja_demande": "Vous avez déjà une demande en attente pour cette classe.",
    "trop_de_demandes": "Vous avez déjà 3 demandes en attente. Annulez-en une pour continuer.",
    "demande_introuvable": "Demande introuvable.",
    "demande_close": "Cette demande a déjà été traitée, annulée ou a expiré.",
}


class CodeSaisi(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20)]


class ApercuClasse(BaseModel):
    etablissement_nom: str
    ville: str
    classe_nom: str
    niveau: str
    annee_scolaire: str | None = None


class DemandeCreee(BaseModel):
    id: UUID


class MaDemande(BaseModel):
    id: UUID
    etablissement_nom: str
    classe_nom: str
    statut: Literal["en_attente", "refusee"]
    created_at: datetime


class DemandeAValider(BaseModel):
    id: UUID
    # None : aucune liste importée pour la classe (0039).
    sur_liste: bool | None = None
    nom: str | None = None
    prenom: str | None = None
    email: str
    created_at: datetime


class Decision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    accepter: bool


class CodeClasse(BaseModel):
    code: str | None = None
    peut_valider: bool


class ProfesseurClasse(BaseModel):
    professeur_id: UUID
    nom: str | None = None
    prenom: str | None = None
    specialite: str | None = None
    est_principal: bool


class DesignationPrincipal(BaseModel):
    model_config = ConfigDict(extra="forbid")

    professeur_id: UUID | None


def _rpc(client: DataClient, nom: str, parametres: dict[str, Any]) -> Any:
    return appeler(client, nom, parametres, _MESSAGES)


def _rpc_liste(client: DataClient, nom: str, parametres: dict[str, Any]) -> list[dict[str, Any]]:
    return appeler_liste(client, nom, parametres, _MESSAGES)


# ---------------------------------------------------------------- Côté élève


@router.post("/code/apercu", dependencies=[ActionLourde], response_model=ApercuClasse, summary="Voir la classe d'un code avant de demander")
def apercu(donnees: CodeSaisi, client: DataClient, current_user_id: CurrentUserId) -> ApercuClasse:
    lignes = _rpc_liste(client, "apercu_code_classe", {"p_code": donnees.code})
    if len(lignes) != 1:
        raise UpstreamError("La RPC apercu_code_classe a renvoyé un résultat inattendu.")
    return ApercuClasse.model_validate(lignes[0])


@router.post(
    "/demandes",
    dependencies=[ActionLourde],
    response_model=DemandeCreee,
    status_code=status.HTTP_201_CREATED,
    summary="Demander à entrer dans une classe avec son code",
)
def demander(donnees: CodeSaisi, client: DataClient, current_user_id: CurrentUserId) -> DemandeCreee:
    return DemandeCreee(id=_rpc(client, "demander_entree_classe", {"p_code": donnees.code}))


@router.get("/demandes", response_model=list[MaDemande], summary="Lister mes demandes d'entrée")
def mes_demandes(client: DataClient, current_user_id: CurrentUserId) -> list[MaDemande]:
    return [MaDemande.model_validate(l) for l in _rpc_liste(client, "lister_mes_demandes_classe", {})]


@router.post(
    "/demandes/{demande_id}/annuler",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Annuler ma demande d'entrée",
)
def annuler(demande_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> None:
    _rpc(client, "annuler_demande_classe", {"p_demande_id": str(demande_id)})


# -------------------------------------------------------- Côté établissement


@router.post(
    "/demandes/{demande_id}/decision",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Accepter ou refuser une demande d'entrée",
)
def decider(
    demande_id: UUID, donnees: Decision, client: DataClient, current_user_id: CurrentUserId
) -> None:
    _rpc(
        client,
        "traiter_demande_classe",
        {"p_demande_id": str(demande_id), "p_accepter": donnees.accepter},
    )


@router.get("/{classe_id}/demandes", response_model=list[DemandeAValider], summary="Demandes à valider")
def demandes_classe(
    classe_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> list[DemandeAValider]:
    parametres = {"p_classe_id": str(classe_id)}
    lignes = _rpc_liste(client, "lister_demandes_classe", parametres)
    if not lignes:
        return []
    sur_liste = {
        str(l["demande_id"]): l["sur_liste"]
        for l in _rpc_liste(client, "lister_demandes_liste", parametres)
    }
    return [
        DemandeAValider.model_validate(l | {"sur_liste": sur_liste.get(str(l["id"]))}) for l in lignes
    ]


@router.get("/{classe_id}/code", response_model=CodeClasse, summary="Lire le code d'une classe gérée")
def lire_code(classe_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> CodeClasse:
    lignes = _rpc_liste(client, "lire_code_classe", {"p_classe_id": str(classe_id)})
    if len(lignes) != 1:
        raise UpstreamError("La RPC lire_code_classe a renvoyé un résultat inattendu.")
    return CodeClasse.model_validate(lignes[0])


@router.post("/{classe_id}/code", response_model=CodeClasse, summary="Créer ou remplacer le code d'une classe")
def renouveler_code(classe_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> CodeClasse:
    code = _rpc(client, "renouveler_code_classe", {"p_classe_id": str(classe_id)})
    return CodeClasse(code=code, peut_valider=True)


@router.delete(
    "/{classe_id}/code", status_code=status.HTTP_204_NO_CONTENT, summary="Fermer le code d'une classe"
)
def fermer_code(classe_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> None:
    _rpc(client, "fermer_code_classe", {"p_classe_id": str(classe_id)})


@router.get(
    "/{classe_id}/professeurs", response_model=list[ProfesseurClasse], summary="Lister les professeurs d'une classe"
)
def professeurs(
    classe_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> list[ProfesseurClasse]:
    lignes = _rpc_liste(client, "lister_professeurs_classe", {"p_classe_id": str(classe_id)})
    return [ProfesseurClasse.model_validate(l) for l in lignes]


@router.put(
    "/{classe_id}/professeur-principal",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Désigner ou retirer le professeur principal",
)
def designer_principal(
    classe_id: UUID, donnees: DesignationPrincipal, client: DataClient, current_user_id: CurrentUserId
) -> None:
    _rpc(
        client,
        "designer_professeur_principal",
        {
            "p_classe_id": str(classe_id),
            "p_professeur_id": str(donnees.professeur_id) if donnees.professeur_id else None,
        },
    )
