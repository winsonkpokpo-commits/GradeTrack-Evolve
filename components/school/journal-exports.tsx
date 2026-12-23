"use client";

import { useEffect, useState } from "react";
import { CalendarX, ListOrdered, PenLine, Users } from "lucide-react";

import { fetchEtablissementsAdmin, type EtablissementAdmin } from "@/lib/api/ecole";
import { fetchJournalExports, type LigneJournalExport } from "@/lib/api/exports";
import { fonctionDe } from "@/lib/ecole/direction";
import { quand } from "@/lib/suivi/nouveautes";

const TYPES = {
  liste: { icone: Users, nom: "Liste" },
  notes: { icone: PenLine, nom: "Notes" },
  moyennes: { icone: ListOrdered, nom: "Moyennes" },
  absences: { icone: CalendarX, nom: "Absences" },
};
const VISIBLES = 5;

/** Qui a téléchargé quoi, pour le directeur de chaque école. */
export function JournalExports() {
  const [ecoles, setEcoles] = useState<EtablissementAdmin[]>([]);
  useEffect(() => {
    let actif = true;
    // En cas d'échec, le profil de l'établissement affiche déjà l'erreur.
    fetchEtablissementsAdmin()
      .then((liste) => actif && setEcoles(liste.filter((e) => fonctionDe(e) === "directeur")))
      .catch(() => undefined);
    return () => {
      actif = false;
    };
  }, []);
  return ecoles.map((e) => <Journal ecole={e} key={e.id} />);
}

function Journal({ ecole }: { ecole: EtablissementAdmin }) {
  const [lignes, setLignes] = useState<LigneJournalExport[] | null>(null);
  const [erreur, setErreur] = useState(false);
  useEffect(() => {
    let actif = true;
    fetchJournalExports(ecole.id)
      .then((lues) => actif && setLignes(lues))
      .catch(() => actif && setErreur(true));
    return () => {
      actif = false;
    };
  }, [ecole.id]);

  if (erreur) {
    return (
      <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" role="alert">
        Le journal des téléchargements n’a pas pu être chargé. Actualisez la page dans un instant.
      </p>
    );
  }
  if (!lignes) return null;
  const liste = (visibles: LigneJournalExport[]) => (
    <ul className="divide-y divide-slate-200">
      {visibles.map((l) => {
        const { icone: Icone, nom } = TYPES[l.type];
        return (
          <li className="flex items-center gap-3 py-3 text-sm" key={l.id}>
            <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-700 text-white">
              <Icone className="h-5 w-5" />
            </span>
            <p className="min-w-0 flex-1 text-slate-700">
              <span className="block font-semibold text-slate-900">
                {[nom, l.detail].filter(Boolean).join(", ")} · {l.classe}
              </span>
              {l.auteur ?? "Compte supprimé"}
            </p>
            <time className="shrink-0 text-right text-slate-700" dateTime={l.le}>
              {quand(l.le)}
              <span className="block">{new Date(l.le).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</span>
            </time>
          </li>
        );
      })}
    </ul>
  );
  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
      <h2 className="text-lg font-semibold text-slate-900">Fichiers téléchargés, {ecole.nom}</h2>
      {lignes.length === 0 ? <p className="mt-2 text-sm text-slate-700">Personne n’a encore téléchargé de fichier.</p> : liste(lignes.slice(0, VISIBLES))}
      {lignes.length > VISIBLES ? (
        <details>
          <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-slate-900">
            Voir les {lignes.length - VISIBLES} précédents
          </summary>
          {liste(lignes.slice(VISIBLES))}
        </details>
      ) : null}
    </section>
  );
}
