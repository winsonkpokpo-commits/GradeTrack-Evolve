"""Bulletins et conseil de classe (0045). Calculs, verrous et règles d'accès en SQL."""
from __future__ import annotations

from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, status
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.core.errors import UpstreamError
from app.dependencies.auth import CurrentUserId, DataClient
from app.services.rpc_ecole import appeler, appeler_liste

router = APIRouter(prefix="/classes/{classe_id}/bulletins", tags=["bulletins"])
famille = APIRouter(tags=["bulletins"])

_MESSAGES = {
    "classe_non_geree": "Vous n'avez pas accès aux bulletins de cette classe.",
    "matiere_non_attribuee": "Seul le professeur de cette matière écrit ses appréciations.",
    "conseil_reserve": "Seuls le professeur principal et la direction remplissent le conseil de classe.",
    "cloture_reservee": "Seuls le directeur et le censeur peuvent faire cela.",
    "annee_close": "L'année de cette classe est close : elle se consulte, mais ne se modifie plus.",
    "periode_close": "Cette période est close. La direction peut la rouvrir pour corriger.",
    "periode_ouverte": "Clôturez la période avant de publier les bulletins.",
    "periode_invalide": "Choisissez une période de cette classe.",
    "periode_precedente_ouverte": "Clôturez d'abord la période précédente.",
    "periode_suivante_close": "Rouvrez d'abord la période suivante.",
    "moyennes_incompletes": "Il manque des notes : complétez les matières signalées dans la vue d'ensemble.",
    "aucun_bulletin": "Aucun élève n'a de moyenne sur cette période.",
    "motif_requis": "Indiquez le motif de la réouverture (3 à 200 caractères).",
    "eleve_hors_classe": "Un élève n'est plus inscrit dans la classe. Actualisez la page.",
    "appreciation_invalide": "Appréciation invalide : 200 caractères au plus.",
    "conseil_invalide": "Saisie du conseil invalide. Vérifiez les champs signalés.",
    "reglages_invalides": "Seuils invalides : tableau d'honneur, puis encouragements, puis félicitations, entre 0 et 20.",
    "parent_link_required": "Aucun lien actif avec cet élève.",
}

Etat = Literal["complete", "provisoire", "incomplete", "dispense"]
Distinction = Literal["tableau_honneur", "encouragements", "felicitations"]
Sanction = Literal["avertissement_travail", "avertissement_conduite", "blame"]
Decision = Literal["passe", "redouble", "exclu"]
Groupe = Literal["litteraires", "scientifiques", "autres"]


class EcoleBulletin(BaseModel):
    nom: str
    ville: str | None = None
    commune: str | None = None
    departement: str | None = None
    entete: str | None = None


class PeriodeBulletin(BaseModel):
    rang: int
    nom: str
    derniere: bool
    calendrier: Literal["trimestre", "semestre"]


class ClasseBulletin(BaseModel):
    nom: str
    niveau: str | None = None
    serie: str | None = None
    effectif: int
    professeur_principal: str | None = None
    # Élèves classés, puis moyennes extrêmes et moyenne de la classe.
    classes: int
    min: float | None = None
    max: float | None = None
    moyenne: float | None = None


class EleveBulletin(BaseModel):
    nom: str | None = None
    prenom: str | None = None
    date_naissance: date | None = None
    matricule: str | None = None


class LigneBulletin(BaseModel):
    matiere_id: UUID
    nom: str
    # Absent des bulletins clôturés avant 0053.
    groupe: Groupe | None = None
    coefficient: float
    interrogations: float | None = None
    devoirs: list[float]
    composition: float | None = None
    moyenne: float | None = None
    rang: int | None = None
    ex_aequo: bool
    etat: Etat
    min: float | None = None
    max: float | None = None
    moyenne_classe: float | None = None
    professeur: str | None = None
    appreciation: str | None = None
    # Texte du professeur ; absent quand l'appréciation est automatique.
    appreciation_saisie: str | None = None


class MoyenneGroupe(BaseModel):
    groupe: Groupe
    moyenne: float
    coefficients: float


class BilanPeriode(BaseModel):
    rang_periode: int
    nom: str
    moyenne: float | None = None
    rang: int | None = None
    ex_aequo: bool


class BilanAnnuel(BaseModel):
    moyenne: float | None = None
    rang: int | None = None
    ex_aequo: bool
    etat: Etat


class ContenuBulletin(BaseModel):
    ecole: EcoleBulletin
    annee: str | None = None
    periode: PeriodeBulletin
    classe: ClasseBulletin
    eleve: EleveBulletin
    matieres: list[LigneBulletin]
    groupes: list[MoyenneGroupe] = []
    points: float | None = None
    coefficients: float | None = None
    moyenne: float | None = None
    rang: int | None = None
    ex_aequo: bool
    etat: Etat
    bilans: list[BilanPeriode]
    annuelle: BilanAnnuel | None = None
    appreciation: str | None = None
    distinction: Distinction | None = None
    sanction: Sanction | None = None
    decision: Decision | None = None
    heures_absence: int | None = None


class BulletinEleve(BaseModel):
    inscription_id: UUID
    contenu: ContenuBulletin
    # null : distinction proposée d'après la moyenne.
    distinction_choisie: Literal["aucune"] | Distinction | None = None
    # null : heures calculées d'après les appels (0046).
    heures_saisies: int | None = None


class DroitsBulletins(BaseModel):
    cloturer: bool
    conseil: bool
    matieres: list[UUID]


class ReglagesUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    entete: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] | None = None
    tableau_honneur: float = Field(ge=0, le=20)
    encouragements: float = Field(ge=0, le=20)
    felicitations: float = Field(ge=0, le=20)
    passage: float = Field(ge=0, le=20)


class ReglagesRead(ReglagesUpdate):
    model_config = ConfigDict(extra="ignore")

    etablissement_id: UUID


class ActionBulletin(BaseModel):
    action: Literal["cloture", "reouverture", "publication", "retrait"]
    motif: str | None = None
    cree_le: datetime
    auteur: str | None = None


class BulletinsRead(BaseModel):
    close_le: datetime | None = None
    publiee_le: datetime | None = None
    derniere: bool
    droits: DroitsBulletins
    reglages: ReglagesRead
    journal: list[ActionBulletin]
    eleves: list[BulletinEleve]


class AppreciationEleve(BaseModel):
    model_config = ConfigDict(extra="forbid")

    inscription_id: UUID
    # Vide : retour à l'appréciation automatique.
    texte: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] | None


class AppreciationsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    lignes: list[AppreciationEleve] = Field(min_length=1, max_length=300)


class ConseilEleve(BaseModel):
    model_config = ConfigDict(extra="forbid")

    inscription_id: UUID
    appreciation: Annotated[str, StringConstraints(strip_whitespace=True, max_length=400)] | None = None
    distinction: Literal["aucune"] | Distinction | None = None
    sanction: Sanction | None = None
    decision: Decision | None = None
    heures_absence: int | None = Field(default=None, ge=0, le=999)


class ConseilUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    lignes: list[ConseilEleve] = Field(min_length=1, max_length=300)


class ClotureUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    close: bool
    motif: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] | None = None

    @model_validator(mode="after")
    def _motif_de_reouverture(self) -> ClotureUpdate:
        if not self.close and len(self.motif or "") < 3:
            raise ValueError("Indiquez le motif de la réouverture.")
        return self


class PublicationBulletins(BaseModel):
    model_config = ConfigDict(extra="forbid")

    publier: bool


class BulletinPublie(BaseModel):
    id: UUID
    publie_le: datetime
    contenu: ContenuBulletin


@router.get("/{trimestre_id}", response_model=BulletinsRead, summary="Lire les bulletins d'une période")
def lire(
    classe_id: UUID, trimestre_id: UUID, client: DataClient, current_user_id: CurrentUserId
) -> BulletinsRead:
    resultat = appeler(
        client,
        "lire_bulletins",
        {"p_classe_id": str(classe_id), "p_trimestre_id": str(trimestre_id)},
        _MESSAGES,
    )
    if not isinstance(resultat, dict):
        raise UpstreamError("La RPC lire_bulletins a renvoyé un résultat inattendu.")
    return BulletinsRead.model_validate(resultat)


@router.put(
    "/{trimestre_id}/appreciations/{matiere_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Écrire les appréciations d'une matière",
)
def ecrire_appreciations(
    classe_id: UUID,
    trimestre_id: UUID,
    matiere_id: UUID,
    donnees: AppreciationsUpdate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    appeler(
        client,
        "enregistrer_appreciations",
        {
            "p_trimestre_id": str(trimestre_id),
            "p_matiere_id": str(matiere_id),
            "p_lignes": [ligne.model_dump(mode="json") for ligne in donnees.lignes],
        },
        _MESSAGES,
    )


@router.put(
    "/{trimestre_id}/conseil",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Enregistrer les décisions du conseil de classe",
)
def ecrire_conseil(
    classe_id: UUID,
    trimestre_id: UUID,
    donnees: ConseilUpdate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    appeler(
        client,
        "enregistrer_conseil",
        {
            "p_trimestre_id": str(trimestre_id),
            "p_lignes": [ligne.model_dump(mode="json") for ligne in donnees.lignes],
        },
        _MESSAGES,
    )


@router.put(
    "/{trimestre_id}/cloture",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Clôturer ou rouvrir une période",
)
def cloturer(
    classe_id: UUID,
    trimestre_id: UUID,
    donnees: ClotureUpdate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    if donnees.close:
        appeler(client, "cloturer_periode", {"p_trimestre_id": str(trimestre_id)}, _MESSAGES)
    else:
        appeler(
            client,
            "rouvrir_periode",
            {"p_trimestre_id": str(trimestre_id), "p_motif": donnees.motif},
            _MESSAGES,
        )


@router.put(
    "/{trimestre_id}/publication",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Publier les bulletins aux familles, ou les retirer",
)
def publier(
    classe_id: UUID,
    trimestre_id: UUID,
    donnees: PublicationBulletins,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    appeler(
        client,
        "publier_bulletins",
        {"p_trimestre_id": str(trimestre_id), "p_publier": donnees.publier},
        _MESSAGES,
    )


@famille.put(
    "/etablissements/{etablissement_id}/reglages-bulletins",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Régler l'en-tête et les seuils des bulletins",
)
def regler(
    etablissement_id: UUID,
    donnees: ReglagesUpdate,
    client: DataClient,
    current_user_id: CurrentUserId,
) -> None:
    appeler(
        client,
        "regler_bulletins",
        {"p_etablissement_id": str(etablissement_id)}
        | {f"p_{champ}": valeur for champ, valeur in donnees.model_dump().items()},
        _MESSAGES,
    )


@famille.get("/mes-bulletins", response_model=list[BulletinPublie], summary="Lire les bulletins publiés")
def mes_bulletins(
    client: DataClient, current_user_id: CurrentUserId, eleve_id: UUID | None = None
) -> list[BulletinPublie]:
    """Ceux de l'élève connecté ou, avec ``eleve_id``, ceux d'un enfant suivi."""
    lignes = appeler_liste(
        client, "mes_bulletins", {"p_eleve_id": str(eleve_id) if eleve_id else None}, _MESSAGES
    )
    return [BulletinPublie.model_validate(ligne) for ligne in lignes]
