"use client";

import { useEffect, useState } from "react";
import { ArrowRight, CircleAlert, CircleCheck, Megaphone, RefreshCw } from "lucide-react";

import { AccueilPhoto } from "@/components/ui/accueil-photo";
import { Barres, GrandeMoyenne } from "@/components/ui/barres";
import { boutonClair, boutonNuit, boutonPrincipal } from "@/components/ui/boutons";
import { fetchEtablissementsAdmin, type EtablissementAdmin } from "@/lib/api/ecole";
import { fetchTableauBord, type ClasseTableau, type TableauBord } from "@/lib/api/tableau-bord";
import { SEUIL_MOYENNE } from "@/lib/classe/synthese";
import { aCompleter, totauxEcole } from "@/lib/ecole/tableau-bord";

const nombre = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;
/** Au-delà, la carte bleu nuit devient illisible : on garde les classes les plus basses. */
const BARRES = 8;

function messageErreur(erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : "Une erreur inattendue est survenue.";
}

type Props = {
  /** Avec des demandes d'entrée en attente, la classe s'ouvre sur ses élèves. */
  onOuvrirClasse: (classeId: string, onglet?: "eleves") => void;
  onAnnoncer?: () => void;
};

/** L'école aujourd'hui : ce qui va, ce qui manque, classe par classe. */
export function TableauBordEcole(props: Props) {
  const [etablissements, setEtablissements] = useState<EtablissementAdmin[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    fetchEtablissementsAdmin()
      .then((liste) => actif && setEtablissements(liste))
      .catch((cause) => actif && setErreur(messageErreur(cause)));
    return () => {
      actif = false;
    };
  }, []);

  if (erreur) {
    return (
      <p className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-800" role="alert">
        {erreur}
      </p>
    );
  }
  if (!etablissements) {
    return (
      <p className="grid min-h-96 place-items-center rounded-3xl bg-indigo-900 p-5 text-white" role="status">
        Chargement de l’école…
      </p>
    );
  }
  return etablissements.map((etablissement) => (
    <CarteTableau etablissement={etablissement} key={etablissement.id} {...props} />
  ));
}

function CarteTableau({ etablissement, onOuvrirClasse, onAnnoncer }: Props & { etablissement: EtablissementAdmin }) {
  const [periode, setPeriode] = useState<number | null>(null);
  const [relance, setRelance] = useState(0);
  const [tableau, setTableau] = useState<TableauBord | null>(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const id = `tableau-${etablissement.id}`;

  useEffect(() => {
    let actif = true;
    setChargement(true);
    fetchTableauBord(etablissement.id, periode)
      .then((donnees) => {
        if (!actif) return;
        setTableau(donnees);
        setErreur(null);
      })
      .catch((cause) => {
        if (!actif) return;
        // Pas d'anciens chiffres sous une nouvelle période.
        setTableau(null);
        setErreur(messageErreur(cause));
      })
      .finally(() => actif && setChargement(false));
    return () => {
      actif = false;
    };
  }, [etablissement.id, periode, relance]);

  const classes = tableau?.classes ?? [];
  const totaux = totauxEcole(classes);
  const notees = classes.filter((c) => c.moyenne !== null).sort((a, b) => (a.moyenne ?? 0) - (b.moyenne ?? 0));

  return (
    <div aria-busy={chargement} className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <AccueilPhoto
          actions={
            onAnnoncer ? (
              <button className={boutonClair} onClick={onAnnoncer} type="button">
                <Megaphone aria-hidden="true" className="h-4 w-4" />
                Écrire une annonce
              </button>
            ) : null
          }
          photo="campus"
          texte={
            !tableau ? null : classes.length === 0 ? (
              <p>Aucune classe pour l’instant. Créez la première dans la rubrique Classes.</p>
            ) : (
              <>
                <p>
                  {pluriel(classes.length, "classe")}, {pluriel(totaux.effectif, "élève")}
                  {totaux.aRejoindre ? `, et ${totaux.aRejoindre} de vos listes pas encore inscrits` : ""}.
                </p>
                <p>
                  {totaux.aCompleter
                    ? `${pluriel(totaux.aCompleter, "classe")} à compléter.`
                    : "Rien à compléter dans les classes."}
                </p>
              </>
            )
          }
        >
          {etablissement.nom}
        </AccueilPhoto>

        <section aria-labelledby={`${id}-moyenne`} className="flex flex-col rounded-3xl bg-indigo-900 p-5 text-white sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-2xl font-bold" id={`${id}-moyenne`}>
              Moyenne de l’école
            </h2>
            {tableau?.periodes.length || periode ? (
              <>
                <label className="sr-only" htmlFor={`${id}-periode`}>
                  Période
                </label>
                <select
                  className="min-h-11 max-w-full rounded-xl border border-indigo-400 bg-indigo-800 px-3 text-sm font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                  id={`${id}-periode`}
                  onChange={(event) => setPeriode(event.target.value ? Number(event.target.value) : null)}
                  value={periode ?? ""}
                >
                  <option value="">Toute l’année</option>
                  {tableau?.periodes.map((p) => (
                    <option key={p.rang} value={p.rang}>
                      {p.nom}
                    </option>
                  ))}
                </select>
              </>
            ) : null}
          </div>
          {erreur ? (
            <p className="mt-3" role="alert">
              {erreur}
            </p>
          ) : !tableau ? (
            <p className="mt-3" role="status">
              Calcul des moyennes…
            </p>
          ) : totaux.moyenne === null ? (
            <p className="mt-3 text-indigo-50">Pas encore de moyenne sur cette période.</p>
          ) : (
            <>
              <div className="mt-2">
                <GrandeMoyenne valeur={totaux.moyenne} />
              </div>
              <p className="mt-1 text-indigo-50">
                {pluriel(totaux.sousMoyenne, "élève")} sous {SEUIL_MOYENNE}, sur {totaux.elevesNotes} noté
                {totaux.elevesNotes > 1 ? "s" : ""}
              </p>
              <div className="mt-6">
                <Barres
                  lignes={notees.slice(0, BARRES).map((c) => ({ cle: c.classe_id, nom: c.nom, valeur: c.moyenne ?? 0 }))}
                />
              </div>
              {notees.length > BARRES ? (
                <p className="mt-2 text-sm text-indigo-100">Les {BARRES} classes les plus basses, sur {notees.length}.</p>
              ) : null}
            </>
          )}
          <div className="mt-auto pt-5">
            <button
              className={boutonNuit}
              disabled={chargement}
              onClick={() => setRelance((n) => n + 1)}
              type="button"
            >
              <RefreshCw aria-hidden="true" className="h-4 w-4" />
              Actualiser
            </button>
          </div>
        </section>
      </div>

      {classes.length > 0 ? (
        <section aria-labelledby={`${id}-classes`} className="pb-6 pt-8">
          <h2 className="text-3xl font-bold sm:text-4xl" id={`${id}-classes`}>
            Les classes
          </h2>
          <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {classes.map((classe) => (
              <CarteClasse classe={classe} key={classe.classe_id} onOuvrir={onOuvrirClasse} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function CarteClasse({ classe, onOuvrir }: { classe: ClasseTableau; onOuvrir: Props["onOuvrirClasse"] }) {
  const points = aCompleter(classe);
  return (
    <li className={`flex flex-col gap-4 rounded-3xl p-5 sm:p-6 ${points.length ? "bg-sable" : "bg-sauge"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-titre text-3xl font-bold tracking-tight">{classe.nom}</h3>
          <p className="text-sm text-slate-800">
            {pluriel(classe.effectif, "élève")}
            {classe.professeur_principal ? `, ${classe.professeur_principal}` : ""}
          </p>
        </div>
        {classe.moyenne === null ? null : (
          <p className="text-right font-titre text-2xl font-bold tabular-nums">
            {nombre.format(classe.moyenne)}
            <span className="text-sm">/20</span>
            {classe.provisoires ? <span className="block font-sans text-sm font-normal">provisoire</span> : null}
          </p>
        )}
      </div>
      {classe.eleves_notes ? (
        <p className="text-sm text-slate-800">
          {classe.sous_moyenne} sur {classe.eleves_notes} sous {SEUIL_MOYENNE}
        </p>
      ) : null}
      {points.length ? (
        <ul className="space-y-1.5 text-sm font-medium">
          {points.map((point) => (
            <li className="flex gap-2" key={point}>
              <CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
              {point}
            </li>
          ))}
        </ul>
      ) : (
        <p className="flex gap-2 text-sm font-medium">
          <CircleCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          Rien à compléter
        </p>
      )}
      <button
        className={`mt-auto self-start ${boutonPrincipal}`}
        onClick={() => (classe.demandes ? onOuvrir(classe.classe_id, "eleves") : onOuvrir(classe.classe_id))}
        type="button"
      >
        Ouvrir <span className="sr-only">la classe {classe.nom}</span>
        <ArrowRight aria-hidden="true" className="h-4 w-4" />
      </button>
    </li>
  );
}
