"use client";

import { useEffect, useState, type ReactNode } from "react";
import { CalendarX, Download, ListOrdered, PenLine, ShieldCheck, Users } from "lucide-react";

import { PastilleMatiere } from "@/components/school/pastille-matiere";
import { fetchExports, telechargerExport, type ExportsClasse } from "@/lib/api/exports";
import { enregistrerFichier } from "@/lib/fichier";

const bouton =
  "inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-left text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60";

function Carte({ icone: Icone, titre, contenu, children }: { icone: typeof Users; titre: string; contenu: string; children: ReactNode }) {
  return (
    <li className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-700 text-white">
          <Icone className="h-5 w-5" />
        </span>
        <div>
          <h3 className="font-semibold text-slate-900">{titre}</h3>
          <p className="text-sm text-slate-700">{contenu}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </li>
  );
}

/** Fichiers Excel d'une classe. À monter avec `key={classeId}`. */
export function ExportsPanel({ classeId, classe }: { classeId: string; classe: string }) {
  const [choix, setChoix] = useState<ExportsClasse | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);
  const [statut, setStatut] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    fetchExports(classeId)
      .then((lu) => actif && setChoix(lu))
      .catch(() => actif && setErreur("Les fichiers n’ont pas pu être listés. Actualisez la page dans un instant."));
    return () => {
      actif = false;
    };
  }, [classeId]);

  async function telecharger(nom: string, demande: Parameters<typeof telechargerExport>[1]) {
    setEnCours(nom);
    setErreur(null);
    setStatut("");
    try {
      const fichier = `${nom} ${classe}`.trim();
      enregistrerFichier(await telechargerExport(classeId, demande), `${fichier}.xlsx`);
      setStatut(`« ${fichier} » est téléchargé.`);
    } catch (cause) {
      setErreur(cause instanceof Error ? cause.message : "Une erreur inattendue est survenue.");
    } finally {
      setEnCours(null);
    }
  }

  const action = (nom: string, texte: ReactNode, demande: Parameters<typeof telechargerExport>[1]) => (
    <button
      aria-label={`Télécharger ${nom}`}
      className={bouton}
      disabled={enCours !== null}
      key={nom}
      onClick={() => void telecharger(nom, demande)}
      type="button"
    >
      {enCours === nom ? "Préparation…" : texte}
    </button>
  );
  const fleche = <Download aria-hidden="true" className="h-4 w-4" />;

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Télécharger pour Excel</h2>
        <p className="mt-1 flex items-start gap-2 text-sm text-slate-700">
          <ShieldCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          Ces fichiers contiennent des données d’élèves. Chaque téléchargement est noté dans un journal lu par le directeur.
        </p>
      </div>
      <p className="text-sm font-medium text-emerald-800 empty:hidden" role="status">
        {statut}
      </p>
      {erreur ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">
          {erreur}
        </p>
      ) : null}
      {choix ? (
        <ul className="grid gap-3 lg:grid-cols-2">
          <Carte contenu="Noms, et qui a déjà rejoint GradeTrack." icone={Users} titre="Liste de la classe">
            {action("Liste", <>{fleche}Télécharger</>, { type: "liste" })}
          </Carte>
          {choix.direction ? (
            <>
              <Carte contenu="Tous les cours manqués et les retards, avec le motif." icone={CalendarX} titre="Absences">
                {action("Absences", <>{fleche}Télécharger</>, { type: "absences" })}
              </Carte>
              <Carte contenu="Une colonne par matière, la moyenne générale et le rang." icone={ListOrdered} titre="Moyennes et rangs">
                {choix.periodes.map((p) => action(`Moyennes ${p.nom}`, <>{fleche}{p.nom}</>, { type: "moyennes", rang: p.rang }))}
                {action("Moyennes de l’année", <>{fleche}Année</>, { type: "moyennes", rang: 0 })}
              </Carte>
            </>
          ) : null}
          {choix.matieres.length ? (
            <Carte contenu="Chaque note publiée, puis les moyennes de la matière." icone={PenLine} titre="Notes d’une matière">
              {choix.matieres.map((m) =>
                action(
                  `Notes ${m.nom}`,
                  <>
                    <PastilleMatiere nom={m.nom} petite />
                    {m.nom}
                  </>,
                  { type: "notes", matiere_id: m.id },
                ),
              )}
            </Carte>
          ) : null}
        </ul>
      ) : erreur ? null : (
        <p className="text-sm text-slate-700" role="status">
          Chargement des fichiers…
        </p>
      )}
    </section>
  );
}
