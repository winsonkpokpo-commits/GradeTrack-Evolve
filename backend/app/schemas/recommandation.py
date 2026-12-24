"""Schémas API des conseils personnels."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel


class ActionRecommandation(BaseModel):
    """Le geste proposé, et la page du site où le faire."""

    texte: str
    lien: str


class RecommandationRead(BaseModel):
    id: str
    type: Literal["conseil", "alerte"]
    titre: str
    contenu: str
    matiere_nom: str | None = None
    moyenne: float | None = None
    cible: float | None = None
    action: ActionRecommandation
