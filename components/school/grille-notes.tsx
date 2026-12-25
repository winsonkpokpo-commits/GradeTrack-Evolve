"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";

import { boutonNeutre } from "@/components/ui/boutons";
import { StatistiquesEvaluation } from "@/components/school/statistiques-evaluation";
import { compteConnecte, ErreurReseau } from "@/lib/api/client";
import {
  enregistrerNotes,
  fetchNotesEvaluation,
  type Evaluation,
  type NoteEleve,
  type SaisieNote,
  type StatutNote,
} from "@/lib/api/evaluations";
import {
  garderNotesEnAttente,
  lireNotesEnAttente,
  rapprocher,
  type NoteEnAttente,
} from "@/lib/classe/notes-en-attente";
import type { Traducteur } from "@/lib/langue/traduire";
import { useT } from "@/lib/langue/contexte";

const LIBELLES = { absent: "Absent", dispense: "Dispensé" } as const;

/** « 12,5 » → 12.5 ; null si ce n'est pas une note entre 0 et le barème. */
export function lireNote(texte: string, bareme: number): number | null {
  const propre = texte.trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(propre)) return null;
  const valeur = Number(propre);
  return valeur <= bareme ? valeur : null;
}

function sans(erreurs: Record<string, string>, cle: string): Record<string, string> {
  const reste = { ...erreurs };
  delete reste[cle];
  return reste;
}

const enTexte = (t: Traducteur, valeur: number | null) =>
  valeur === null ? "" : t.langue === "en" ? String(valeur) : String(valeur).replace(".", ",");

/** Reprise automatique après une coupure, en plus du signal « en ligne » du navigateur. */
const REPRISE_MS = 20_000;

/** Dernières listes reçues, en mémoire seulement : une grille déjà ouverte se rouvre sans réseau. */
const dejaLues = new Map<string, NoteEleve[]>();

/** ok : tout est enregistré ; attente : gardé sur l'appareil ; bloque : à corriger d'abord. */
export type FinSaisie = "ok" | "attente" | "bloque";

type GrilleNotesProps = {
  classeId: string;
  evaluation: Evaluation;
  lectureSeule: boolean;
  /** Donne au parent de quoi terminer l'enregistrement avant de publier. */
  terminer: React.RefObject<(() => Promise<FinSaisie>) | null>;
  onSaisies: (saisies: number) => void;
};

/** Une ligne par élève : Entrée passe au suivant, chaque note s'enregistre seule. */
export function GrilleNotes({
  classeId,
  evaluation,
  lectureSeule,
  terminer,
  onSaisies,
}: GrilleNotesProps) {
  const t = useT();
  const { id, bareme } = evaluation;
  const publiee = evaluation.publiee_le !== null;
  const [lignes, setLignes] = useState<NoteEleve[] | null>(null);
  const [textes, setTextes] = useState<Record<string, string>>({});
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [etat, setEtat] = useState<"repos" | "envoi" | "enregistre" | "hors-ligne" | "refus">("repos");
  const [erreur, setErreur] = useState<string | null>(null);
  const champs = useRef<(HTMLInputElement | null)[]>([]);
  // Saisies pas encore reçues par le serveur ; la dernière valeur de l'élève gagne.
  const attente = useRef(new Map<string, NoteEnAttente>());
  const envoi = useRef<Promise<FinSaisie> | null>(null);
  const compte = useRef<string | null>(null);
  const gardees = useRef(true);
  const [relance, setRelance] = useState(0);

  const garder = useCallback(() => {
    gardees.current =
      compte.current !== null && garderNotesEnAttente(compte.current, id, [...attente.current.values()]);
  }, [id]);

  // Un seul envoi à la fois : les notes tapées entre-temps partent ensemble au suivant.
  const envoyer = useCallback((): Promise<FinSaisie> => {
    envoi.current ??= (async (): Promise<FinSaisie> => {
      try {
        while (attente.current.size > 0) {
          const lot = [...attente.current.values()];
          setEtat("envoi");
          await enregistrerNotes(
            classeId,
            id,
            lot.map(({ inscription_id, statut, valeur }): SaisieNote => ({ inscription_id, statut, valeur })),
          );
          for (const note of lot) {
            const suivante = attente.current.get(note.inscription_id);
            if (suivante === note) attente.current.delete(note.inscription_id);
            // Le serveur a maintenant cette valeur : c'est elle que remplace la note suivante.
            else if (suivante) suivante.avant = { statut: note.statut, valeur: note.valeur };
          }
          garder();
          setErreur(null);
          setEtat("enregistre");
        }
        return "ok";
      } catch (cause) {
        const coupure = cause instanceof ErreurReseau;
        setErreur(cause instanceof Error ? cause.message : t("Enregistrement impossible."));
        setEtat(coupure ? "hors-ligne" : "refus");
        return coupure && gardees.current ? "attente" : "bloque";
      } finally {
        envoi.current = null;
      }
    })();
    return envoi.current;
  }, [classeId, garder, id, t]);

  useEffect(() => {
    let actif = true;
    void (async () => {
      try {
        compte.current = await compteConnecte().catch(() => null);
        let notes: NoteEleve[];
        try {
          notes = await fetchNotesEvaluation(classeId, id);
          dejaLues.set(id, notes);
        } catch (cause) {
          const connues = dejaLues.get(id);
          if (!(cause instanceof ErreurReseau) || !connues) throw cause;
          notes = connues;
        }
        if (!actif) return;
        const stockees = compte.current && !lectureSeule ? lireNotesEnAttente(compte.current, id) : [];
        const { aEnvoyer, conflits } = rapprocher(notes, stockees);
        const parEleve = new Map(aEnvoyer.map((n) => [n.inscription_id, n]));
        const suivantes = notes.map((l) => {
          const note = parEleve.get(l.inscription_id);
          return note ? { ...l, statut: note.statut, valeur: note.valeur } : l;
        });
        setLignes(suivantes);
        setTextes({
          ...Object.fromEntries(suivantes.map((n) => [n.inscription_id, enTexte(t, n.valeur)])),
          ...Object.fromEntries(
            conflits.map((n) => [
              n.inscription_id,
              n.statut === "absent" ? "a" : n.statut === "dispense" ? "d" : enTexte(t, n.valeur),
            ]),
          ),
        });
        setErreurs(
          Object.fromEntries(
            conflits.map((n) => {
              const ligne = notes.find((l) => l.inscription_id === n.inscription_id);
              const autre =
                ligne?.statut === "absent" || ligne?.statut === "dispense"
                  ? t(LIBELLES[ligne.statut])
                  : enTexte(t, ligne?.valeur ?? null) || t("aucune note");
              return [
                n.inscription_id,
                t("saisie sans connexion, mais la note a changé depuis ({0}). Touchez le champ et validez la bonne note.", autre),
              ];
            }),
          ),
        );
        attente.current = parEleve;
        if (conflits.length === 0) garder();
        if (parEleve.size > 0) {
          onSaisies(suivantes.filter((l) => l.statut !== null).length);
          void envoyer();
        }
      } catch (cause) {
        if (actif) setErreur(cause instanceof Error ? cause.message : t("Chargement impossible."));
      }
    })();
    return () => {
      actif = false;
    };
    // onSaisies change à chaque rendu du parent : la liste ne se recharge que pour une autre évaluation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classeId, id, lectureSeule, relance, t]);

  // Toujours à l'écoute : le réseau peut revenir pendant un envoi qui va échouer.
  useEffect(() => {
    const reprendre = async () => {
      await envoi.current;
      if (attente.current.size > 0) void envoyer();
    };
    window.addEventListener("online", reprendre);
    return () => window.removeEventListener("online", reprendre);
  }, [envoyer]);

  // Le navigateur ne signale pas toujours le retour du réseau.
  useEffect(() => {
    if (etat !== "hors-ligne") return;
    const minuterie = window.setInterval(() => void envoyer(), REPRISE_MS);
    return () => window.clearInterval(minuterie);
  }, [envoyer, etat]);

  useEffect(() => {
    terminer.current = async () => {
      const invalide = Object.keys(erreurs)[0];
      if (invalide) {
        champs.current[lignes?.findIndex((l) => l.inscription_id === invalide) ?? -1]?.focus();
        return "bloque";
      }
      return envoyer();
    };
    return () => {
      terminer.current = null;
    };
  }, [envoyer, erreurs, lignes, terminer]);

  useEffect(() => {
    // Rien à craindre si l'appareil garde les notes : elles partiront à la prochaine ouverture.
    const prevenir = (event: BeforeUnloadEvent) => {
      if (attente.current.size > 0 && !gardees.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", prevenir);
    return () => window.removeEventListener("beforeunload", prevenir);
  }, []);

  if (!lignes) {
    return erreur ? (
      <p role="alert" className="text-sm text-red-700">{t(erreur)}</p>
    ) : (
      <p role="status" className="text-sm text-slate-600">{t("Chargement des élèves…")}</p>
    );
  }
  if (lignes.length === 0) {
    return (
      <p className="text-sm text-slate-700">
        {t("Aucun élève dans la classe. Partagez le code ou le QR code de la classe pour les faire entrer.")}
      </p>
    );
  }

  function noter(ligne: NoteEleve, statut: StatutNote | null, valeur: number | null) {
    const cle = ligne.inscription_id;
    setErreurs((e) => sans(e, cle));
    if (ligne.statut === statut && ligne.valeur === valeur) {
      // Conflit tranché en faveur de la note du serveur : la saisie gardée est oubliée.
      if (erreurs[cle]) garder();
      return;
    }
    const suivantes = lignes!.map((l) => (l.inscription_id === cle ? { ...l, statut, valeur } : l));
    setLignes(suivantes);
    onSaisies(suivantes.filter((l) => l.statut !== null).length);
    dejaLues.set(id, suivantes);
    // « avant » reste ce que le serveur avait à la première saisie non envoyée.
    const avant = attente.current.get(cle)?.avant ?? { statut: ligne.statut, valeur: ligne.valeur };
    attente.current.set(cle, { inscription_id: cle, statut, valeur, avant });
    garder();
    void envoyer();
  }

  function valider(ligne: NoteEleve) {
    const cle = ligne.inscription_id;
    const texte = (textes[cle] ?? "").trim();
    if (texte === "") {
      if (ligne.statut !== "note") return;
      if (publiee) {
        setErreurs((e) => ({ ...e, [cle]: t("Note publiée : remplacez-la, ou choisissez Absent ou Dispensé.") }));
      } else {
        noter(ligne, null, null);
      }
      return;
    }
    // Au clavier : « a » pour absent, « d » pour dispensé.
    const lettre = texte.toLowerCase();
    if (lettre === "a" || lettre === "d") {
      setTextes((avant) => ({ ...avant, [cle]: "" }));
      noter(ligne, lettre === "a" ? "absent" : "dispense", null);
      return;
    }
    const valeur = lireNote(texte, bareme);
    if (valeur === null) {
      setErreurs((e) => ({ ...e, [cle]: t("Entrez une note entre 0 et {0}.", enTexte(t, bareme)) }));
      return;
    }
    noter(ligne, "note", valeur);
  }

  function clavier(event: KeyboardEvent<HTMLInputElement>, index: number) {
    const pas = { Enter: 1, ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!pas || event.nativeEvent.isComposing) return;
    event.preventDefault();
    const suivant = champs.current[index + pas];
    if (suivant) {
      suivant.focus();
      suivant.select();
    } else {
      // Dernière ligne : quitter le champ enregistre la note.
      event.currentTarget.blur();
    }
  }

  const aCorriger = Object.keys(erreurs).length;
  const messageEtat = {
    repos: lectureSeule ? "" : t("Chaque note s’enregistre automatiquement."),
    envoi: t("Enregistrement…"),
    enregistre: aCorriger
      ? t("Notes valides enregistrées. À corriger : {0}.", aCorriger)
      : t("Toutes les notes sont enregistrées."),
    "hors-ligne": "",
    refus: "",
  }[etat];

  return (
    <div className="space-y-3">
      {lectureSeule ? null : (
        <p id="grille-aide" className="text-sm text-slate-700">
          {t("Tapez la note sur {0}, puis Entrée pour passer à l’élève suivant. Au clavier :", enTexte(t, bareme))}{" "}<kbd>a</kbd>{" "}{t("pour absent,")}{" "}<kbd>d</kbd>{" "}{t("pour dispensé.")}
        </p>
      )}
      <ol className="grille-notes divide-y divide-slate-200 rounded-xl border border-slate-200">
        {lignes.map((ligne, index) => {
          const cle = ligne.inscription_id;
          const champ = `note-${cle}`;
          const nom = [ligne.nom, ligne.prenom].filter(Boolean).join(" ") || t("Élève sans nom");
          const mention = ligne.statut === "absent" || ligne.statut === "dispense" ? ligne.statut : null;
          return (
            <li key={cle} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
              <label htmlFor={champ} className="min-w-40 flex-1 break-words text-sm font-medium text-slate-900">
                {nom}
              </label>
              <input
                id={champ}
                ref={(element) => {
                  champs.current[index] = element;
                }}
                type="text"
                inputMode="decimal"
                enterKeyHint={index < lignes.length - 1 ? "next" : "done"}
                autoComplete="off"
                readOnly={lectureSeule}
                value={textes[cle] ?? ""}
                placeholder={mention ? t(LIBELLES[mention]) : undefined}
                aria-invalid={erreurs[cle] ? true : undefined}
                aria-describedby={erreurs[cle] ? `${champ}-erreur` : lectureSeule ? undefined : "grille-aide"}
                onChange={(event) => {
                  const texte = event.target.value;
                  setTextes((avant) => ({ ...avant, [cle]: texte }));
                  if (erreurs[cle]) setErreurs((e) => sans(e, cle));
                }}
                onBlur={() => {
                  if (!lectureSeule) valider(ligne);
                }}
                onKeyDown={(event) => clavier(event, index)}
                className="min-h-11 w-24 rounded-lg border border-slate-400 bg-white px-3 text-right text-base tabular-nums text-slate-900 placeholder:text-sm placeholder:text-slate-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 aria-[invalid=true]:border-red-700 aria-[invalid=true]:bg-red-50"
              />
              {(["absent", "dispense"] as const).map((statut) => (
                <button
                  key={statut}
                  type="button"
                  disabled={lectureSeule}
                  aria-pressed={mention === statut}
                  aria-label={t("{0} : {1}", t(LIBELLES[statut]), nom)}
                  onClick={() => {
                    if (mention === statut) {
                      if (!publiee) noter(ligne, null, null);
                      return;
                    }
                    setTextes((avant) => ({ ...avant, [cle]: "" }));
                    noter(ligne, statut, null);
                  }}
                  className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 aria-pressed:border-slate-900 aria-pressed:bg-slate-900 aria-pressed:text-white"
                >
                  {t(LIBELLES[statut])}</button>
              ))}
              {erreurs[cle] ? (
                <p id={`${champ}-erreur`} role="alert" className="w-full text-sm text-red-700">
                  {t("Erreur : {0}", erreurs[cle])}
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
      <p role="status" className="text-sm text-slate-700">{messageEtat}</p>
      {etat === "hors-ligne" ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          <p className="flex-1">
            {t("Pas de connexion : {0} note(s) en attente. {1}", attente.current.size, gardees.current
              ? t("Elles sont gardées sur cet appareil et partiront dès le retour du réseau. Vous pouvez continuer.")
              : t("Votre navigateur ne permet pas de les garder : ne fermez pas cette page."))}
          </p>
          <button
            type="button"
            onClick={() => void envoyer()}
            className="min-h-11 rounded-lg border border-amber-800 px-4 font-semibold"
          >
            {t("Réessayer")}
          </button>
        </div>
      ) : null}
      {etat === "refus" ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          <p className="flex-1">
            {t("{0} note(s) non enregistrée(s) : {1}", attente.current.size, t(erreur ?? ""))}
          </p>
          <button
            type="button"
            onClick={() => void envoyer()}
            className="min-h-11 rounded-lg border border-red-700 px-4 font-semibold"
          >
            {t("Réessayer")}
          </button>
          <button
            type="button"
            onClick={() => {
              attente.current.clear();
              garder();
              setErreur(null);
              setErreurs({});
              setEtat("repos");
              setRelance((n) => n + 1);
            }}
            className={boutonNeutre}
          >
            {t("Abandonner ces notes")}
          </button>
        </div>
      ) : null}
      <StatistiquesEvaluation lignes={lignes} bareme={bareme} />
    </div>
  );
}
