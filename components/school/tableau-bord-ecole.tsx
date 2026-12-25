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
import { useT } from "@/lib/langue/contexte";
import { parLocale } from "@/lib/langue/formats";
import type { Traducteur } from "@/lib/langue/traduire";

const nombre = parLocale((locale) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }));
const pluriel = (t: Traducteur, n: number, mot: string) => `${n} ${t(n > 1 || (n === 0 && t.langue === "en") ? `${mot}s` : mot)}`;
/** Au-delà, la carte bleu nuit devient illisible : on garde les classes les plus basses. */
const BARRES = 8;

function messageErreur(t: Traducteur, erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : t("Une erreur inattendue est survenue.");
}

type Props = {
  /** Avec des demandes d'entrée en attente, la classe s'ouvre sur ses élèves. */
  onOuvrirClasse: (classeId: string, onglet?: "eleves") => void;
  onAnnoncer?: () => void;
};

/** L'école aujourd'hui : ce qui va, ce qui manque, classe par classe. */
export function TableauBordEcole(props: Props) {
  const t = useT();
  const [etablissements, setEtablissements] = useState<EtablissementAdmin[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    fetchEtablissementsAdmin()
      .then((liste) => actif && setEtablissements(liste))
      .catch((cause) => actif && setErreur(messageErreur(t, cause)));
    return () => {
      actif = false;
    };
  }, [t]);

  if (erreur) {
    return (
      <p className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-800" role="alert">
        {t(erreur)}</p>
    );
  }
  if (!etablissements) {
    return (
      <p className="grid min-h-96 place-items-center rounded-3xl bg-indigo-900 p-5 text-white" role="status">
        {t("Chargement de l’école…")}
      </p>
    );
  }
  return etablissements.map((etablissement) => (
    <CarteTableau etablissement={etablissement} key={etablissement.id} {...props} />
  ));
}

function CarteTableau({ etablissement, onOuvrirClasse, onAnnoncer }: Props & { etablissement: EtablissementAdmin }) {
  const t = useT();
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
        setErreur(messageErreur(t, cause));
      })
      .finally(() => actif && setChargement(false));
    return () => {
      actif = false;
    };
  }, [etablissement.id, periode, relance, t]);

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
                {t("Écrire une annonce")}
              </button>
            ) : null
          }
          photo="campus"
          texte={
            !tableau ? null : classes.length === 0 ? (
              <p>{t("Aucune classe pour l’instant. Créez la première dans la rubrique Classes.")}</p>
            ) : (
              <>
                <p>
                  {pluriel(t, classes.length, "classe")}, {pluriel(t, totaux.effectif, "élève")}
                  {totaux.aRejoindre ? t(", et {0} de vos listes pas encore inscrits", totaux.aRejoindre) : ""}.
                </p>
                <p>
                  {totaux.aCompleter
                    ? t("{0} à compléter.", pluriel(t, totaux.aCompleter, "classe"))
                    : t("Rien à compléter dans les classes.")}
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
              {t("Moyenne de l’école")}
            </h2>
            {tableau?.periodes.length || periode ? (
              <>
                <label className="sr-only" htmlFor={`${id}-periode`}>
                  {t("Période")}
                </label>
                <select
                  className="min-h-11 max-w-full rounded-xl border border-indigo-400 bg-indigo-800 px-3 text-sm font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                  id={`${id}-periode`}
                  onChange={(event) => setPeriode(event.target.value ? Number(event.target.value) : null)}
                  value={periode ?? ""}
                >
                  <option value="">{t("Toute l’année")}</option>
                  {tableau?.periodes.map((p) => (
                    <option key={p.rang} value={p.rang}>
                      {t(p.nom)}
                    </option>
                  ))}
                </select>
              </>
            ) : null}
          </div>
          {erreur ? (
            <p className="mt-3" role="alert">
              {t(erreur)}</p>
          ) : !tableau ? (
            <p className="mt-3" role="status">
              {t("Calcul des moyennes…")}
            </p>
          ) : totaux.moyenne === null ? (
            <p className="mt-3 text-indigo-50">{t("Pas encore de moyenne sur cette période.")}</p>
          ) : (
            <>
              <div className="mt-2">
                <GrandeMoyenne valeur={totaux.moyenne} />
              </div>
              <p className="mt-1 text-indigo-50">
                {t("{0} sous {1}, sur {2} noté{3}", pluriel(t, totaux.sousMoyenne, "élève"), SEUIL_MOYENNE, totaux.elevesNotes, totaux.elevesNotes > 1 ? "s" : "")}
              </p>
              <div className="mt-6">
                <Barres
                  lignes={notees.slice(0, BARRES).map((c) => ({ cle: c.classe_id, nom: c.nom, valeur: c.moyenne ?? 0 }))}
                />
              </div>
              {notees.length > BARRES ? (
                <p className="mt-2 text-sm text-indigo-100">{t("Les {0} classes les plus basses, sur {1}.", BARRES, notees.length)}</p>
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
              {t("Actualiser")}
            </button>
          </div>
        </section>
      </div>

      {classes.length > 0 ? (
        <section aria-labelledby={`${id}-classes`} className="pb-6 pt-8">
          <h2 className="text-3xl font-bold sm:text-4xl" id={`${id}-classes`}>
            {t("Les classes")}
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
  const t = useT();
  const points = aCompleter(classe, t);
  return (
    <li className={`flex flex-col gap-4 rounded-3xl p-5 sm:p-6 ${points.length ? "bg-sable" : "bg-sauge"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-titre text-3xl font-bold tracking-tight">{classe.nom}</h3>
          <p className="text-sm text-slate-800">
            {pluriel(t, classe.effectif, "élève")}
            {classe.professeur_principal ? `, ${classe.professeur_principal}` : ""}
          </p>
        </div>
        {classe.moyenne === null ? null : (
          <p className="text-right font-titre text-2xl font-bold tabular-nums">
            {nombre(t).format(classe.moyenne)}
            <span className="text-sm">/20</span>
            {classe.provisoires ? <span className="block font-sans text-sm font-normal">{t("provisoire")}</span> : null}
          </p>
        )}
      </div>
      {classe.eleves_notes ? (
        <p className="text-sm text-slate-800">
          {t("{0} sur {1} sous {2}", classe.sous_moyenne, classe.eleves_notes, SEUIL_MOYENNE)}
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
          {t("Rien à compléter")}
        </p>
      )}
      <button
        className={`mt-auto self-start ${boutonPrincipal}`}
        onClick={() => (classe.demandes ? onOuvrir(classe.classe_id, "eleves") : onOuvrir(classe.classe_id))}
        type="button"
      >
        {t("Ouvrir")}{" "}<span className="sr-only">{t("la classe {0}", classe.nom)}</span>
        <ArrowRight aria-hidden="true" className="h-4 w-4" />
      </button>
    </li>
  );
}
