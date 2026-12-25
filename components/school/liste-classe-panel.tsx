"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ClipboardList } from "lucide-react";

import type { EleveClasse } from "@/lib/api/ecole";
import {
  fetchListeClasse,
  importerListe,
  rattacherLigne,
  supprimerLigne,
  type LigneListe,
} from "@/lib/api/liste-classe";
import { nomEleve } from "@/lib/classe/synthese";
import { decoderFichier, lireListe, type LigneLue } from "@/lib/ecole/liste";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const bouton = "min-h-11 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-60";
const principal = `${bouton} bg-indigo-900 text-white hover:bg-indigo-700`;
const secondaire = `${bouton} border border-slate-300 text-slate-800 hover:bg-slate-50`;
const STATUTS = { a_rejoindre: "Pas encore inscrit", inscrit: "Dans la classe", parti: "A quitté l’établissement" };

function messageErreur(t: Traducteur, erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : t("Une erreur inattendue est survenue.");
}

const pluriel = (t: Traducteur, n: number, mot: string) => `${n} ${t(n > 1 ? `${mot}s` : mot)}`;
const dateFr = (iso: string) => iso.split("-").reverse().join("/");
const nomLigne = (l: { nom: string; prenom: string }) => `${l.nom} ${l.prenom}`;

/** Liste officielle de la classe : import, et qui a déjà rejoint. À monter avec `key={classeId}`. */
export function ListeClassePanel({
  classeId,
  eleves,
  lectureSeule = false,
}: {
  classeId: string;
  eleves: EleveClasse[];
  lectureSeule?: boolean;
}) {
  const t = useT();
  const [lignes, setLignes] = useState<LigneListe[] | null>(null);
  const [peutGerer, setPeutGerer] = useState(false);
  const [importOuvert, setImportOuvert] = useState(false);
  const [texte, setTexte] = useState("");
  const [apercu, setApercu] = useState<LigneLue[] | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [annonce, setAnnonce] = useState("");
  const titre = useRef<HTMLHeadingElement>(null);
  const champ = useRef<HTMLTextAreaElement>(null);
  const titreApercu = useRef<HTMLHeadingElement>(null);

  // `eleves` change quand une demande est acceptée : la liste se met à jour avec elle.
  useEffect(() => {
    let actif = true;
    fetchListeClasse(classeId)
      .then((liste) => {
        if (!actif) return;
        setLignes(liste.lignes);
        setPeutGerer(liste.peut_gerer);
      })
      .catch((cause: unknown) => {
        if (actif) setErreur(messageErreur(t, cause));
      });
    return () => {
      actif = false;
    };
  }, [classeId, eleves, t]);

  useEffect(() => {
    if (apercu) titreApercu.current?.focus();
  }, [apercu]);

  async function executer(action: () => Promise<string>) {
    setEnvoi(true);
    setErreur(null);
    setAnnonce("");
    try {
      const message = await action();
      setLignes((await fetchListeClasse(classeId)).lignes);
      setAnnonce(message);
      titre.current?.focus();
    } catch (cause) {
      setErreur(messageErreur(t, cause));
    } finally {
      setEnvoi(false);
    }
  }

  function verifier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const lues = lireListe(texte);
    const valides = lues.filter((l) => !l.probleme).length;
    if (valides === 0 || valides > 200) {
      setErreur(
        valides === 0
          ? t("Aucun élève reconnu. Collez une ligne par élève : nom, prénom et, si possible, date de naissance.")
          : t("200 élèves au plus par import."),
      );
      champ.current?.focus();
      return;
    }
    setErreur(null);
    setApercu(lues);
  }

  function importer() {
    const eleves_ = (apercu ?? [])
      .filter((l) => !l.probleme)
      .map(({ nom, prenom, date_naissance, matricule }) => ({ nom, prenom, date_naissance, matricule }));
    void executer(async () => {
      const r = await importerListe(classeId, eleves_);
      setApercu(null);
      setTexte("");
      setImportOuvert(false);
      return [
        t("{0} ajouté{1}", pluriel(t, r.ajoutes, "élève"), r.ajoutes > 1 ? "s" : ""),
        r.doublons ? t("{0} déjà sur la liste", r.doublons) : "",
        r.rattaches ? t("{0} reconnu{1} parmi les inscrits", r.rattaches, r.rattaches > 1 ? "s" : "") : "",
      ]
        .filter(Boolean)
        .join(", ")
        .concat(".");
    });
  }

  if (!lignes) {
    return erreur ? (
      <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
        {t(erreur)}</p>
    ) : null;
  }
  const modifiable = peutGerer && !lectureSeule;
  if (lignes.length === 0 && !modifiable) return null;

  const inscrits = lignes.filter((l) => l.statut === "inscrit").length;
  const libres = lignes.filter((l) => l.statut !== "inscrit");
  const rattachees = new Set(lignes.map((l) => l.inscription_id));
  const horsListe = lignes.length > 0 ? eleves.filter((e) => !rattachees.has(e.inscription_id)) : [];
  const ignorees = apercu?.filter((l) => l.probleme) ?? [];
  const retenues = apercu?.filter((l) => !l.probleme) ?? [];

  return (
    <section
      aria-labelledby="liste-classe-titre"
      className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-100 text-indigo-700">
            <ClipboardList aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 ref={titre} id="liste-classe-titre" tabIndex={-1} className="text-2xl font-bold">
              {t("Liste de la classe")}
            </h2>
            <p className="text-sm text-slate-600">
              {lignes.length > 0
                ? t("{0} sur {1} {2} rejoint GradeTrack.", inscrits, pluriel(t, lignes.length, "élève"), inscrits > 1 ? t("ont") : t("a"))
                : t("Collez votre liste Excel : chaque élève qui entre avec le code retrouve sa ligne.")}
            </p>
          </div>
        </div>
        {modifiable && !importOuvert ? (
          <button type="button" className={lignes.length ? secondaire : principal} onClick={() => setImportOuvert(true)}>
            {lignes.length ? t("Ajouter des élèves") : t("Importer la liste")}
          </button>
        ) : null}
      </div>

      <p role="status" className={annonce ? "text-sm font-medium text-emerald-800" : "sr-only"}>
        {t(annonce)}</p>
      {erreur ? (
        <p id="liste-erreur" role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {t(erreur)}</p>
      ) : null}

      {importOuvert && !apercu ? (
        <form onSubmit={verifier} className="space-y-3 border-t border-slate-200 pt-4">
          <div>
            <label htmlFor="liste-texte" className="mb-1 block text-sm font-medium text-slate-700">
              {t("Élèves, un par ligne")}
            </label>
            <p id="liste-aide" className="mb-2 text-sm text-slate-600">
              {t("Copiez les colonnes depuis Excel avec leurs titres (Matricule, Nom, Prénom, Date de naissance), puis collez-les ici. Le matricule et la date sont facultatifs. Coller la liste de nouveau complète les matricules manquants.")}
            </p>
            <textarea
              ref={champ}
              id="liste-texte"
              rows={8}
              required
              autoComplete="off"
              spellCheck={false}
              value={texte}
              aria-invalid={erreur ? true : undefined}
              aria-describedby={erreur ? "liste-aide liste-erreur" : "liste-aide"}
              onChange={(e) => {
                setTexte(e.target.value);
                setErreur(null);
              }}
              className="w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="liste-fichier" className="mb-1 block text-sm font-medium text-slate-700">
              {t("Ou choisissez un fichier CSV")}
            </label>
            <input
              id="liste-fichier"
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              className="block w-full text-sm text-slate-700"
              onChange={(e) => {
                const fichier = e.target.files?.[0];
                if (!fichier) return;
                if (fichier.size > 500_000) {
                  setErreur(t("Fichier trop volumineux pour une liste de classe."));
                  return;
                }
                void fichier.arrayBuffer().then((octets) => {
                  setTexte(decoderFichier(octets));
                  setErreur(null);
                });
              }}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={principal}>
              {t("Vérifier la liste")}
            </button>
            <button
              type="button"
              className={secondaire}
              onClick={() => {
                setImportOuvert(false);
                setErreur(null);
                titre.current?.focus();
              }}
            >
              {t("Annuler")}
            </button>
          </div>
        </form>
      ) : null}

      {apercu ? (
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <h3 ref={titreApercu} tabIndex={-1} className="font-semibold text-slate-900">
            {t("{0} à ajouter", pluriel(t, retenues.length, "élève"))}
          </h3>
          {ignorees.length > 0 ? (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              <p className="font-semibold">{t("{0} non importée{1} :", pluriel(t, ignorees.length, "ligne"), ignorees.length > 1 ? "s" : "")}</p>
              <ul className="list-disc pl-5">
                {ignorees.map((l) => (
                  <li key={l.numero}>
                    {t("Ligne {0} ({1}) : {2}", l.numero, nomLigne(l).trim() || t("vide"), t(l.probleme ?? ""))}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="max-h-80 overflow-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{t("Élèves reconnus dans la liste collée")}</caption>
              <thead className="sticky top-0 bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-3 py-2 font-semibold">{t("Nom")}</th>
                  <th scope="col" className="px-3 py-2 font-semibold">{t("Prénom")}</th>
                  <th scope="col" className="px-3 py-2 font-semibold">{t("Naissance")}</th>
                  <th scope="col" className="px-3 py-2 font-semibold">{t("Matricule")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {retenues.map((l) => (
                  <tr key={l.numero}>
                    <td className="px-3 py-2 font-medium text-slate-900">{l.nom}</td>
                    <td className="px-3 py-2">{l.prenom}</td>
                    <td className="px-3 py-2 tabular-nums">{l.date_naissance ? dateFr(l.date_naissance) : "—"}</td>
                    <td className="px-3 py-2 tabular-nums">{l.matricule ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={envoi} className={principal} onClick={importer}>
              {t("Ajouter {0}", pluriel(t, retenues.length, "élève"))}
            </button>
            <button type="button" disabled={envoi} className={secondaire} onClick={() => setApercu(null)}>
              {t("Corriger la liste")}
            </button>
          </div>
        </div>
      ) : null}

      {modifiable && horsListe.length > 0 && libres.length > 0 ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
          <h3 className="text-sm font-semibold text-slate-900">{t("Inscrits à rattacher à leur ligne")}</h3>
          <p className="text-sm text-slate-700">{t("Leur nom ne correspond pas exactement à la liste.")}</p>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {horsListe.map((eleve) => (
              <li key={eleve.inscription_id}>
                <form
                  className="flex items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const ligne = String(new FormData(e.currentTarget).get("ligne") ?? "");
                    void executer(async () => {
                      await rattacherLigne(classeId, ligne, eleve.inscription_id);
                      return t("{0} est rattaché à la liste.", nomEleve(eleve));
                    });
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <label htmlFor={`rattacher-${eleve.inscription_id}`} className="mb-1 block break-words text-sm text-slate-800">
                      {nomEleve(eleve)}
                    </label>
                    <select
                      id={`rattacher-${eleve.inscription_id}`}
                      name="ligne"
                      required
                      defaultValue=""
                      className="min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900"
                    >
                      <option value="">{t("Choisissez sa ligne")}</option>
                      {libres.map((l) => (
                        <option key={l.id} value={l.id}>
                          {nomLigne(l)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button type="submit" disabled={envoi} className={secondaire}>
                    {t("Rattacher")}{" "}<span className="sr-only">{nomEleve(eleve)}</span>
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {lignes.length > 0 ? (
        <details>
          <summary className="cursor-pointer py-2 text-sm font-semibold text-indigo-700">
            {t("Voir la liste ({0})", pluriel(t, lignes.length, "élève"))}
          </summary>
          <ul className="mt-2 divide-y divide-slate-200 rounded-xl border border-slate-200">
            {lignes.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">{nomLigne(l)}</p>
                  <p className="text-slate-600">
                    {t(STATUTS[l.statut])}{l.date_naissance ? t(", né(e) le {0}", dateFr(l.date_naissance)) : ""}</p>
                </div>
                {modifiable ? (
                  <button
                    type="button"
                    disabled={envoi}
                    className={secondaire}
                    onClick={() =>
                      void executer(async () => {
                        if (l.statut === "inscrit") {
                          await rattacherLigne(classeId, l.id, null);
                          return t("Ligne de {0} détachée. L’élève reste dans la classe.", nomLigne(l));
                        }
                        await supprimerLigne(classeId, l.id);
                        return t("{0} retiré de la liste.", nomLigne(l));
                      })
                    }
                  >
                    {l.statut === "inscrit" ? t("Détacher") : t("Retirer")}{" "}
                    <span className="sr-only">{nomLigne(l)}</span>
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
