"""Logo, photos et matricules (0053). Droits et contrôle des images en SQL."""
from __future__ import annotations

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, status
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.core.errors import UpstreamError
from app.dependencies.auth import CurrentUserId, DataClient
from app.services.rpc_ecole import appeler

router = APIRouter(tags=["fiches-eleves"])

_MESSAGES = {
    "classe_non_geree": "Vous n'avez pas accès aux fiches de cette classe.",
    "liste_reservee": "Réservé à la direction et au professeur principal de la classe.",
    "logo_reserve": "Seuls le directeur et le censeur peuvent changer le logo.",
    "annee_close": "L'année de cette classe est close : elle se consulte, mais ne se modifie plus.",
    "matricule_invalide": "Matricule trop long : 30 caractères au plus.",
    "matricule_deja_pris": "Un autre élève de la classe porte déjà ce matricule.",
    "image_invalide": "Image refusée : choisissez une photo JPEG, PNG ou WebP plus légère.",
    "parent_link_required": "Aucun lien actif avec cet élève.",
}


class FicheEleve(BaseModel):
    inscription_id: UUID
    nom: str | None = None
    prenom: str | None = None
    actif: bool
    matricule: str | None = None
    photo: str | None = None


class FichesClasse(BaseModel):
    peut_gerer: bool
    logo: str | None = None
    eleves: list[FicheEleve]


class ImageRead(BaseModel):
    image: str | None = None


class ImageUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # null : l'image est retirée. La forme exacte est contrôlée en base.
    image: str | None = Field(max_length=120_000, pattern=r"^data:image/(png|jpeg|webp);base64,")


class MatriculeUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    matricule: Annotated[str, StringConstraints(strip_whitespace=True, max_length=30)] | None


class ImagesFamille(BaseModel):
    # Bulletin -> établissement, puis images par établissement.
    bulletins: dict[UUID, UUID]
    logos: dict[UUID, str]
    photos: dict[UUID, str]


def _objet(client: Any, nom: str, parametres: dict[str, Any]) -> dict[str, Any]:
    resultat = appeler(client, nom, parametres, _MESSAGES)
    if not isinstance(resultat, dict):
        raise UpstreamError(f"La RPC {nom} a renvoyé un résultat inattendu.")
    return resultat


@router.get("/classes/{classe_id}/fiches", response_model=FichesClasse, summary="Photos et matricules")
def lire_fiches(classe_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> FichesClasse:
    return FichesClasse.model_validate(
        _objet(client, "lire_fiches_classe", {"p_classe_id": str(classe_id)})
    )


@router.put(
    "/classes/{classe_id}/fiches/{inscription_id}/photo",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Changer ou retirer la photo d'un élève",
)
def ecrire_photo(
    classe_id: UUID,
    inscription_id: UUID,
    donnees: ImageUpdate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    parametres = {"p_inscription_id": str(inscription_id), "p_image": donnees.image}
    appeler(client, "enregistrer_photo", parametres, _MESSAGES)


@router.put(
    "/classes/{classe_id}/fiches/{inscription_id}/matricule",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Écrire le matricule d'un élève",
)
def ecrire_matricule(
    classe_id: UUID,
    inscription_id: UUID,
    donnees: MatriculeUpdate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    parametres = {"p_inscription_id": str(inscription_id), "p_matricule": donnees.matricule}
    appeler(client, "enregistrer_matricule", parametres, _MESSAGES)


@router.get("/etablissements/{etablissement_id}/logo", response_model=ImageRead, summary="Logo de l'école")
def lire_logo(etablissement_id: UUID, client: DataClient, current_user_id: CurrentUserId) -> ImageRead:
    return ImageRead.model_validate(
        _objet(client, "lire_logo", {"p_etablissement_id": str(etablissement_id)})
    )


@router.put(
    "/etablissements/{etablissement_id}/logo",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Changer ou retirer le logo de l'école",
)
def ecrire_logo(
    etablissement_id: UUID, donnees: ImageUpdate, client: DataClient, current_user_id: CurrentUserId
) -> None:
    parametres = {"p_etablissement_id": str(etablissement_id), "p_image": donnees.image}
    appeler(client, "enregistrer_logo", parametres, _MESSAGES)


@router.get("/mes-bulletins/images", response_model=ImagesFamille, summary="Logo et photo des bulletins publiés")
def images_famille(
    client: DataClient, current_user_id: CurrentUserId, eleve_id: UUID | None = None
) -> ImagesFamille:
    return ImagesFamille.model_validate(
        _objet(client, "images_mes_bulletins", {"p_eleve_id": str(eleve_id) if eleve_id else None})
    )
