"""Limite de requêtes par compte, en mémoire.

Par compte vérifié et non par adresse IP : une classe entière partage le même Wi-Fi, et les
en-têtes d'adresse peuvent être inventés par le client. L'API tourne en un seul processus ;
avec plusieurs, chacun compterait de son côté.
"""
from __future__ import annotations

import math
import threading
import time
from typing import Callable

from app.core.errors import AppError

# Au-delà, on oublie les comptes qui ont retrouvé tout leur crédit.
_COMPTES_GARDES = 5_000


class TropDeRequetesError(AppError):
    """Trop de demandes en peu de temps (HTTP 429)."""

    status_code = 429
    code = "too_many_requests"

    def __init__(self, attente: int) -> None:
        super().__init__("Trop de demandes en peu de temps. Attendez quelques secondes, puis réessayez.")
        self.attente = attente


class Limite:
    """Un crédit de `reserve` demandes, qui se remplit de `par_minute` demandes par minute."""

    def __init__(self, reserve: int, par_minute: float, horloge: Callable[[], float] = time.monotonic) -> None:
        self._reserve = float(reserve)
        self._par_seconde = par_minute / 60
        self._horloge = horloge
        self._credits: dict[str, tuple[float, float]] = {}
        self._verrou = threading.Lock()

    def _credit(self, cle: str, maintenant: float) -> float:
        credit, vu_a = self._credits.get(cle, (self._reserve, maintenant))
        return min(self._reserve, credit + (maintenant - vu_a) * self._par_seconde)

    def consommer(self, cle: str) -> None:
        with self._verrou:
            maintenant = self._horloge()
            credit = self._credit(cle, maintenant)
            if credit < 1:
                raise TropDeRequetesError(max(1, math.ceil((1 - credit) / self._par_seconde)))
            if cle not in self._credits and len(self._credits) >= _COMPTES_GARDES:
                self._credits = {
                    c: v for c, v in self._credits.items() if self._credit(c, maintenant) < self._reserve
                }
            self._credits[cle] = (credit - 1, maintenant)

    def vider(self) -> None:
        with self._verrou:
            self._credits.clear()


# Ouvrir une page fait une dizaine de demandes : personne n'atteint cette limite en naviguant.
GENERALE = Limite(reserve=150, par_minute=180)
# Fichiers à lire ou à fabriquer, articles d'autres sites, codes de classe à deviner.
LOURDE = Limite(reserve=20, par_minute=20)
# Jetons que seul Supabase Auth peut trancher, tous visiteurs ensemble : n'importe qui peut en envoyer.
JETONS_INCONNUS = Limite(reserve=300, par_minute=300)
