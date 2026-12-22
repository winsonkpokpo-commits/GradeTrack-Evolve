"""Carnet : découpage des sources en passages et extraction du texte des PDF."""
from __future__ import annotations

import io
import re

from pypdf import PdfReader
from pypdf.errors import PdfReadError

# Un passage vise un paragraphe ou deux : assez court pour être cité,
# assez long pour garder le contexte. La base refuse au-delà de 4 000.
TAILLE_CIBLE = 1200
TAILLE_MAX = 3800
TAILLE_MAX_SOURCE = 300_000
TAILLE_MAX_PDF = 10 * 1024 * 1024
PAGES_MAX_PDF = 300

_FIN_DE_PHRASE = re.compile(r"(?<=[.!?…;:])\s+")


class PdfIllisibleError(ValueError):
    """Le fichier n'est pas un PDF lisible."""


def _normaliser_espaces(texte: str) -> str:
    texte = texte.replace("\r\n", "\n").replace("\r", "\n").replace("\x00", "")
    texte = re.sub(r"[ \t\f\v]+", " ", texte)
    return re.sub(r"\n{3,}", "\n\n", texte).strip()


def _couper_long(paragraphe: str) -> list[str]:
    """Coupe un paragraphe trop long aux fins de phrase, sinon aux espaces."""
    morceaux: list[str] = []
    courant = ""
    for phrase in _FIN_DE_PHRASE.split(paragraphe):
        while len(phrase) > TAILLE_MAX:
            coupe = phrase.rfind(" ", 0, TAILLE_MAX)
            coupe = coupe if coupe > TAILLE_MAX // 2 else TAILLE_MAX
            if courant:
                morceaux.append(courant)
                courant = ""
            morceaux.append(phrase[:coupe].strip())
            phrase = phrase[coupe:].strip()
        if courant and len(courant) + 1 + len(phrase) > TAILLE_CIBLE:
            morceaux.append(courant)
            courant = phrase
        else:
            courant = f"{courant} {phrase}".strip()
    if courant:
        morceaux.append(courant)
    return [m for m in morceaux if m]


def decouper_en_passages(texte: str) -> list[str]:
    """Paragraphes regroupés jusqu'à ~1 200 caractères ; aucun passage ne
    dépasse 3 800 caractères. L'ordre du texte est conservé."""
    paragraphes = [p.strip() for p in _normaliser_espaces(texte).split("\n\n")]
    passages: list[str] = []
    courant = ""
    for paragraphe in paragraphes:
        if not paragraphe:
            continue
        paragraphe = re.sub(r"\s*\n\s*", " ", paragraphe)
        if len(paragraphe) > TAILLE_MAX:
            if courant:
                passages.append(courant)
                courant = ""
            passages.extend(_couper_long(paragraphe))
            continue
        if courant and len(courant) + 2 + len(paragraphe) > TAILLE_CIBLE:
            passages.append(courant)
            courant = paragraphe
        else:
            courant = f"{courant}\n\n{paragraphe}" if courant else paragraphe
    if courant:
        passages.append(courant)
    return passages


def extraire_texte_pdf(contenu: bytes) -> str:
    """Texte des pages d'un PDF, séparées par des paragraphes vides.

    Un PDF scanné (images seules) donne un texte vide : c'est à l'appelant de
    l'expliquer à l'élève.
    """
    if not contenu.startswith(b"%PDF-"):
        raise PdfIllisibleError("Le fichier n'est pas un PDF.")
    try:
        lecteur = PdfReader(io.BytesIO(contenu))
        if lecteur.is_encrypted:
            raise PdfIllisibleError("Ce PDF est protégé par un mot de passe.")
        pages: list[str] = []
        for page in lecteur.pages[:PAGES_MAX_PDF]:
            pages.append(page.extract_text() or "")
    except PdfReadError as exc:
        raise PdfIllisibleError("Ce PDF est illisible ou endommagé.") from exc
    return "\n\n".join(p for p in pages if p.strip())
