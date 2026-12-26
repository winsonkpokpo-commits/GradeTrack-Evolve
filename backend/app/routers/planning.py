"""Planning proposé, validé par l'élève, puis détaillé par Eureka."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field

from app.core.errors import AppError, UpstreamError
from app.dependencies.auth import CurrentUserId, DataClient
from app.routers.examen import lire_examens
from app.routers.generation import ClientIaDep, _rendre, _reserver
from app.routers.planification import (
    _SEANCE_COLUMNS,
    _disponibilites_eleve,
    _plan_eleve,
    _valider_seance,
)
from app.schemas.planification import PlanEtudeRead, SeanceRead, SeanceValidee
from app.services.eleve import get_profil_eleve
from app.services.ia import IaIndisponibleError, detailler_seances
from app.services.maitrise import lire_maitrise
from app.services.planning import disponibilites_supposees, jour_mois, proposer

router = APIRouter(prefix="/planning", tags=["planification"])

PUCE = "• "


class SeanceProposee(BaseModel):
    matiere: str
    titre: str
    objectif: str
    raison: str
    date_session: date
    heure_debut: time
    heure_fin: time
    lien: str
    remplace: UUID | None


class PropositionRead(BaseModel):
    date_debut: date
    date_fin: date
    # Vrai si l'élève n'a indiqué aucun moment libre.
    creneaux_supposes: bool
    seances: list[SeanceProposee]
    # Travaux sans moment libre avant leur échéance.
    sans_place: list[str]
    # Selon les séances des sept derniers jours : semaine allégée, ou une révision de plus.
    ajustement: Literal["allege", "renforce"] | None
    seances_faites: int
    seances_prevues: int


class PlanningValide(BaseModel):
    model_config = ConfigDict(extra="forbid")

    seances: list[SeanceValidee] = Field(min_length=1, max_length=20)


def maintenant_benin() -> datetime:
    return datetime.now(timezone(timedelta(hours=1))).replace(tzinfo=None)


def _seances_eleve(client: DataClient, eleve_id: str) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    plans = client.select_many("plan_etude", columns="id", filters={"eleve_id": eleve_id})
    ids = {str(p["id"]) for p in plans}
    seances = client.select_many("seance_etude", columns=_SEANCE_COLUMNS)
    return plans, [s for s in seances if str(s["plan_etude_id"]) in ids]


@router.get("/proposition", response_model=PropositionRead, summary="La semaine proposée, à valider")
def lire_proposition(
    client: DataClient,
    current_user_id: CurrentUserId,
    rythme: Literal["leger", "normal", "intense"] = "normal",
) -> PropositionRead:
    maintenant = maintenant_benin()
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    with ThreadPoolExecutor(max_workers=6) as executeur:
        disponibilites = executeur.submit(_disponibilites_eleve, client, eleve_id)
        cours = executeur.submit(client.rpc, "lister_emploi_du_temps_scolaire_eleve", {})
        cahier = executeur.submit(client.rpc, "mon_cahier", {"p_eleve_id": None})
        seances = executeur.submit(_seances_eleve, client, eleve_id)
        maitrise = executeur.submit(lire_maitrise, client, eleve_id)
        examens = executeur.submit(lire_examens, client, eleve_id, maintenant.date())
    if not isinstance(cours.result(), list) or not isinstance(cahier.result(), dict):
        raise UpstreamError("Les cours ou le cahier de texte ont renvoyé un résultat inattendu.")
    return PropositionRead.model_validate(
        proposer(
            maintenant=maintenant,
            disponibilites=disponibilites.result(),
            cours=cours.result(),
            seances=seances.result()[1],
            travaux=cahier.result().get("travaux") or [],
            maitrise=maitrise.result()[0],
            examens=examens.result(),
            rythme=rythme,
        )
    )


@router.post(
    "", response_model=PlanEtudeRead, status_code=status.HTTP_201_CREATED, summary="Valider la semaine proposée"
)
def valider_planning(
    donnees: PlanningValide, client: DataClient, current_user_id: CurrentUserId
) -> PlanEtudeRead:
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    jours = [s.date_session for s in donnees.seances]
    plan = {
        "eleve_id": eleve_id,
        "titre": f"Semaine du {jour_mois(min(jours))}",
        "type_periode": "hebdomadaire",
        "date_debut": min(jours).isoformat(),
        "date_fin": max(jours).isoformat(),
        "contenu": None,
        "statut": "actif",
    }
    aujourd_hui = maintenant_benin().date()
    if min(jours) < aujourd_hui:
        raise HTTPException(status_code=422, detail="Cette proposition n'est plus à jour. Actualisez la page.")

    disponibilites = _disponibilites_eleve(client, eleve_id)
    a_creer: list[dict[str, Any]] = []
    if not disponibilites:
        # Les moments supposés deviennent ceux de l'élève : il les voit et les change ensuite.
        a_creer = [
            d | {"eleve_id": eleve_id}
            for d in disponibilites_supposees()
            if d["jour_semaine"] in {j.isoweekday() for j in jours}
        ]
        disponibilites = a_creer
    plans, seances = _seances_eleve(client, eleve_id)
    # Tout est vérifié avant la première écriture. Seule une séance manquée se remplace.
    manquees = {
        str(s["id"]) for s in seances if s["statut"] == "prevue" and str(s["date_session"]) < aujourd_hui.isoformat()
    }
    remplacees = {str(s.remplace) for s in donnees.seances if s.remplace} & manquees
    for seance in donnees.seances:
        _valider_seance(seance, plan, disponibilites, seances, [*plans, {"id": "nouveau"}])
        seances.append(seance.model_dump(mode="json") | {"plan_etude_id": "nouveau", "statut": "prevue"})

    if a_creer:
        client.insert_many("disponibilite_eleve", a_creer)
    ligne = client.insert_one("plan_etude", plan)
    try:
        client.insert_many(
            "seance_etude",
            [
                s.model_dump(mode="json", exclude={"remplace"}) | {"plan_etude_id": str(ligne["id"]), "statut": "prevue"}
                for s in donnees.seances
            ],
        )
    except AppError:
        client.delete_rows("plan_etude", filters={"id": str(ligne["id"]), "eleve_id": eleve_id})
        raise
    for seance_id in sorted(remplacees):
        client.update_rows("seance_etude", {"statut": "annulee"}, filters={"id": seance_id})
    return PlanEtudeRead.model_validate(ligne)


@router.post(
    "/{plan_id}/etapes", response_model=list[SeanceRead], summary="Détailler chaque séance en étapes (IA)"
)
def detailler_planning(
    plan_id: UUID, client: DataClient, current_user_id: CurrentUserId, client_ia: ClientIaDep
) -> list[SeanceRead]:
    if client_ia is None:
        raise IaIndisponibleError("Eureka n'est pas encore activée sur ce serveur.")
    eleve_id = str(get_profil_eleve(client, current_user_id)["id"])
    _plan_eleve(client, plan_id, eleve_id)
    filtre = {"plan_etude_id": str(plan_id)}
    lignes = client.select_many("seance_etude", columns=_SEANCE_COLUMNS, order="date_session.asc", filters=filtre)
    lignes.sort(key=lambda l: (str(l["date_session"]), str(l["heure_debut"])))
    a_detailler = [
        l for l in lignes if l["statut"] == "prevue" and PUCE not in str(l.get("objectif") or "")
    ][:20]
    if a_detailler:
        _reserver(client)
        try:
            etapes = detailler_seances(client_ia, [_pour_eureka(l) for l in a_detailler])
        except AppError:
            _rendre(client)
            raise
        if not etapes:
            _rendre(client)
            raise IaIndisponibleError("Eureka n'a pas su détailler ces séances.")
        for numero, liste in etapes.items():
            ligne = a_detailler[numero]
            puces = "\n".join(PUCE + etape for etape in liste)
            ligne["objectif"] = f"{ligne.get('objectif') or ''}\n{puces}".strip()
            client.update_rows(
                "seance_etude", {"objectif": ligne["objectif"]}, filters=filtre | {"id": str(ligne["id"])}
            )
    return [SeanceRead.model_validate(l) for l in lignes]


def _pour_eureka(ligne: dict[str, Any]) -> tuple[str, int, str]:
    debut, fin = (time.fromisoformat(str(ligne[c])) for c in ("heure_debut", "heure_fin"))
    minutes = (fin.hour - debut.hour) * 60 + fin.minute - debut.minute
    return str(ligne["titre"]), minutes, str(ligne.get("objectif") or "")
