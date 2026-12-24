"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { decouperPhrases, voixFrancaise } from "@/lib/audio/parole";

/** Un élément lu d'une traite ; `silence` : temps laissé après, en millisecondes. */
export type Morceau = { cle: string; titre: string; texte: string; silence?: number };

const SILENCE = 350;
// Sans aucun son après ce délai, la voix est considérée en panne.
const DEMARRAGE_MAX = 7000;
export const VITESSE_LENTE = 0.75;

// Une seule lecture à la fois dans toute la page.
let enCours: (() => void) | null = null;

/** Met en pause la lecture en cours, s'il y en a une. */
export function taireLecture() {
  enCours?.();
}

/**
 * Lit des morceaux l'un après l'autre. La pause coupe la voix et la reprise relit la phrase :
 * la pause native ne marche pas sur Android. Changer `sujet` arrête la lecture.
 */
export function useLecture(morceaux: Morceau[], sujet: string) {
  const [disponible, setDisponible] = useState(false);
  const [position, setPosition] = useState<number | null>(null);
  const [enPause, setEnPause] = useState(false);
  const [lent, setLent] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const liste = useRef(morceaux);
  useEffect(() => {
    liste.current = morceaux;
  });
  const curseur = useRef({ morceau: 0, phrase: 0 });
  const vitesse = useRef(1);
  // Chaque départ ou arrêt change de tour : les réponses d'une voix coupée sont ignorées.
  const tour = useRef(0);
  const attente = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Gardée ici : sinon certains navigateurs l'effacent avant la fin et n'avertissent plus.
  const parole = useRef<SpeechSynthesisUtterance | null>(null);

  const couper = useCallback(() => {
    tour.current++;
    clearTimeout(attente.current);
    parole.current = null;
    window.speechSynthesis?.cancel();
  }, []);

  const pause = useCallback(() => {
    couper();
    setEnPause(true);
    if (enCours === pause) enCours = null;
  }, [couper]);

  const arreter = useCallback(() => {
    // Ne coupe pas la voix d'un autre lecteur.
    if (enCours === pause) {
      couper();
      enCours = null;
    }
    curseur.current = { morceau: 0, phrase: 0 };
    setPosition(null);
    setEnPause(false);
  }, [couper, pause]);

  const dire = useCallback(() => {
    const numero = tour.current;
    const { morceau, phrase } = curseur.current;
    const actuel = liste.current[morceau];
    if (!actuel) return arreter();
    setPosition(morceau);
    const phrases = decouperPhrases(actuel.texte);
    if (phrase >= phrases.length) {
      curseur.current = { morceau: morceau + 1, phrase: 0 };
      attente.current = setTimeout(() => {
        if (tour.current === numero) dire();
      }, actuel.silence ?? SILENCE);
      return;
    }
    const echouer = (texte: string) => {
      setErreur(texte);
      pause();
    };
    const u = new SpeechSynthesisUtterance(phrases[phrase]);
    const voix = voixFrancaise(window.speechSynthesis.getVoices());
    if (voix === null) return echouer("Cet appareil n’a pas de voix française. Ajoutez-la dans ses réglages de synthèse vocale.");
    u.lang = "fr-FR";
    if (voix) u.voice = voix;
    u.rate = vitesse.current;
    u.onstart = () => {
      if (tour.current === numero) clearTimeout(attente.current);
    };
    u.onend = () => {
      if (tour.current !== numero) return;
      clearTimeout(attente.current);
      curseur.current.phrase++;
      dire();
    };
    u.onerror = (event) => {
      if (tour.current !== numero) return;
      // Coupée par le téléphone (appel, autre application) : la lecture attend.
      if (event.error === "interrupted" || event.error === "canceled") pause();
      else echouer("La voix de l’appareil n’a pas pu lire ce texte. Réessayez.");
    };
    parole.current = u;
    clearTimeout(attente.current);
    attente.current = setTimeout(() => {
      if (tour.current === numero) echouer("La voix de l’appareil ne démarre pas. Vérifiez le son, puis réessayez.");
    }, DEMARRAGE_MAX);
    window.speechSynthesis.speak(u);
  }, [arreter, pause]);

  const reprendre = useCallback(() => {
    if (enCours !== pause) enCours?.();
    couper();
    enCours = pause;
    setErreur(null);
    setEnPause(false);
    dire();
  }, [couper, dire, pause]);

  const aller = useCallback(
    (morceau: number) => {
      curseur.current = { morceau: Math.min(Math.max(morceau, 0), liste.current.length - 1), phrase: 0 };
      reprendre();
    },
    [reprendre],
  );

  function changerVitesse() {
    vitesse.current = lent ? 1 : VITESSE_LENTE;
    setLent(!lent);
    if (!enPause && position !== null) reprendre();
  }

  useEffect(() => {
    const present = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
    setDisponible(present);
    if (!present) return;
    // Demandée tôt : la liste des voix arrive plus tard sur certains navigateurs.
    window.speechSynthesis.getVoices();
    window.addEventListener("pagehide", taireLecture);
    return () => window.removeEventListener("pagehide", taireLecture);
  }, []);
  useEffect(() => {
    setErreur(null);
    return arreter;
  }, [arreter, sujet]);

  return {
    disponible,
    position,
    actuel: position === null ? null : (morceaux[position] ?? null),
    total: morceaux.length,
    enPause,
    lent,
    erreur,
    commencer: () => aller(0),
    aller,
    pause,
    reprendre,
    arreter,
    changerVitesse,
  };
}

export type Lecture = ReturnType<typeof useLecture>;
