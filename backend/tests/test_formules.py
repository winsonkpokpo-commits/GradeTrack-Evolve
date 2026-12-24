"""Formules LaTeX dans les réponses JSON de l'IA."""
from __future__ import annotations

import json

import pytest

from app.services.ia import SYSTEME, SYSTEME_ERREUR, SYSTEME_QUESTION, _extraire_json, analyser_reponse_question


@pytest.mark.parametrize(
    ("brut", "attendu"),
    [
        (r'{"a": "$U = R \times I$"}', r"$U = R \times I$"),
        (r'{"a": "$U = R \\times I$"}', r"$U = R \times I$"),
        (r'{"a": "$\frac{a}{b}$ et $\sqrt{2}$"}', r"$\frac{a}{b}$ et $\sqrt{2}$"),
        (r'{"a": "\(x \in \{1;2\}\)"}', r"\(x \in \{1;2\}\)"),
        (r'{"a": "Un.\nune ligne\n- to"}', "Un.\nune ligne\n- to"),
        (r'{"a": "\nu(t) = 3 \"V\" \u00e9 a\/b"}', '\nu(t) = 3 "V" é a/b'),
        ('{"a": "deux\nlignes"}', "deux\nlignes"),
    ],
)
def test_barres_obliques(brut: str, attendu: str) -> None:
    assert _extraire_json(brut) == {"a": attendu}


def test_json_correct_inchange() -> None:
    donnees = {"a": "\\frac{1}{2}\t\"x\" \\\\ \n\r\b\f é", "b": [1, True, None]}
    for ascii_ in (True, False):
        assert _extraire_json(json.dumps(donnees, ensure_ascii=ascii_)) == donnees


def test_racine_cubique_n_est_pas_un_renvoi() -> None:
    lu = analyser_reponse_question(r'{"trouve": true, "reponse": "$\sqrt[3]{8} = 2$ [P1]."}', 1)
    assert lu is not None and lu.reponse == r"$\sqrt[3]{8} = 2$ [1]." and lu.numeros_cites == [1]


def test_consignes() -> None:
    assert r"$U = R \\times I$" in SYSTEME_QUESTION and r"$\\frac{a}{b}$" in SYSTEME_ERREUR
    assert SYSTEME_QUESTION.endswith('{"trouve": true, "interroge": false, "reponse": "... [P1] ..."}')
    assert "sans Markdown ni LaTeX" in SYSTEME and "{_" not in SYSTEME + SYSTEME_QUESTION + SYSTEME_ERREUR
