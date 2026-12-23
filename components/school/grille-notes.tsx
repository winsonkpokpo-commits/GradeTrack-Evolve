"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";

import {
  enregistrerNotes,
  fetchNotesEvaluation,
  type Evaluation,
  type NoteEleve,
  type SaisieNote,
  type StatutNote,
} from "@/lib/api/evaluations";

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

const enTexte = (valeur: number | null) => (valeur === null ? "" : String(valeur).replace(".", ","));

type GrilleNotesProps = {
  classeId: string;
  evaluation: Evaluation;
  lectureSeule: boolean;
  /** Donne au parent de quoi terminer l'enregistrement avant de publier. */
  terminer: React.RefObject<(() => Promise<boolean>) | null>;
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
  const { id, bareme } = evaluation;
  const publiee = evaluation.publiee_le !== null;
  const [lignes, setLignes] = useState<NoteEleve[] | null>(null);
  const [textes, setTextes] = useState<Record<string, string>>({});
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [etat, setEtat] = useState<"repos" | "envoi" | "enregistre" | "echec">("repos");
  const [erreur, setErreur] = useState<string | null>(null);
  const champs = useRef<(HTMLInputElement | null)[]>([]);
  // Saisies pas encore reçues par le serveur ; la dernière valeur de l'élève gagne.
  const attente = useRef(new Map<string, SaisieNote>());
  const envoi = useRef<Promise<boolean> | null>(null);

  useEffect(() => {
    let actif = true;
    fetchNotesEvaluation(classeId, id)
      .then((notes) => {
        if (!actif) return;
        setLignes(notes);
        setTextes(Object.fromEntries(notes.map((n) => [n.inscription_id, enTexte(n.valeur)])));
      })
      .catch((cause: unknown) => {
        if (actif) setErreur(cause instanceof Error ? cause.message : "Chargement impossible.");
      });
    return () => {
      actif = false;
    };
  }, [classeId, id]);

  // Un seul envoi à la fois : les notes tapées entre-temps partent ensemble au suivant.
  const envoyer = useCallback((): Promise<boolean> => {
    envoi.current ??= (async () => {
      try {
        while (attente.current.size > 0) {
          const lot = [...attente.current.values()];
          setEtat("envoi");
          await enregistrerNotes(classeId, id, lot);
          for (const note of lot) {
            if (attente.current.get(note.inscription_id) === note) {
              attente.current.delete(note.inscription_id);
            }
          }
          setErreur(null);
          setEtat("enregistre");
        }
        return true;
      } catch (cause) {
        setErreur(cause instanceof Error ? cause.message : "Enregistrement impossible.");
        setEtat("echec");
        return false;
      } finally {
        envoi.current = null;
      }
    })();
    return envoi.current;
  }, [classeId, id]);

  useEffect(() => {
    terminer.current = async () => {
      const invalide = Object.keys(erreurs)[0];
      if (invalide) {
        champs.current[lignes?.findIndex((l) => l.inscription_id === invalide) ?? -1]?.focus();
        return false;
      }
      return envoyer();
    };
    return () => {
      terminer.current = null;
    };
  }, [envoyer, erreurs, lignes, terminer]);

  useEffect(() => {
    const prevenir = (event: BeforeUnloadEvent) => {
      if (attente.current.size > 0) event.preventDefault();
    };
    window.addEventListener("beforeunload", prevenir);
    return () => window.removeEventListener("beforeunload", prevenir);
  }, []);

  if (!lignes) {
    return erreur ? (
      <p role="alert" className="text-sm text-red-700">{erreur}</p>
    ) : (
      <p role="status" className="text-sm text-slate-600">Chargement des élèves…</p>
    );
  }
  if (lignes.length === 0) {
    return (
      <p className="text-sm text-slate-700">
        Aucun élève dans la classe. Partagez le code ou le QR code de la classe pour les faire entrer.
      </p>
    );
  }

  function noter(ligne: NoteEleve, statut: StatutNote | null, valeur: number | null) {
    const cle = ligne.inscription_id;
    setErreurs((e) => sans(e, cle));
    if (ligne.statut === statut && ligne.valeur === valeur) return;
    const suivantes = lignes!.map((l) => (l.inscription_id === cle ? { ...l, statut, valeur } : l));
    setLignes(suivantes);
    onSaisies(suivantes.filter((l) => l.statut !== null).length);
    attente.current.set(cle, { inscription_id: cle, statut, valeur });
    void envoyer();
  }

  function valider(ligne: NoteEleve) {
    const cle = ligne.inscription_id;
    const texte = (textes[cle] ?? "").trim();
    if (texte === "") {
      if (ligne.statut !== "note") return;
      if (publiee) {
        setErreurs((e) => ({ ...e, [cle]: "Note publiée : remplacez-la, ou choisissez Absent ou Dispensé." }));
      } else {
        noter(ligne, null, null);
      }
      return;
    }
    // Au clavier : « a » pour absent, « d » pour dispensé.
    const lettre = texte.toLowerCase();
    if (lettre === "a" || lettre === "d") {
      setTextes((t) => ({ ...t, [cle]: "" }));
      noter(ligne, lettre === "a" ? "absent" : "dispense", null);
      return;
    }
    const valeur = lireNote(texte, bareme);
    if (valeur === null) {
      setErreurs((e) => ({ ...e, [cle]: `Entrez une note entre 0 et ${enTexte(bareme)}.` }));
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
    repos: lectureSeule ? "" : "Chaque note s’enregistre automatiquement.",
    envoi: "Enregistrement…",
    enregistre: aCorriger
      ? `Notes valides enregistrées. À corriger : ${aCorriger}.`
      : "Toutes les notes sont enregistrées.",
    echec: "",
  }[etat];

  return (
    <div className="space-y-3">
      {lectureSeule ? null : (
        <p id="grille-aide" className="text-sm text-slate-700">
          Tapez la note sur {enTexte(bareme)}, puis Entrée pour passer à l’élève suivant.
          Au clavier : <kbd>a</kbd> pour absent, <kbd>d</kbd> pour dispensé.
        </p>
      )}
      <ol className="grille-notes divide-y divide-slate-200 rounded-xl border border-slate-200">
        {lignes.map((ligne, index) => {
          const cle = ligne.inscription_id;
          const champ = `note-${cle}`;
          const nom = [ligne.nom, ligne.prenom].filter(Boolean).join(" ") || "Élève sans nom";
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
                placeholder={mention ? LIBELLES[mention] : undefined}
                aria-invalid={erreurs[cle] ? true : undefined}
                aria-describedby={erreurs[cle] ? `${champ}-erreur` : lectureSeule ? undefined : "grille-aide"}
                onChange={(event) => {
                  const texte = event.target.value;
                  setTextes((t) => ({ ...t, [cle]: texte }));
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
                  aria-label={`${LIBELLES[statut]} : ${nom}`}
                  onClick={() => {
                    if (mention === statut) {
                      if (!publiee) noter(ligne, null, null);
                      return;
                    }
                    setTextes((t) => ({ ...t, [cle]: "" }));
                    noter(ligne, statut, null);
                  }}
                  className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 aria-pressed:border-slate-900 aria-pressed:bg-slate-900 aria-pressed:text-white"
                >
                  {LIBELLES[statut]}
                </button>
              ))}
              {erreurs[cle] ? (
                <p id={`${champ}-erreur`} role="alert" className="w-full text-sm text-red-700">
                  Erreur : {erreurs[cle]}
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
      <p role="status" className="text-sm text-slate-700">{messageEtat}</p>
      {etat === "echec" ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          <p className="flex-1">
            {attente.current.size} note(s) non enregistrée(s) : {erreur} Gardez cette page ouverte.
          </p>
          <button
            type="button"
            onClick={() => void envoyer()}
            className="min-h-11 rounded-lg border border-red-700 px-4 font-semibold"
          >
            Réessayer
          </button>
        </div>
      ) : null}
    </div>
  );
}
