"""Catalogue de ressources extrascolaires et feedback privé."""
from __future__ import annotations

import unicodedata
from typing import Any
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status

from app.dependencies.auth import CurrentUserId, DataClient
from app.db.rest_client import SupabaseRestClient
from app.schemas.ressource import (
    FeedbackRessourceCreate,
    FeedbackRessourceRead,
    RessourceRead,
    SuggestionRessourcesRead,
)
from app.services.eleve import get_profil_eleve
from app.services.ressource import (
    construire_suggestions,
    correspond_matiere,
    correspond_niveau,
    niveau_canonique,
)

router = APIRouter(prefix="/ressources", tags=["ressources"])

_RESSOURCE_COLUMNS = (
    "id,titre,url,categorie,description,matiere_id,tags,matieres,niveaux"
)
_FEEDBACK_COLUMNS = "id,ressource_id,utile"


def _normaliser(texte: str) -> str:
    sans_accents = unicodedata.normalize("NFKD", texte)
    sans_marques = "".join(
        caractere
        for caractere in sans_accents
        if not unicodedata.combining(caractere)
    )
    return sans_marques.casefold()


def _ressources_avec_feedback(
    client: SupabaseRestClient, eleve_id: str
) -> list[dict[str, Any]]:
    """Catalogue public, avec le seul avis de l'élève courant."""
    ressources = client.select_many(
        "ressource",
        columns=_RESSOURCE_COLUMNS,
        order="titre.asc",
    )
    feedbacks = client.select_many(
        "feedback_ressource",
        columns=_FEEDBACK_COLUMNS,
        filters={"eleve_id": eleve_id},
    )
    feedback_par_ressource = {
        str(ligne["ressource_id"]): ligne["utile"] for ligne in feedbacks
    }
    return [
        dict(ligne)
        | {
            "tags": ligne.get("tags") or [],
            "matieres": ligne.get("matieres") or [],
            "niveaux": ligne.get("niveaux") or [],
            "feedback_utile": feedback_par_ressource.get(str(ligne["id"])),
        }
        for ligne in ressources
    ]


@router.get(
    "",
    response_model=list[RessourceRead],
    summary="Lister les ressources et mes retours",
)
def list_ressources(
    client: DataClient,
    current_user_id: CurrentUserId,
    q: str | None = Query(default=None, max_length=100),
    tag: str | None = Query(default=None, max_length=50),
    matiere: str | None = Query(default=None, max_length=10, pattern=r"^[A-Za-z0-9]+$"),
    niveau: str | None = Query(default=None, max_length=20),
) -> list[RessourceRead]:
    """Liste les ressources publiques, filtrables par mot-clé, thème, matière
    (code du référentiel) et niveau ; une ressource sans matière ou sans niveau
    convient à tous."""
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    terme = _normaliser(q.strip()) if q and q.strip() else None
    tag_cible = _normaliser(tag.strip()) if tag and tag.strip() else None
    code_cible = matiere.strip().upper() if matiere and matiere.strip() else None
    niveau_cible = None
    if niveau and niveau.strip():
        niveau_cible = niveau_canonique(niveau)
        if niveau_cible is None:
            raise HTTPException(status_code=422, detail="Niveau inconnu.")

    resultat: list[dict[str, Any]] = []
    for ligne in _ressources_avec_feedback(client, eleve_id):
        tags = ligne["tags"]
        if tag_cible and not any(_normaliser(valeur) == tag_cible for valeur in tags):
            continue
        if not correspond_matiere(ligne, code_cible):
            continue
        if not correspond_niveau(ligne, niveau_cible):
            continue
        texte_recherche = _normaliser(
            " ".join(
                [
                    str(ligne.get("titre") or ""),
                    str(ligne.get("categorie") or ""),
                    str(ligne.get("description") or ""),
                    " ".join(tags),
                ]
            )
        )
        if terme and terme not in texte_recherche:
            continue
        resultat.append(ligne)
    return [RessourceRead.model_validate(ligne) for ligne in resultat]


@router.get(
    "/suggestions",
    response_model=list[SuggestionRessourcesRead],
    summary="Ressources pour mes matières sous 10/20",
)
def list_suggestions(
    client: DataClient,
    current_user_id: CurrentUserId,
) -> list[SuggestionRessourcesRead]:
    """Pour chaque matière où la moyenne pondérée de l'élève est sous 10/20,
    propose jusqu'à trois ressources de cette matière et de son niveau."""
    eleve = get_profil_eleve(client, current_user_id)
    eleve_id = str(eleve["id"])
    notes = client.select_many(
        "note",
        columns="matiere_id,valeur,coefficient",
        filters={"eleve_id": eleve_id},
    )
    if not notes:
        return []
    profil = client.select_one("eleve", columns="niveau", filters={"id": eleve_id})
    matieres = client.select_many("matiere", columns="id,nom,code")
    suggestions = construire_suggestions(
        notes=notes,
        matieres=matieres,
        ressources=_ressources_avec_feedback(client, eleve_id),
        niveau=niveau_canonique((profil or {}).get("niveau")),
    )
    return [SuggestionRessourcesRead.model_validate(s) for s in suggestions]


@router.post(
    "/{ressource_id}/feedback",
    response_model=FeedbackRessourceRead,
    status_code=status.HTTP_200_OK,
    summary="Enregistrer mon avis sur une ressource",
)
def save_feedback(
    ressource_id: UUID,
    donnees: FeedbackRessourceCreate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> FeedbackRessourceRead:
    """Crée ou met à jour le feedback de l'élève sans accepter son identifiant."""
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    ressource = client.select_one(
        "ressource",
        columns="id",
        filters={"id": str(ressource_id)},
    )
    if ressource is None:
        raise HTTPException(status_code=404, detail="Ressource introuvable.")

    filtres = {"eleve_id": eleve_id, "ressource_id": str(ressource_id)}
    existant = client.select_one(
        "feedback_ressource",
        columns=_FEEDBACK_COLUMNS,
        filters=filtres,
    )
    if existant is None:
        ligne = client.insert_one(
            "feedback_ressource",
            filtres | donnees.model_dump(mode="json"),
        )
    else:
        mises_a_jour = client.update_rows(
            "feedback_ressource",
            donnees.model_dump(mode="json"),
            filters={"id": str(existant["id"]), "eleve_id": eleve_id},
        )
        if not mises_a_jour:
            raise HTTPException(status_code=404, detail="Feedback introuvable.")
        ligne = mises_a_jour[0]
    return FeedbackRessourceRead.model_validate(ligne)
