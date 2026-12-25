"use client";

import { useState } from "react";
import { Check } from "lucide-react";

import { choisirCalendrier, emettreMiseAJourNotes, type TrimestreOption } from "@/lib/api/notes";
import type { Calendrier } from "@/lib/ecole/benin";
import { useT } from "@/lib/langue/contexte";

const CHOIX: { valeur: Calendrier; libelle: string }[] = [
  { valeur: "trimestre", libelle: "Trimestres" },
  { valeur: "semestre", libelle: "Semestres" },
];

/** Trimestres ou semestres, pour l'élève sans école. Les notes déjà saisies changent de période seules. */
export function ChoixCalendrier({ actuel, sombre = false, onChange }: {
  actuel: Calendrier;
  sombre?: boolean;
  onChange?: (periodes: TrimestreOption[]) => void;
}) {
  const t = useT();
  const [envoi, setEnvoi] = useState<Calendrier | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  async function choisir(valeur: Calendrier) {
    if (valeur === actuel || envoi) return;
    setEnvoi(valeur);
    setErreur(null);
    try {
      const periodes = await choisirCalendrier(valeur);
      onChange?.(periodes);
      emettreMiseAJourNotes();
    } catch (cause) {
      setErreur(cause instanceof Error ? t(cause.message) : t("Erreur inconnue."));
    } finally {
      setEnvoi(null);
    }
  }

  const choisi = sombre ? "bg-white text-indigo-900" : "bg-indigo-900 text-white";
  const autre = sombre ? "text-white hover:bg-indigo-700" : "text-indigo-900 hover:bg-white";
  return (
    <div>
      <div
        role="group"
        aria-label={t("Découpage de l’année")}
        aria-busy={envoi !== null}
        className={`inline-flex max-w-full rounded-2xl p-1 ${sombre ? "bg-indigo-950" : "bg-indigo-50"}`}
      >
        {CHOIX.map(({ valeur, libelle }) => {
          const actif = (envoi ?? actuel) === valeur;
          return (
            <button
              key={valeur}
              type="button"
              aria-pressed={actif}
              onClick={() => void choisir(valeur)}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${sombre ? "focus-visible:outline-white" : "focus-visible:outline-indigo-900"} ${actif ? choisi : autre}`}
            >
              {actif ? <Check className="h-4 w-4 shrink-0" aria-hidden="true" /> : null}
              {t(libelle)}
            </button>
          );
        })}
      </div>
      {erreur ? (
        <p role="alert" className={`mt-2 text-sm font-medium ${sombre ? "text-sable" : "text-red-700"}`}>{erreur}</p>
      ) : null}
    </div>
  );
}
