"""Fabrique un fichier Excel à partir d'un tableau : {"colonnes": [{"titre", "type"}], "lignes"}."""
from __future__ import annotations

import re
from datetime import date
from io import BytesIO
from typing import Any

from openpyxl import Workbook
from openpyxl.cell import Cell
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

TYPE_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
_LIGNE_TITRES = 4
_INTERDITS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")
_FORMATS = {"note": "0.00", "date": "dd/mm/yyyy", "entier": "0"}
# Couleurs fixées : sinon elles suivent le thème de Windows et le texte peut devenir illisible.
_ENCRE = "0F172A"
_FOND = PatternFill("solid", fgColor="FFFFFF")
_TRAIT = Side(style="thin", color="CBD5E1")
_CADRE = Border(left=_TRAIT, right=_TRAIT, top=_TRAIT, bottom=_TRAIT)


def _remplir(cellule: Cell, valeur: Any, genre: str) -> None:
    if valeur is None:
        return
    if isinstance(valeur, (int, float)) and not isinstance(valeur, bool):
        cellule.value = valeur
        cellule.number_format = _FORMATS.get(genre, "General")
    elif genre == "date":
        cellule.value = date.fromisoformat(valeur)
        cellule.number_format = _FORMATS["date"]
    else:
        # Toujours du texte : un nom qui commence par « = » ne devient pas une formule.
        cellule.value = _INTERDITS.sub("", str(valeur))
        cellule.data_type = "s"


def creer_classeur(feuille: str, titre: str, colonnes: list[dict[str, str]], lignes: list[list[Any]]) -> bytes:
    classeur = Workbook()
    page = classeur.active
    page.title = feuille
    _remplir(page["A1"], titre, "texte")
    page["A1"].font = Font(bold=True, size=14, color=_ENCRE)
    page["A2"] = "Données d’élèves : à garder dans l’établissement."
    page["A2"].font = Font(italic=True, color=_ENCRE)

    for rangee in page.iter_rows(min_row=1, max_row=_LIGNE_TITRES - 1, max_col=max(len(colonnes), 6)):
        for cellule in rangee:
            cellule.fill = _FOND

    encre = Font(color=_ENCRE)
    for i, colonne in enumerate(colonnes, start=1):
        cellule = page.cell(_LIGNE_TITRES, i)
        _remplir(cellule, colonne["titre"], "texte")
        cellule.font = Font(bold=True, color="FFFFFF")
        cellule.fill = PatternFill("solid", fgColor="3730A3")
        cellule.alignment = Alignment(wrap_text=True, vertical="center")
        contenus = [len(str(ligne[i - 1])) for ligne in lignes if ligne[i - 1] is not None]
        # Le titre passe à la ligne ; la largeur suit surtout le contenu.
        page.column_dimensions[get_column_letter(i)].width = min(max([12, *contenus]) + 2, 40)
    for n, ligne in enumerate(lignes, start=_LIGNE_TITRES + 1):
        for i, valeur in enumerate(ligne, start=1):
            cellule = page.cell(n, i)
            _remplir(cellule, valeur, colonnes[i - 1]["type"])
            cellule.font, cellule.fill, cellule.border = encre, _FOND, _CADRE

    page.freeze_panes = f"A{_LIGNE_TITRES + 1}"
    if lignes:
        page.auto_filter.ref = f"A{_LIGNE_TITRES}:{get_column_letter(len(colonnes))}{_LIGNE_TITRES + len(lignes)}"
    page.page_setup.orientation = "landscape"
    page.page_setup.fitToHeight = 0
    page.sheet_properties.pageSetUpPr.fitToPage = True
    page.print_title_rows = f"{_LIGNE_TITRES}:{_LIGNE_TITRES}"
    tampon = BytesIO()
    classeur.save(tampon)
    return tampon.getvalue()
