"""Application FastAPI — GradeTrack-Evolve backend."""
from __future__ import annotations

import os

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.errors import AppError
from app.core.limite import TropDeRequetesError
from app.routers import (
    admin_onboarding,
    annee_scolaire,
    appel,
    bilan,
    bulletin,
    cahier,
    cours_classe,
    carnet,
    compte,
    etude,
    entraide,
    examen,
    exercice,
    exercice_classe,
    generation,
    lecon,
    equipe_direction,
    evaluation,
    moyenne,
    liste_classe,
    maitrise,
    classe,
    code_classe,
    famille,
    fiche_eleve,
    matiere,
    note,
    nouveaute,
    planification,
    planning,
    exports,
    messagerie,
    quiz_classe,
    rattrapage,
    recherche,
    recommandation,
    ressource,
    trimestre,
    suivi,
    supervision,
    tableau_bord,
)


def create_app() -> FastAPI:
    """Fabrique de l'application (facilite les tests)."""
    application = FastAPI(
        title="GradeTrack-Evolve API",
        version="0.1.0",
        description="Backend FastAPI — Phase 3 : Classe, Matière, Note, Trimestre.",
        # Le plan de l'API ne se lit que sur l'ordinateur de développement.
        **({} if os.getenv("DOCS_API") == "1" else {"openapi_url": None, "docs_url": None, "redoc_url": None}),
    )

    # CORS : le frontend Next.js (localhost:3000/3001) appelle cette API depuis
    # le navigateur avec un en-tête Authorization — les origines sont explicites.
    origines_autorisees = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINES",
            "http://localhost:3000,http://127.0.0.1:3000,http://localhost:3001,http://127.0.0.1:3001",
        ).split(",")
        if origin.strip()
    ]
    application.add_middleware(
        CORSMiddleware,
        allow_origins=origines_autorisees,
        allow_origin_regex=r"^https://grade-track-evolve(?:-[a-z0-9-]+)?\.vercel\.app$",
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
        # Durée maximale admise par Chrome : une seule question préalable par adresse.
        max_age=7200,
    )

    @application.exception_handler(AppError)
    async def handle_app_error(_: Request, exc: AppError) -> JSONResponse:
        attente = {"Retry-After": str(exc.attente)} if isinstance(exc, TropDeRequetesError) else None
        return JSONResponse(status_code=exc.status_code, content=exc.to_payload(), headers=attente)

    application.include_router(matiere.router)
    application.include_router(admin_onboarding.router)
    application.include_router(annee_scolaire.router)
    # Avant classe.router : « /classes/demandes » ne doit pas tomber sur « /classes/{classe_id} ».
    application.include_router(equipe_direction.router)
    application.include_router(evaluation.router)
    application.include_router(moyenne.router)
    application.include_router(nouveaute.router)
    application.include_router(cahier.router)
    application.include_router(cours_classe.router)
    application.include_router(quiz_classe.router)
    application.include_router(rattrapage.router)
    application.include_router(messagerie.router)
    application.include_router(exports.router)
    application.include_router(supervision.router)
    application.include_router(appel.router)
    application.include_router(bilan.router)
    application.include_router(bulletin.router)
    application.include_router(bulletin.famille)
    application.include_router(liste_classe.router)
    application.include_router(fiche_eleve.router)
    application.include_router(code_classe.router)
    application.include_router(classe.router)
    application.include_router(famille.router)
    application.include_router(trimestre.router)
    application.include_router(note.router)
    application.include_router(recommandation.router)
    application.include_router(planification.router)
    application.include_router(planning.router)
    application.include_router(ressource.router)
    application.include_router(recherche.router)
    application.include_router(suivi.router)
    application.include_router(tableau_bord.router)
    application.include_router(carnet.router)
    application.include_router(etude.router)
    application.include_router(generation.router)
    application.include_router(lecon.router)
    application.include_router(exercice.router)
    application.include_router(exercice_classe.router)
    application.include_router(entraide.router)
    application.include_router(examen.router)
    application.include_router(maitrise.router)
    application.include_router(compte.router)

    @application.get("/health", tags=["systeme"], summary="Sonde de disponibilité")
    def health() -> dict[str, str]:
        # Version en ligne, donnée par Render : dit si le dernier envoi est arrivé.
        return {"status": "ok", "version": os.getenv("RENDER_GIT_COMMIT", "")[:7] or "locale"}

    return application


app = create_app()
