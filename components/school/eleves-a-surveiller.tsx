"use client";

import { useEffect, useState, type ReactNode } from "react";
import { CalendarX, ClipboardX, Eye, Gauge, ShieldCheck, Siren, TrendingDown } from "lucide-react";

import { fetchEtablissementsAdmin } from "@/lib/api/ecole";
import { fetchASurveiller, type EleveASurveiller } from "@/lib/api/quiz-classe";

const nombre = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const VISIBLES = 6;

/** Les dernières notes, avec la barre des 10. Le même contenu est lu en texte. */
function Courbe({ notes }: { notes: EleveASurveiller["notes"] }) {
  if (notes.length < 2) return null;
  const x = (i: number) => 6 + (i * 148) / (notes.length - 1);
  const y = (v: number) => 50 - (v / 20) * 44;
  return (
    <svg
      aria-label={`Dernières notes sur 20 : ${notes.map((n) => `${n.matiere} ${nombre.format(n.valeur)}`).join(", ")}`}
      className="h-14 w-40 shrink-0"
      role="img"
      viewBox="0 0 160 56"
    >
      <line className="stroke-slate-400" strokeDasharray="3 3" x1="0" x2="160" y1={y(10)} y2={y(10)} />
      <polyline
        className="fill-none stroke-indigo-600"
        points={notes.map((n, i) => `${x(i)},${y(n.valeur)}`).join(" ")}
        strokeLinejoin="round"
        strokeWidth="2"
      />
      {notes.map((n, i) => (
        <circle className="fill-indigo-600 stroke-white" cx={x(i)} cy={y(n.valeur)} key={i} r="4" strokeWidth="2">
          <title>{`${n.matiere} : ${nombre.format(n.valeur)}/20`}</title>
        </circle>
      ))}
    </svg>
  );
}

function Raison({ icone: Icone, children }: { icone: typeof Eye; children: ReactNode }) {
  return (
    <li className="flex items-start gap-2 text-sm text-slate-900">
      <Icone aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
      <span>{children}</span>
    </li>
  );
}

function Carte({ eleve: e, avecClasse }: { eleve: EleveASurveiller; avecClasse: boolean }) {
  const Icone = e.urgent ? Siren : Eye;
  return (
    <li
      className={`rounded-2xl border-l-4 p-4 ${e.urgent ? "border-red-800 bg-red-50" : "border-amber-700 bg-amber-50"}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-slate-900">
            {[e.prenom, e.nom?.toUpperCase()].filter(Boolean).join(" ") || "Élève"}
            {avecClasse ? <span className="font-normal text-slate-700"> · {e.classe}</span> : null}
          </p>
          <p className={`mt-0.5 flex items-center gap-1 text-sm font-semibold ${e.urgent ? "text-red-800" : "text-amber-900"}`}>
            <Icone aria-hidden="true" className="h-4 w-4" />
            {e.urgent ? "À voir vite" : "À surveiller"}
          </p>
        </div>
        <Courbe notes={e.notes} />
      </div>
      <ul className="mt-2 space-y-1">
        {e.baisses.map((b) => (
          <Raison icone={TrendingDown} key={b.matiere}>
            {b.matiere} : de <strong>{nombre.format(b.avant)}</strong> à <strong>{nombre.format(b.apres)}</strong> de moyenne
          </Raison>
        ))}
        {e.moyenne !== null && e.moyenne < 10 ? (
          <Raison icone={Gauge}>
            <strong>{nombre.format(e.moyenne)}/20</strong> ces 3 derniers mois
            {e.faibles.length ? `, surtout ${e.faibles.map((f) => f.matiere).join(", ")}` : ""}
          </Raison>
        ) : null}
        {e.absences ? (
          <Raison icone={CalendarX}>
            <strong>{e.absences}</strong> cours manqué{e.absences > 1 ? "s" : ""} en 30 jours
            {e.non_justifiees ? `, dont ${e.non_justifiees} non justifié${e.non_justifiees > 1 ? "s" : ""}` : ""}
          </Raison>
        ) : null}
        {e.evaluations_manquees >= 2 ? (
          <Raison icone={ClipboardX}>
            <strong>{e.evaluations_manquees}</strong> évaluations manquées en 2 mois
          </Raison>
        ) : null}
      </ul>
    </li>
  );
}

/** Notes en baisse, moyenne faible, absences : qui aider, et pourquoi. Calcul sans IA. */
export function ElevesASurveiller({
  classeId,
  etablissement,
}: { classeId: string; etablissement?: undefined } | { classeId?: undefined; etablissement: { id: string; nom: string } }) {
  const [eleves, setEleves] = useState<EleveASurveiller[] | null>(null);
  const [erreur, setErreur] = useState(false);
  const ecoleId = etablissement?.id;

  useEffect(() => {
    let actif = true;
    fetchASurveiller(classeId ? { classeId } : { etablissementId: ecoleId as string })
      .then((liste) => actif && setEleves(liste))
      .catch(() => actif && setErreur(true));
    return () => {
      actif = false;
    };
  }, [classeId, ecoleId]);

  if (erreur) {
    return (
      <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" role="alert">
        Les élèves à surveiller n’ont pas pu être chargés. Actualisez la page dans un instant.
      </p>
    );
  }
  if (!eleves) return null;
  const cartes = (liste: EleveASurveiller[]) => (
    <ul className="mt-4 grid gap-3 lg:grid-cols-2">
      {liste.map((e) => (
        <Carte avecClasse={!classeId} eleve={e} key={`${e.classe_id}-${e.eleve_id}`} />
      ))}
    </ul>
  );
  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
      <h2 className="text-lg font-semibold text-slate-900">
        Élèves à surveiller{etablissement ? `, ${etablissement.nom}` : ""}
        {eleves.length ? ` (${eleves.length})` : ""}
      </h2>
      {eleves.length === 0 ? (
        <p className="mt-2 flex items-center gap-2 text-sm text-emerald-900">
          <ShieldCheck aria-hidden="true" className="h-5 w-5" />
          Aucun signal : ni baisse, ni absences répétées.
        </p>
      ) : (
        <>
          <p className="mt-1 text-sm text-slate-700">
            Visible des professeurs et de la direction seulement. C’est un signal pour en parler, pas un jugement.
          </p>
          {cartes(eleves.slice(0, VISIBLES))}
          {eleves.length > VISIBLES ? (
            <details className="mt-2">
              <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-slate-900">
                Voir les {eleves.length - VISIBLES} autres
              </summary>
              {cartes(eleves.slice(VISIBLES))}
            </details>
          ) : null}
        </>
      )}
    </section>
  );
}

export function SurveillanceEcole() {
  const [ecoles, setEcoles] = useState<{ id: string; nom: string }[]>([]);
  useEffect(() => {
    let actif = true;
    // En cas d'échec, le profil de l'établissement affiche déjà l'erreur.
    fetchEtablissementsAdmin()
      .then((liste) => actif && setEcoles(liste))
      .catch(() => undefined);
    return () => {
      actif = false;
    };
  }, []);
  return ecoles.map((e) => <ElevesASurveiller etablissement={e} key={e.id} />);
}
