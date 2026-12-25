"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { BookmarkPlus, BookOpenText, ExternalLink, GraduationCap, Search } from "lucide-react";

import { AjouterAuCarnet } from "@/components/carnet/ajouter-au-carnet";
import { ApercuLien } from "@/components/ui/apercu-lien";
import { boutonClair, boutonNeutre, boutonPrincipal } from "@/components/ui/boutons";
import { segmentsExtrait } from "@/lib/api/carnets";
import {
  chercherAvecEureka,
  chercherPartout,
  fetchThemes,
  type CoursTrouve,
  type PageConseillee,
  type ResultatsRecherche,
  type ThemeClasse,
} from "@/lib/api/recherche";
import type { RessourceARanger } from "@/lib/ressources/carnet";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";
import { SITES_PARTENAIRES } from "@/lib/ressources/lecture";
import { LIBELLES_MATIERES } from "@/lib/ressources/referentiel";

const messageErreur = (t: Traducteur, cause: unknown) =>
  cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue.");

const lienDuCours = (cours: CoursTrouve) =>
  cours.origine === "classe"
    ? "/ecole"
    : `/dashboard/carnets/${cours.carnet_id}?source=${cours.source_id}${cours.passage_id ? `&passage=${cours.passage_id}` : ""}`;

function LigneCours({ cours }: { cours: CoursTrouve }) {
  const t = useT();
  const Icone = cours.origine === "classe" ? GraduationCap : BookOpenText;
  return (
    <li>
      <Link
        className="flex h-full gap-3 rounded-2xl bg-white p-4 transition-colors hover:bg-sauge-clair focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
        href={lienDuCours(cours)}
      >
        <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-900 text-white">
          <Icone className="h-5 w-5" />
        </span>
        <span className="min-w-0">
          <span className="block break-words font-bold">{cours.titre}</span>
          <span className="block text-sm text-slate-700">
            {cours.origine === "classe"
              ? t("Partagé par votre professeur, {0}", t(cours.matiere ?? ""))
              : t("Carnet « {0} »", cours.carnet_titre ?? "")}
          </span>
          {cours.extrait ? (
            <span className="mt-1 block break-words text-sm leading-6 text-slate-800">
              {segmentsExtrait(cours.extrait).map((segment, i) =>
                segment.trouve ? (
                  <mark className="rounded bg-sable px-0.5 font-semibold text-inherit" key={i}>{segment.texte}</mark>
                ) : (
                  <span key={i}>{segment.texte}</span>
                ),
              )}
            </span>
          ) : null}
        </span>
      </Link>
    </li>
  );
}

function LigneLien({ lien, onRanger }: {
  lien: RessourceARanger & { note?: string | null };
  onRanger: (lien: RessourceARanger) => void;
}) {
  const t = useT();
  return (
    <li className="rounded-2xl bg-white p-2">
      <div className="flex items-stretch gap-1.5">
        <div className="min-w-0 flex-1">
          <ApercuLien matiere={LIBELLES_MATIERES[lien.matieres[0]] ?? ""} titre={lien.titre} url={lien.url} />
        </div>
        <button
          aria-label={t("Ajouter {0} à un carnet", lien.titre)}
          className="grid w-11 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-800 transition-colors hover:bg-indigo-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          onClick={() => onRanger(lien)}
          title={t("Ajouter à un carnet")}
          type="button"
        >
          <BookmarkPlus aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>
      {lien.note ? <p className="px-2 pb-1 pt-2 text-sm leading-6 text-slate-800">{lien.note}</p> : null}
    </li>
  );
}

type Eureka = { pages: PageConseillee[]; restantes: number };

/** Une seule barre : mes cours, ceux de ma classe, les liens vérifiés, puis Eureka si besoin. */
export function RechercheGlobale({ depart = "" }: { depart?: string }) {
  const t = useT();
  const [saisie, setSaisie] = useState(depart);
  const [cherche, setCherche] = useState("");
  const [themes, setThemes] = useState<ThemeClasse[]>([]);
  const [matiere, setMatiere] = useState<string | null>(null);
  const [resultats, setResultats] = useState<ResultatsRecherche | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [eureka, setEureka] = useState<Eureka | null>(null);
  const [eurekaEnCours, setEurekaEnCours] = useState(false);
  const [erreurEureka, setErreurEureka] = useState<string | null>(null);
  const [aRanger, setARanger] = useState<RessourceARanger | null>(null);
  const derniere = useRef("");
  const zone = useRef<HTMLElement>(null);

  useEffect(() => {
    let actif = true;
    // Un raccourci : sans lui, la barre marche quand même.
    fetchThemes().then((lus) => actif && setThemes(lus)).catch(() => undefined);
    return () => {
      actif = false;
    };
  }, []);

  const lancer = useCallback((texte: string) => {
    const q = texte.trim().slice(0, 100);
    if (q.length < 2) return;
    setSaisie(q);
    setCherche(q);
    // L'adresse garde la recherche : retour arrière et rechargement la retrouvent.
    window.history.replaceState(null, "", `/dashboard/ressources?${new URLSearchParams({ q })}`);
  }, []);

  useEffect(() => {
    if (depart) lancer(depart);
  }, [depart, lancer]);

  useEffect(() => {
    derniere.current = cherche;
    if (!cherche) return;
    let actif = true;
    setEnCours(true);
    setErreur(null);
    setResultats(null);
    setEureka(null);
    setErreurEureka(null);
    setEurekaEnCours(false);
    chercherPartout(cherche)
      .then((lus) => actif && setResultats(lus))
      .catch((cause: unknown) => actif && setErreur(messageErreur(t, cause)))
      .finally(() => actif && setEnCours(false));
    return () => {
      actif = false;
    };
  }, [cherche, t]);

  // Sur téléphone, les résultats sont sous la barre et les thèmes.
  useEffect(() => {
    if (resultats) zone.current?.scrollIntoView?.({ block: "start" });
  }, [resultats]);

  async function demanderEureka() {
    const demande = cherche;
    setErreurEureka(null);
    setEurekaEnCours(true);
    try {
      const lu = await chercherAvecEureka(demande);
      // L'élève a pu lancer une autre recherche entre-temps.
      if (derniere.current === demande) setEureka(lu);
    } catch (cause) {
      if (derniere.current === demande) setErreurEureka(messageErreur(t, cause));
    } finally {
      if (derniere.current === demande) setEurekaEnCours(false);
    }
  }

  const matieres = Array.from(new Set(themes.map((theme) => theme.matiere)));
  const matiereVue = matiere ?? matieres[0];
  const vide = resultats !== null && resultats.cours.length === 0 && resultats.ressources.length === 0;

  return (
    <div className="space-y-6">
      <section aria-labelledby="titre-recherche" className="rounded-3xl bg-indigo-900 p-5 text-white sm:p-7">
        <h2 className="text-2xl font-bold" id="titre-recherche">{t("Que voulez-vous comprendre ?")}</h2>
        <form
          action="/dashboard/ressources"
          className="mt-4 flex flex-col gap-3 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            lancer(saisie);
          }}
          role="search"
        >
          <div className="relative min-w-0 flex-1">
            <Search aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-600" />
            <input
              aria-label={t("Chercher dans mes cours et les ressources")}
              className="min-h-14 w-full rounded-2xl bg-white pl-12 pr-4 text-lg text-slate-900 placeholder:text-slate-600 focus:outline-none focus:ring-4 focus:ring-sauge"
              enterKeyHint="search"
              maxLength={100}
              minLength={2}
              name="q"
              onChange={(event) => setSaisie(event.target.value)}
              placeholder={t("Thalès 4e, photosynthèse…")}
              required
              type="search"
              value={saisie}
            />
          </div>
          <button className={`${boutonClair} !min-h-14 !rounded-2xl !px-6 !text-base`} type="submit">{t("Chercher")}</button>
        </form>

        {matieres.length > 0 ? (
          <div className="mt-5">
            <div aria-label={t("Matière des thèmes")} className="flex flex-wrap gap-2" role="group">
              {matieres.map((code) => (
                <button
                  aria-pressed={code === matiereVue}
                  className="min-h-11 rounded-xl bg-indigo-700 px-4 text-sm font-semibold hover:bg-indigo-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white aria-pressed:bg-sable aria-pressed:text-indigo-900"
                  key={code}
                  onClick={() => setMatiere(code)}
                  type="button"
                >
                  {t(LIBELLES_MATIERES[code] ?? code)}
                </button>
              ))}
            </div>
            <ul aria-label={t("Thèmes de votre classe")} className="mt-3 flex gap-2 overflow-x-auto pb-2 sm:flex-wrap sm:overflow-visible">
              {themes.filter((theme) => theme.matiere === matiereVue).map((theme) => (
                <li className="shrink-0" key={theme.theme}>
                  <button
                    className="min-h-11 rounded-full bg-white px-4 text-sm font-semibold text-indigo-900 hover:bg-sauge focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    onClick={() => lancer(theme.theme)}
                    type="button"
                  >
                    {theme.theme}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {enCours ? <p className="font-medium text-slate-700" role="status">{t("Recherche…")}</p> : null}
      {erreur ? <p className="rounded-2xl bg-red-50 p-4 text-red-900" role="alert">{t(erreur)}</p> : null}

      {resultats ? (
        <section aria-labelledby="titre-resultats" ref={zone} className="scroll-mt-24 space-y-6 rounded-3xl bg-sauge-clair p-5 sm:p-7">
          <div role="status">
            <h2 className="text-2xl font-bold" id="titre-resultats">{t("Résultats pour « {0} »", cherche)}</h2>
            {resultats.correction ? (
              <p className="mt-1">{t("Nous avons aussi cherché « {0} ».", resultats.correction)}</p>
            ) : null}
            {vide ? <p className="mt-1">{t("Rien dans vos cours ni dans nos liens. Eureka peut chercher plus loin.")}</p> : null}
          </div>

          {resultats.cours.length > 0 ? (
            <div>
              <h3 className="text-lg font-bold">{t("Dans vos cours")}</h3>
              <ul className="mt-3 grid gap-3 md:grid-cols-2">
                {resultats.cours.map((cours, i) => <LigneCours cours={cours} key={cours.source_id ?? i} />)}
              </ul>
            </div>
          ) : null}

          {resultats.ressources.length > 0 ? (
            <div>
              <h3 className="text-lg font-bold">{t("Pour mieux comprendre")}</h3>
              <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2">
                {resultats.ressources.map((lien) => <LigneLien key={lien.url} lien={lien} onRanger={setARanger} />)}
              </ul>
            </div>
          ) : null}

          <div className="rounded-2xl bg-white p-4 sm:p-5">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img alt="" className="h-12 w-12 shrink-0" height={48} src="/eureka-petit.svg" width={48} />
              <div className="min-w-0">
                <h3 className="text-lg font-bold">{t("Chercher plus loin avec Eureka")}</h3>
                <p className="text-sm text-slate-700">
                  {t("Notre IA choisit pour vous des pages de Wikipédia, Vikidia et Wikiversité.")}
                </p>
              </div>
            </div>
            {erreurEureka ? <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-900" role="alert">{t(erreurEureka)}</p> : null}
            {eureka ? (
              <div className="mt-4" role="status">
                {eureka.pages.length > 0 ? (
                  <ol className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2">
                    {eureka.pages.map((page) => (
                      <LigneLien
                        key={page.url}
                        lien={{ titre: page.titre, url: page.url, matieres: [], description: page.raison, note: page.raison }}
                        onRanger={setARanger}
                      />
                    ))}
                  </ol>
                ) : (
                  <p>{t("Eureka n’a rien trouvé de sûr. Essayez avec d’autres mots.")}</p>
                )}
                <p className="mt-3 text-sm text-slate-700">
                  {t("Demandes restantes aujourd’hui : {0}", eureka.restantes)}
                </p>
              </div>
            ) : (
              <button className={`mt-4 ${boutonPrincipal}`} disabled={eurekaEnCours} onClick={() => void demanderEureka()} type="button">
                <Search aria-hidden="true" className="h-4 w-4" />
                {eurekaEnCours ? t("Eureka cherche…") : t("Demander à Eureka")}
              </button>
            )}
          </div>

          <div>
            <h3 className="text-lg font-bold">{t("Continuer sur un autre site")}</h3>
            <ul className="mt-3 flex flex-wrap gap-2">
              {SITES_PARTENAIRES.map((site) => (
                <li key={site.nom}>
                  <a className={boutonNeutre} href={site.adresse(resultats.correction ?? cherche)} rel="noopener noreferrer" target="_blank">
                    {site.nom}
                    <ExternalLink aria-hidden="true" className="h-4 w-4" />
                    <span className="sr-only">{t("(nouvel onglet)")}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}
      {aRanger ? <AjouterAuCarnet onFermer={() => setARanger(null)} ressource={aRanger} /> : null}
    </div>
  );
}
