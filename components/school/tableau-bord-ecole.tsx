"use client";

import { useEffect, useState } from "react";
import { LayoutDashboard, RefreshCw } from "lucide-react";

import { fetchEtablissementsAdmin, type EtablissementAdmin } from "@/lib/api/ecole";
import { fetchTableauBord, type TableauBord } from "@/lib/api/tableau-bord";
import { SEUIL_MOYENNE } from "@/lib/classe/synthese";
import { aCompleter, totauxEcole } from "@/lib/ecole/tableau-bord";

const nombre = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const sur20 = (valeur: number | null) => (valeur === null ? "—" : `${nombre.format(valeur)}/20`);

function messageErreur(erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : "Une erreur inattendue est survenue.";
}

/** Suivi de toutes les classes, par établissement. `version` change : on recharge. */
export function TableauBordEcole({
  version,
  onOuvrirClasse,
}: {
  version: number;
  onOuvrirClasse: (classeId: string) => void;
}) {
  const [etablissements, setEtablissements] = useState<EtablissementAdmin[]>([]);

  useEffect(() => {
    let actif = true;
    // En cas d'échec, le profil de l'établissement, juste au-dessus, affiche déjà l'erreur.
    fetchEtablissementsAdmin()
      .then((liste) => actif && setEtablissements(liste))
      .catch(() => undefined);
    return () => {
      actif = false;
    };
  }, []);

  return etablissements.map((etablissement) => (
    <CarteTableau
      key={etablissement.id}
      etablissement={etablissement}
      onOuvrirClasse={onOuvrirClasse}
      version={version}
    />
  ));
}

function Chiffre({ label, valeur, detail }: { label: string; valeur: string; detail?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
      <dt className="text-sm font-medium text-slate-600">{label}</dt>
      <dd className="mt-1 text-2xl font-bold text-slate-900">{valeur}</dd>
      {detail ? <dd className="mt-0.5 text-sm text-slate-600">{detail}</dd> : null}
    </div>
  );
}

function CarteTableau({
  etablissement,
  version,
  onOuvrirClasse,
}: {
  etablissement: EtablissementAdmin;
  version: number;
  onOuvrirClasse: (classeId: string) => void;
}) {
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
  }, [etablissement.id, periode, relance, version]);

  const classes = tableau?.classes ?? [];
  const totaux = totauxEcole(classes);

  return (
    <section
      aria-busy={chargement}
      aria-labelledby={`${id}-titre`}
      className="space-y-5 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
            <LayoutDashboard aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 id={`${id}-titre`} className="text-base font-semibold text-slate-900">
              Tableau de bord de {etablissement.nom}
            </h2>
            <p className="text-sm text-slate-600">
              {tableau?.annee ? `Année ${tableau.annee}. ` : ""}Moyennes officielles, calculées sur les
              évaluations publiées.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          {tableau?.periodes.length || periode ? (
            <div>
              <label htmlFor={`${id}-periode`} className="mb-1 block text-sm font-medium text-slate-700">
                Période
              </label>
              <select
                id={`${id}-periode`}
                value={periode ?? ""}
                onChange={(event) => setPeriode(event.target.value ? Number(event.target.value) : null)}
                className="min-h-11 rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900"
              >
                <option value="">Toute l’année</option>
                {tableau?.periodes.map((p) => (
                  <option key={p.rang} value={p.rang}>
                    {p.nom}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <button
            type="button"
            disabled={chargement}
            onClick={() => setRelance((n) => n + 1)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw aria-hidden="true" className="h-4 w-4" />
            Actualiser
          </button>
        </div>
      </div>

      {erreur ? (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {erreur}
        </p>
      ) : null}
      {!tableau && !erreur ? (
        <p role="status" className="text-sm text-slate-600">
          Chargement du tableau de bord…
        </p>
      ) : null}
      {tableau && classes.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 p-5 text-sm text-slate-700">
          Aucune classe pour l’instant. Créez la première plus bas : elle apparaîtra ici.
        </p>
      ) : null}

      {classes.length > 0 ? (
        <>
          <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Chiffre
              label="Élèves inscrits"
              valeur={String(totaux.effectif)}
              detail={totaux.aRejoindre ? `${totaux.aRejoindre} de plus sur vos listes, pas encore inscrits` : undefined}
            />
            <Chiffre label="Moyenne de l’école" valeur={sur20(totaux.moyenne)} />
            <Chiffre
              label={`Élèves sous ${SEUIL_MOYENNE}`}
              valeur={String(totaux.sousMoyenne)}
              detail={`sur ${totaux.elevesNotes} noté${totaux.elevesNotes > 1 ? "s" : ""}`}
            />
            <Chiffre label="Classes à compléter" valeur={`${totaux.aCompleter} / ${classes.length}`} />
          </dl>

          <div
            aria-labelledby={`${id}-legende`}
            className="tableau-classes rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
            role="region"
            tabIndex={0}
          >
            <table>
              <caption id={`${id}-legende`} className="sr-only">
                Classes de {etablissement.nom}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Classe</th>
                  <th scope="col">Élèves</th>
                  <th scope="col">Moyenne</th>
                  <th scope="col">Sous {SEUIL_MOYENNE}</th>
                  <th scope="col">À compléter</th>
                  <th scope="col">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {classes.map((classe) => {
                  const points = aCompleter(classe);
                  return (
                    <tr key={classe.classe_id}>
                      <th scope="row">
                        {classe.nom}
                        {classe.professeur_principal ? (
                          <span className="block text-sm font-normal text-slate-600">
                            {classe.professeur_principal}
                          </span>
                        ) : null}
                      </th>
                      <td data-label="Élèves">
                        <div>
                          {classe.effectif}
                          {classe.a_rejoindre ? (
                            <span className="block text-sm text-slate-600">{classe.a_rejoindre} à rejoindre</span>
                          ) : null}
                        </div>
                      </td>
                      <td data-label="Moyenne">
                        <div className="font-semibold">
                          {sur20(classe.moyenne)}
                          {classe.provisoires ? (
                            <span className="block text-sm font-normal text-slate-600">provisoire</span>
                          ) : null}
                          {classe.moyenne !== null ? (
                            <span aria-hidden="true" className="relative mt-1.5 block h-1.5 w-24 rounded-full bg-indigo-100">
                              <span
                                className="block h-full rounded-full bg-indigo-600"
                                style={{ width: `${(classe.moyenne / 20) * 100}%` }}
                              />
                              <span className="absolute -inset-y-0.5 left-1/2 w-px bg-slate-700" />
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td data-label={`Sous ${SEUIL_MOYENNE}`}>
                        <div>{classe.eleves_notes ? `${classe.sous_moyenne} / ${classe.eleves_notes}` : "—"}</div>
                      </td>
                      <td data-label="À compléter">
                        {points.length ? (
                          <ul className="space-y-0.5 text-sm text-slate-800">
                            {points.map((point) => (
                              <li key={point}>{point}</li>
                            ))}
                          </ul>
                        ) : (
                          <div className="text-sm text-slate-600">Rien</div>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => onOuvrirClasse(classe.classe_id)}
                          className="min-h-11 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50"
                        >
                          Ouvrir <span className="sr-only">la classe {classe.nom}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </section>
  );
}
