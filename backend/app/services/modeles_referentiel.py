"""Modèles de référentiel (matières et coefficients) des classes du Bénin.

À la création d'une classe, son référentiel est prérempli d'après son niveau
et sa série ; l'établissement ajuste ensuite chaque coefficient. Les valeurs
viennent de bulletins réels d'un collège privé et des indications de
l'utilisateur (voir GradeTrack_Evolve_Roadmap_Etablissement_FR.md). Les
classes sans source fiable reçoivent un modèle générique.
"""
from __future__ import annotations

import logging
import unicodedata

from app.core.errors import UpstreamError
from app.db.rest_client import SupabaseRestClient

logger = logging.getLogger(__name__)

Modele = tuple[tuple[str, float], ...]

NIVEAUX = ("6e", "5e", "4e", "3e", "2nde", "1re", "Tle")
SERIES = ("A1", "A2", "B", "C", "D")

_PREMIER_CYCLE_DEBUT: Modele = (
    ("FRA", 1), ("ANG", 1), ("MAT", 1), ("HGE", 1), ("PHC", 1), ("SVT", 1),
    ("EPS", 1), ("CON", 1),
)
_PREMIER_CYCLE_FIN: Modele = (
    ("FRA", 2), ("ANG", 2), ("MAT", 2), ("HGE", 2), ("PHC", 2), ("SVT", 2),
    ("EPS", 1), ("CON", 1),
)
_SECONDE_SCIENTIFIQUE: Modele = (
    ("FRA", 1), ("ANG", 2), ("EFS", 1), ("HGE", 1), ("PHI", 2), ("MAT", 3),
    ("PHC", 3), ("SVT", 3), ("EPS", 1), ("CON", 1),
)
_SERIE_D: Modele = (
    ("FRA", 2), ("ANG", 2), ("EFS", 1), ("HGE", 2), ("PHI", 2), ("MAT", 4),
    ("PHC", 4), ("SVT", 5), ("EPS", 1), ("CON", 1),
)
_SERIE_C: Modele = (
    ("FRA", 2), ("ANG", 2), ("EFS", 1), ("HGE", 2), ("PHI", 2), ("MAT", 6),
    ("PHC", 5), ("SVT", 2), ("EPS", 1), ("CON", 1),
)
_SERIE_A1: Modele = (
    ("FRA", 5), ("PHI", 4), ("HGE", 3), ("ANG", 2), ("LV2", 2), ("MAT", 2),
    ("SVT", 2), ("EPS", 1), ("CON", 1),
)
_GENERIQUE: Modele = (
    ("FRA", 2), ("ANG", 2), ("HGE", 2), ("PHI", 2), ("MAT", 2), ("SVT", 2),
    ("EPS", 1), ("CON", 1),
)
_EN_PLUS_PAR_SERIE: dict[str, Modele] = {"A2": (("LV2", 2),), "B": (("SES", 2),)}


def _cle(texte: str) -> str:
    sans_accents = unicodedata.normalize("NFKD", texte).encode("ascii", "ignore").decode()
    return "".join(c for c in sans_accents.casefold() if c.isalnum())


_ALIAS_NIVEAUX = {
    "6e": "6e", "6eme": "6e", "sixieme": "6e",
    "5e": "5e", "5eme": "5e", "cinquieme": "5e",
    "4e": "4e", "4eme": "4e", "quatrieme": "4e",
    "3e": "3e", "3eme": "3e", "troisieme": "3e",
    "2nde": "2nde", "2de": "2nde", "seconde": "2nde",
    "1re": "1re", "1ere": "1re", "premiere": "1re",
    "tle": "Tle", "terminale": "Tle",
}


def normaliser_niveau(niveau: str) -> str | None:
    """« 3ème », « Seconde », « Tle »… → niveau canonique, ou None s'il est inconnu."""
    return _ALIAS_NIVEAUX.get(_cle(niveau))


def modele_pour(niveau: str, serie: str | None) -> tuple[Modele, bool]:
    """Matières (codes du catalogue) et coefficients pour une classe.

    Renvoie aussi ``True`` quand le modèle repose sur une source (bulletin réel
    ou règle connue), ``False`` quand il est générique.
    """
    canonique = normaliser_niveau(niveau)
    serie_cle = (serie or "").strip().upper()
    if canonique in ("6e", "5e"):
        return _PREMIER_CYCLE_DEBUT, True
    if canonique in ("4e", "3e"):
        return _PREMIER_CYCLE_FIN, False
    if canonique == "2nde" and serie_cle in ("C", "D"):
        return _SECONDE_SCIENTIFIQUE, True
    if canonique in ("1re", "Tle"):
        if serie_cle == "D":
            return _SERIE_D, True
        if serie_cle == "C":
            return _SERIE_C, True
        if serie_cle == "A1":
            return _SERIE_A1, True
    if canonique is None:
        return (), False
    return _GENERIQUE + _EN_PLUS_PAR_SERIE.get(serie_cle, ()), False


def preremplir_referentiel(
    client: SupabaseRestClient,
    *,
    classe_id: str,
    etablissement_id: str,
    niveau: str,
    serie: str | None,
    annee_scolaire: str | None = None,
) -> int:
    """Ajoute au référentiel vide d'une classe les matières de son modèle.

    Ne touche jamais un référentiel déjà commencé. Les matières absentes du
    catalogue sont ignorées. En cas de refus de la base, la classe reste créée
    et l'établissement complète son référentiel à la main : renvoie 0.
    """
    modele, _ = modele_pour(niveau, serie)
    if not modele:
        return 0
    try:
        if client.select_many(
            "maquette_pedagogique", columns="id", filters={"classe_id": classe_id}
        ):
            return 0
        catalogue = client.select_in(
            "matiere", "code", [code for code, _ in modele], columns="id,code,eleve_id"
        )
        ids = {
            str(ligne["code"]): str(ligne["id"])
            for ligne in catalogue
            if ligne.get("eleve_id") is None
        }
        lignes = [
            {
                "etablissement_id": etablissement_id,
                "classe_id": classe_id,
                "matiere_id": ids[code],
                "coefficient": coefficient,
                "annee_scolaire": annee_scolaire,
            }
            for code, coefficient in modele
            if code in ids
        ]
        client.insert_many("maquette_pedagogique", lignes)
    except UpstreamError as exc:
        logger.warning("Référentiel non prérempli pour la classe %s : %s", classe_id, exc)
        return 0
    return len(lignes)
