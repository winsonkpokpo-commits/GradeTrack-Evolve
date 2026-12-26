"""Matières de langue : une épreuve d'anglais s'écrit en anglais.

Le français reste seulement là où l'élève reprend les bases ou lit une explication d'erreur.
"""
from __future__ import annotations

from typing import Any

from app.db.rest_client import SupabaseRestClient

_PAR_CODE = {"ANG": "anglais", "LV2": "la langue étrangère du cours"}
_PAR_NOM = ("anglais", "espagnol", "allemand")


def langue_etudiee(client: SupabaseRestClient, matiere_id: Any) -> str | None:
    """« anglais », ou None si la matière n'est pas une langue étrangère."""
    if matiere_id is None:
        return None
    matiere = client.select_one("matiere", columns="id,nom,code", filters={"id": str(matiere_id)}) or {}
    # Les matières créées par un élève n'ont pas de code. « Espagnol (LV2) » : le nom est plus précis.
    nom = str(matiere.get("nom") or "").casefold()
    return next((langue for langue in _PAR_NOM if langue in nom), _PAR_CODE.get(str(matiere.get("code"))))


def _entete(langue: str) -> str:
    return f"\n\nMatière : langue étrangère ({langue}). Ces règles passent avant « en français » :"


_TOUT = (
    "TOUT est écrit dans la langue étudiée, comme dans une vraie épreuve : la situation, les consignes, les questions, "
    "les indices, le corrigé et la réponse. Aucun mot de français, sauf la phrase à traduire d'une question de traduction"
)
_BASES = (
    "les consignes, les indices et le corrigé peuvent être en français simple ; "
    "les textes et les phrases à travailler sont dans la langue étudiée"
)


def pour_trois_niveaux(systeme: str, langue: str | None) -> str:
    if langue is None:
        return systeme
    return (
        f"{systeme}{_entete(langue)}\n- \"titre\" : dans la langue étudiée.\n- \"bases\" : {_BASES}.\n"
        f"- \"consolider\" et \"approfondir\" : {_TOUT}."
    )


def pour_exercices(systeme: str, langue: str | None, niveau: str) -> str:
    if langue is None:
        return systeme
    return f"{systeme}{_entete(langue)}\n- {_BASES if niveau == 'bases' else _TOUT}."


def pour_quiz(systeme: str, langue: str | None) -> str:
    if langue is None:
        return systeme
    return (
        f"{systeme}{_entete(langue)}\n- \"enonce\", \"choix\" et \"reponse\" : entièrement dans la langue étudiée. "
        "\"explication\" : en français.\n- Seulement des questions \"qcm\"."
    )


def pour_rattrapage(systeme: str, langue: str | None) -> str:
    if langue is None:
        return systeme
    return (
        f"{systeme}{_entete(langue)}\n- \"enonce\", \"choix\" et \"reponse\" : entièrement dans la langue étudiée. "
        "\"rappel\" et \"explication\" : en français. \"exemple\" : des phrases dans la langue étudiée, commentées en français."
    )
