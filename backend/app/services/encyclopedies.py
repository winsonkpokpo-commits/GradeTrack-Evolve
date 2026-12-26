"""Encyclopédies libres (Vikidia, Wikipédia, Wikiversité, Wikilivres) : chercher et lire un article.

Seuls les mots cherchés partent, avec un nom de client générique : rien sur l'élève. Les
adresses sont construites ici, jamais reprises d'un texte de l'IA ni de l'utilisateur.
"""
from __future__ import annotations

import html
import logging
import re
import ssl
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from typing import Any
from urllib.parse import quote, unquote, urlsplit

import httpx

from app.core.errors import AppError
from app.services.ressource import normaliser

_LOGGER = logging.getLogger("gradetrack.recherche")
_SSL = ssl.create_default_context()
_ENTETES = {"User-Agent": "recherche-scolaire/1.0"}
_DELAI = 6.0
# En dessous, l'article n'est qu'une ébauche.
_TAILLE_MIN = 1200
_PAR_RECHERCHE = 5

SITES = {
    "fr.vikidia.org": "Vikidia",
    "fr.wikipedia.org": "Wikipédia",
    "fr.wikiversity.org": "Wikiversité",
    "fr.wikibooks.org": "Wikilivres",
}
_COLLEGE = {"6e", "5e", "4e", "3e"}


class ArticleIndisponibleError(AppError):
    status_code = 502
    code = "article_unavailable"


def _appeler(hote: str, params: dict[str, Any]) -> dict[str, Any]:
    reponse = httpx.get(
        f"https://{hote}/w/api.php",
        params=params | {"format": "json", "formatversion": 2},
        headers=_ENTETES,
        timeout=_DELAI,
        verify=_SSL,
    )
    reponse.raise_for_status()
    corps = reponse.json()
    return corps if isinstance(corps, dict) else {}


def adresse(hote: str, titre: str) -> str:
    return f"https://{hote}/wiki/{quote(titre.replace(' ', '_'), safe='/:(),')}"


def _chercher_un(hote: str, requete: str) -> list[dict[str, Any]]:
    try:
        corps = _appeler(
            hote, {"action": "query", "list": "search", "srsearch": requete, "srlimit": _PAR_RECHERCHE}
        )
        trouves = corps["query"]["search"]
        resultats = []
        for page in trouves:
            extrait = html.unescape(re.sub(r"<[^>]+>", "", str(page.get("snippet") or ""))).strip()
            titre = str(page["title"])
            if int(page.get("size") or 0) < _TAILLE_MIN or "homonymie" in (titre + extrait).lower():
                continue
            resultats.append({"titre": titre, "url": adresse(hote, titre), "site": SITES[hote], "extrait": extrait})
        return resultats
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
        # Un site en panne ne doit pas priver l'élève des autres.
        _LOGGER.warning("Recherche sur %s impossible : %s", hote, type(exc).__name__)
        return []


def chercher(requetes: list[str], niveau: str | None) -> list[dict[str, Any]]:
    """Pages réelles, sans doublon. Vikidia, écrite pour les plus jeunes, passe d'abord au collège."""
    hotes = ["fr.wikipedia.org", "fr.wikiversity.org", "fr.wikibooks.org"]
    if niveau is None or niveau in _COLLEGE:
        hotes = ["fr.vikidia.org", "fr.wikipedia.org", "fr.wikiversity.org"]
    demandes = [(h, r) for r in requetes for h in hotes]
    if not demandes:
        return []
    with ThreadPoolExecutor(max_workers=len(demandes)) as executeur:
        listes = list(executeur.map(lambda d: _chercher_un(*d), demandes))
    uniques: dict[str, dict[str, Any]] = {}
    # Un résultat de chaque liste à tour de rôle : aucun site ne prend toute la place.
    for rang in range(_PAR_RECHERCHE):
        for liste in listes:
            if rang < len(liste):
                uniques.setdefault(liste[rang]["url"], liste[rang])
    return list(uniques.values())



def _introductions_un(hote: str, titres: list[str]) -> dict[str, str]:
    try:
        corps = _appeler(
            hote,
            {"action": "query", "prop": "extracts", "exintro": 1, "explaintext": 1, "exlimit": "max",
             "titles": "|".join(titres)},
        )
        return {
            adresse(hote, str(p["title"])): " ".join(str(p.get("extract") or "").split())
            for p in corps["query"]["pages"]
        }
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
        _LOGGER.warning("Introductions de %s illisibles : %s", hote, type(exc).__name__)
        return {}


def avec_introductions(pages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Remplace les bouts de phrase de la recherche par le vrai début de chaque article."""
    par_hote: dict[str, list[str]] = {}
    for page in pages:
        par_hote.setdefault(str(urlsplit(page["url"]).hostname), []).append(page["titre"])
    # 20 titres au plus par demande, limite de ces sites.
    demandes = [(h, titres[i : i + 20]) for h, titres in par_hote.items() for i in range(0, len(titres), 20)]
    if not demandes:
        return pages
    with ThreadPoolExecutor(max_workers=len(demandes)) as executeur:
        lues: dict[str, str] = {}
        for trouvees in executeur.map(lambda d: _introductions_un(*d), demandes):
            lues |= trouvees
    return [p | {"extrait": lues.get(p["url"]) or p["extrait"]} for p in pages]


# ----------------------------------------------------------------- Lire un article

_BLOCS = {"p": "paragraphe", "li": "puce", "h2": "titre", "h3": "sous_titre", "h4": "sous_titre", "figcaption": "legende"}
_IGNORES = {"script", "style", "table", "noscript", "audio", "video"}
_CLASSES_IGNOREES = {"mw-editsection", "reference", "references", "reflist", "navbox", "bandeau-portail", "toc", "bandeau-container", "mwe-math-mathml-inline", "mwe-math-mathml-display", "homonymie", "infobox", "infobox_v3", "gallery"}
_VIDES = {"br", "img", "hr", "input", "link", "meta", "source", "track", "wbr", "area", "col", "embed"}
_IMAGES = {"upload.wikimedia.org", "download.vikidia.org"}
_FIN = {"voir aussi", "notes et references", "liens externes", "references", "bibliographie", "articles connexes", "annexes", "sources"}
_BLOCS_MAX = 250
# « cm² » et « H₂O » doivent rester lisibles sans HTML.
_HAUT = str.maketrans("0123456789+-−n", "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻ⁿ")
_BAS = str.maketrans("0123456789+-−", "₀₁₂₃₄₅₆₇₈₉₊₋₋")


class _Lecteur(HTMLParser):
    """Garde titres, paragraphes, puces, images et formules. Aucun HTML du site n'est renvoyé."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.blocs: list[dict[str, str]] = []
        self._pile_ignoree: list[str] = []
        self._genre: str | None = None
        self._texte: list[str] = []
        self._position: str | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        a = {k: v or "" for k, v in attrs}
        if self._pile_ignoree:
            if tag not in _VIDES:
                self._pile_ignoree.append(tag)
            return
        if tag == "img":
            self._image(a)
        elif tag == "br":
            self._texte.append(" ")
        elif tag not in _VIDES and (tag in _IGNORES or _CLASSES_IGNOREES & set(a.get("class", "").split())):
            self._pile_ignoree.append(tag)
        elif tag in ("sup", "sub"):
            self._position = tag
        elif tag in _BLOCS:
            self._fermer()
            self._genre = _BLOCS[tag]

    def handle_endtag(self, tag: str) -> None:
        if self._pile_ignoree:
            # Balise oubliée dans la page : on remonte jusqu'à celle qui se ferme.
            if tag in self._pile_ignoree:
                while self._pile_ignoree.pop() != tag:
                    pass
        elif tag in ("sup", "sub"):
            self._position = None
        elif tag in _BLOCS:
            self._fermer()

    def handle_data(self, data: str) -> None:
        if self._genre and not self._pile_ignoree:
            if self._position:
                data = data.translate(_HAUT if self._position == "sup" else _BAS)
            self._texte.append(data)

    def _image(self, a: dict[str, str]) -> None:
        if "mwe-math-fallback-image" in a.get("class", ""):
            formule = re.sub(r"^\{\\(?:display|text)style\s*(.*)\}$", r"\1", a.get("alt", "").strip(), flags=re.S)
            if self._genre and formule:
                self._texte.append(f" ${formule.strip()}$ ")
            return
        url = a.get("src", "")
        url = f"https:{url}" if url.startswith("//") else url
        large = a.get("width", "")
        if urlsplit(url).scheme == "https" and urlsplit(url).hostname in _IMAGES and large.isdigit() and int(large) >= 120:
            self.blocs.append({"type": "image", "texte": a.get("alt", "").strip(), "url": url})

    def _fermer(self) -> None:
        texte = re.sub(r"\s+", " ", "".join(self._texte)).strip()
        texte = re.sub(r" ([.,)])", r"\1", texte)
        genre, self._genre, self._texte = self._genre, None, []
        if not genre or not texte:
            return
        if genre == "legende":
            if self.blocs and self.blocs[-1]["type"] == "image":
                self.blocs[-1]["texte"] = texte
            return
        self.blocs.append({"type": genre, "texte": texte})


def _sans_fin(blocs: list[dict[str, str]]) -> list[dict[str, str]]:
    """S'arrête aux notes et liens, retire les titres restés sans contenu."""
    gardes: list[dict[str, str]] = []
    for bloc in blocs[:_BLOCS_MAX]:
        if bloc["type"] == "titre":
            if normaliser(bloc["texte"]) in _FIN:
                break
        gardes.append(bloc)
    while gardes and gardes[-1]["type"] in ("titre", "sous_titre"):
        gardes.pop()
    return gardes


def hote_et_titre(url: str) -> tuple[str, str] | None:
    """Un article d'un des sites connus, sinon None : le serveur n'ouvre aucune autre adresse."""
    try:
        morceaux = urlsplit(url)
        hote = morceaux.hostname or ""
    except ValueError:
        return None
    if morceaux.scheme != "https" or hote not in SITES or not morceaux.path.startswith("/wiki/"):
        return None
    titre = unquote(morceaux.path.removeprefix("/wiki/")).replace("_", " ").strip()
    return (hote, titre) if titre and len(titre) <= 255 else None


def lire_article(url: str) -> dict[str, Any] | None:
    """Texte et images d'un article ; None si l'adresse n'est pas celle d'un article connu."""
    page = hote_et_titre(url)
    if page is None:
        return None
    hote, titre = page
    try:
        corps = _appeler(
            hote,
            {"action": "parse", "page": titre, "prop": "text", "redirects": 1, "disableeditsection": 1, "disabletoc": 1},
        )
        contenu = corps["parse"]
        lecteur = _Lecteur()
        lecteur.feed(str(contenu["text"]))
        lecteur.close()
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
        raise ArticleIndisponibleError("Cette page ne répond pas. Ouvrez-la dans un nouvel onglet.") from exc
    blocs = _sans_fin(lecteur.blocs)
    if not blocs:
        raise ArticleIndisponibleError("Cette page n'a pas de texte à lire ici. Ouvrez-la dans un nouvel onglet.")
    vrai_titre = str(contenu.get("title") or titre)
    return {"titre": vrai_titre, "site": SITES[hote], "url": adresse(hote, vrai_titre), "blocs": blocs}


def texte_article(url: str) -> str | None:
    """Le texte seul, un paragraphe par bloc, pour les fiches et les questions."""
    article = lire_article(url)
    if article is None:
        return None
    return "\n\n".join(b["texte"] for b in article["blocs"] if b["type"] != "image" and b["texte"])
