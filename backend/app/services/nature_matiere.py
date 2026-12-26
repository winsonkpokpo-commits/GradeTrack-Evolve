"""Toutes les matières ne se travaillent pas avec une leçon et un quiz : sport, arts, conduite."""
from __future__ import annotations

import re
from typing import Literal

from app.services.ressource import normaliser

Nature = Literal["ecrite", "sport", "art", "conduite"]

_MOTIFS: tuple[tuple[Nature, str], ...] = (
    ("conduite", r"^(conduite|comportement|discipline)\b"),
    ("sport", r"\b(eps|sport|sports|sportive|sportives|gymnastique)\b"),
    ("art", r"\b(musique|musicale|dessin|arts? plastiques?|arts? visuels?|education artistique|theatre|danse)\b"),
)


def nature(nom: str) -> Nature:
    texte = normaliser(nom)
    return next((n for n, motif in _MOTIFS if re.search(motif, texte)), "ecrite")


def est_ecrite(nom: str) -> bool:
    return nature(nom) == "ecrite"
