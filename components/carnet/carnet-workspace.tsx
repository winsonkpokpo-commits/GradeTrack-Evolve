"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ExternalLink, FileText, FileUp, Link2, Search, Sparkles, Trash2, X } from "lucide-react";

import { DemanderPanel, type Echange } from "@/components/carnet/demander-panel";
import { FichesPanel, type BrouillonFiche } from "@/components/carnet/fiches-panel";
import { QuizPanel } from "@/components/carnet/quiz-panel";
import { genererDepuisSource, type QuestionQuiz } from "@/lib/api/etude";
import {
  ajouterLien,
  ajouterPdf,
  ajouterTexte,
  fetchCarnet,
  fetchSource,
  rechercherCarnet,
  segmentsExtrait,
  supprimerCarnet,
  supprimerSource,
  type CarnetDetail,
  type ResultatRecherche,
  type SourceCarnet,
  type SourceDetail,
  type TypeSource,
} from "@/lib/api/carnets";

const LIBELLES_TYPE: Record<TypeSource, string> = { texte: "Texte", lien: "Lien", pdf: "PDF" };
const ICONES_TYPE = { texte: FileText, lien: Link2, pdf: FileUp } as const;

const champ =
  "min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20";

function messageErreur(erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : "Une erreur inattendue est survenue.";
}

function Extrait({ texte }: { texte: string }) {
  return (
    <>
      {segmentsExtrait(texte).map((segment, index) =>
        segment.trouve ? (
          <mark className="rounded bg-amber-200/70 px-0.5 text-slate-900" key={index}>
            {segment.texte}
          </mark>
        ) : (
          <span key={index}>{segment.texte}</span>
        ),
      )}
    </>
  );
}

function AjoutSource({
  carnetId,
  onAjout,
}: {
  carnetId: string;
  onAjout: (source: SourceCarnet, generer: boolean) => void;
}) {
  const [onglet, setOnglet] = useState<TypeSource>("texte");
  const [titre, setTitre] = useState("");
  const [contenu, setContenu] = useState("");
  const [url, setUrl] = useState("");
  const [fichier, setFichier] = useState<File | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [generer, setGenerer] = useState(true);
  const champFichier = useRef<HTMLInputElement>(null);

  function reinitialiser() {
    setTitre("");
    setContenu("");
    setUrl("");
    setFichier(null);
    if (champFichier.current) champFichier.current.value = "";
  }

  async function envoyer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErreur(null);
    setEnvoi(true);
    try {
      let source: SourceCarnet;
      if (onglet === "texte") {
        source = await ajouterTexte(carnetId, { titre: titre.trim(), contenu });
      } else if (onglet === "lien") {
        source = await ajouterLien(carnetId, {
          titre: titre.trim(),
          url: url.trim(),
          ...(contenu.trim() ? { note: contenu } : {}),
        });
      } else {
        if (!fichier) throw new Error("Choisissez un fichier PDF.");
        source = await ajouterPdf(carnetId, fichier, titre);
      }
      // Un lien sans note n'a pas de texte : rien à générer.
      onAjout(source, generer && (onglet !== "lien" || Boolean(contenu.trim())));
      reinitialiser();
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <section
      aria-labelledby="titre-ajout-source"
      className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card"
    >
      <h2 className="text-base font-semibold text-slate-900" id="titre-ajout-source">
        Ajouter une source
      </h2>
      <div aria-label="Type de source" className="mt-3 flex gap-1.5" role="tablist">
        {(Object.keys(LIBELLES_TYPE) as TypeSource[]).map((type) => (
          <button
            aria-selected={onglet === type}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
              onglet === type ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
            key={type}
            onClick={() => {
              setOnglet(type);
              setErreur(null);
            }}
            role="tab"
            type="button"
          >
            {LIBELLES_TYPE[type]}
          </button>
        ))}
      </div>

      <form className="mt-4 space-y-3" onSubmit={(event) => void envoyer(event)}>
        <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
          <span>{onglet === "pdf" ? "Titre (facultatif)" : "Titre"}</span>
          <input
            className={champ}
            maxLength={200}
            onChange={(event) => setTitre(event.target.value)}
            placeholder={onglet === "lien" ? "Exemple : simulation PhET — circuits" : "Exemple : cours du 12 novembre"}
            required={onglet !== "pdf"}
            value={titre}
          />
        </label>

        {onglet === "lien" ? (
          <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
            <span>Adresse du lien</span>
            <input
              className={champ}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://…"
              required
              type="url"
              value={url}
            />
          </label>
        ) : null}

        {onglet === "pdf" ? (
          <div className="grid gap-1.5 text-xs">
            <label className="grid gap-1.5 font-semibold text-slate-700">
              <span>Fichier PDF (10 Mo au plus)</span>
              <input
                accept="application/pdf,.pdf"
                aria-describedby="aide-pdf"
                className="text-sm font-normal text-slate-700"
                onChange={(event) => setFichier(event.target.files?.[0] ?? null)}
                ref={champFichier}
                type="file"
              />
            </label>
            <p className="text-slate-500" id="aide-pdf">
              Seul le texte du PDF est conservé. Un scan ou une photo ne contient pas de texte :
              recopiez-le plutôt dans une source « Texte ».
            </p>
          </div>
        ) : (
          <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
            <span>{onglet === "lien" ? "Note (facultatif, utilisée par la recherche)" : "Contenu"}</span>
            <textarea
              className={`${champ} min-h-32`}
              maxLength={onglet === "lien" ? 20000 : 300000}
              onChange={(event) => setContenu(event.target.value)}
              placeholder={onglet === "lien" ? "Ce qu’il faut retenir de ce lien…" : "Collez ou tapez votre cours ici."}
              required={onglet === "texte"}
              value={contenu}
            />
          </label>
        )}

        {erreur ? (
          <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
            {erreur}
          </p>
        ) : null}
        <label className="flex items-start gap-2 text-xs text-slate-700">
          <input checked={generer} className="mt-0.5" onChange={(event) => setGenerer(event.target.checked)} type="checkbox" />
          <span>
            <span className="font-semibold">Créer automatiquement les fiches et le quiz (IA)</span>
            <span className="block text-slate-500">Seul le texte du cours est envoyé à l’IA, jamais votre nom ni vos notes.</span>
          </span>
        </label>
        <button
          className="min-h-10 rounded-xl bg-slate-950 px-5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
          disabled={envoi}
          type="submit"
        >
          {envoi ? "Ajout en cours…" : "Ajouter au carnet"}
        </button>
      </form>
    </section>
  );
}

type Onglet = "sources" | "demander" | "fiches" | "quiz";

const ONGLETS: { id: Onglet; libelle: string }[] = [
  { id: "sources", libelle: "Sources" },
  { id: "demander", libelle: "Demander" },
  { id: "fiches", libelle: "Fiches" },
  { id: "quiz", libelle: "Quiz" },
];

export function CarnetWorkspace({ carnetId }: { carnetId: string }) {
  const router = useRouter();
  const [carnet, setCarnet] = useState<CarnetDetail | null>(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [requete, setRequete] = useState("");
  const [resultats, setResultats] = useState<ResultatRecherche[] | null>(null);
  const [recherche, setRecherche] = useState(false);
  const [lecture, setLecture] = useState<{ source: SourceDetail; passageId: string | null } | null>(null);
  const [aSupprimer, setASupprimer] = useState<string | null>(null);
  const [onglet, setOnglet] = useState<Onglet>("sources");
  // Un onglet ouvert reste monté (caché) : un quiz en cours survit à la lecture d'une source.
  const [visites, setVisites] = useState<Onglet[]>(["sources"]);
  const [actualisationFiches, setActualisationFiches] = useState(0);
  const [actualisationQuiz, setActualisationQuiz] = useState(0);
  const [entrainement, setEntrainement] = useState<{ cle: number; questions: QuestionQuiz[] } | null>(null);
  const [brouillon, setBrouillon] = useState<BrouillonFiche | null>(null);
  const brouillonUtilise = useCallback(() => setBrouillon(null), []);
  const [echanges, setEchanges] = useState<Echange[]>([]);
  const [generation, setGeneration] = useState<{ etat: "en_cours" | "ok" | "erreur"; message: string } | null>(null);

  function changerOnglet(suivant: Onglet) {
    setOnglet(suivant);
    setVisites((actuels) => (actuels.includes(suivant) ? actuels : [...actuels, suivant]));
  }

  async function lancerGeneration(source: { id: string; titre: string }) {
    setGeneration({ etat: "en_cours", message: `L’IA prépare vos fiches et votre quiz depuis « ${source.titre} »…` });
    try {
      const resultat = await genererDepuisSource(carnetId, source.id);
      const fiches = `${resultat.nb_fiches} fiche${resultat.nb_fiches > 1 ? "s" : ""}`;
      const questions = `${resultat.nb_questions} question${resultat.nb_questions > 1 ? "s" : ""}`;
      setGeneration({
        etat: "ok",
        message: `${fiches} et ${questions} créées depuis « ${source.titre} ». Les fiches sont déjà dans vos révisions du jour.`,
      });
      setActualisationFiches((n) => n + 1);
      setActualisationQuiz((n) => n + 1);
    } catch (cause) {
      setGeneration({ etat: "erreur", message: messageErreur(cause) });
    }
  }

  const charger = useCallback(async () => {
    setErreur(null);
    setChargement(true);
    try {
      setCarnet(await fetchCarnet(carnetId));
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setChargement(false);
    }
  }, [carnetId]);

  useEffect(() => {
    void charger();
  }, [charger]);

  useEffect(() => {
    if (lecture?.passageId) {
      document.getElementById(`passage-${lecture.passageId}`)?.scrollIntoView?.({ block: "center" });
    }
  }, [lecture]);

  async function chercher(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!requete.trim()) return;
    setRecherche(true);
    setErreur(null);
    try {
      setResultats(await rechercherCarnet(carnetId, requete.trim()));
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setRecherche(false);
    }
  }

  async function ouvrir(sourceId: string, passageId: string | null = null) {
    setErreur(null);
    try {
      setLecture({ source: await fetchSource(carnetId, sourceId), passageId });
    } catch (cause) {
      setErreur(messageErreur(cause));
    }
  }

  async function retirerSource(sourceId: string) {
    setErreur(null);
    try {
      await supprimerSource(carnetId, sourceId);
      setCarnet((actuel) =>
        actuel
          ? { ...actuel, sources: actuel.sources.filter((s) => s.id !== sourceId), nb_sources: actuel.nb_sources - 1 }
          : actuel,
      );
      setResultats((actuels) => actuels?.filter((r) => r.source_id !== sourceId) ?? null);
      if (lecture?.source.id === sourceId) setLecture(null);
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setASupprimer(null);
    }
  }

  async function retirerCarnet() {
    setErreur(null);
    try {
      await supprimerCarnet(carnetId);
      router.push("/dashboard/carnets");
    } catch (cause) {
      setErreur(messageErreur(cause));
      setASupprimer(null);
    }
  }

  if (chargement) {
    return (
      <p className="text-sm font-medium text-slate-500" role="status">
        Chargement du carnet…
      </p>
    );
  }
  if (!carnet) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900" role="alert">
        <p>{erreur ?? "Carnet introuvable."}</p>
        <Link className="mt-2 inline-block font-semibold underline" href="/dashboard/carnets">
          Retour à mes carnets
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800"
            href="/dashboard/carnets"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Mes carnets
          </Link>
          <h2 className="mt-1 text-xl font-bold text-slate-900">{carnet.titre}</h2>
        </div>
        {aSupprimer === "carnet" ? (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-600">Supprimer ce carnet et toutes ses sources ?</span>
            <button
              className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-700"
              onClick={() => void retirerCarnet()}
              type="button"
            >
              Confirmer la suppression
            </button>
            <button className="font-semibold text-slate-600 underline" onClick={() => setASupprimer(null)} type="button">
              Annuler
            </button>
          </div>
        ) : (
          <button
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            onClick={() => setASupprimer("carnet")}
            type="button"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Supprimer le carnet
          </button>
        )}
      </div>

      {erreur ? (
        <p className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900" role="alert">
          {erreur}
        </p>
      ) : null}

      {generation ? (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 text-sm ${
            generation.etat === "erreur"
              ? "border-red-200 bg-red-50 text-red-900"
              : generation.etat === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-indigo-200 bg-indigo-50 text-indigo-900"
          }`}
          role={generation.etat === "erreur" ? "alert" : "status"}
        >
          <p className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
            {generation.message}
          </p>
          <span className="flex gap-3 text-xs font-semibold">
            {generation.etat === "ok" ? (
              <>
                <button className="underline" onClick={() => changerOnglet("fiches")} type="button">
                  Voir les fiches
                </button>
                <Link className="underline" href="/dashboard/revisions">
                  Réviser maintenant
                </Link>
              </>
            ) : null}
            {generation.etat !== "en_cours" ? (
              <button aria-label="Fermer le message" className="underline" onClick={() => setGeneration(null)} type="button">
                Fermer
              </button>
            ) : null}
          </span>
        </div>
      ) : null}

      <div aria-label="Sections du carnet" className="flex gap-1 rounded-xl bg-slate-100 p-1" role="tablist">
        {ONGLETS.map((item) => (
          <button
            aria-selected={onglet === item.id}
            // Onglet choisi : fond blanc et soulignement (jamais la couleur seule).
            className={`relative flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold aria-selected:after:absolute aria-selected:after:inset-x-4 aria-selected:after:bottom-0.5 aria-selected:after:border-b-2 aria-selected:after:border-indigo-600 ${
              onglet === item.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
            }`}
            id={`onglet-${item.id}`}
            key={item.id}
            onClick={() => changerOnglet(item.id)}
            role="tab"
            type="button"
          >
            {item.libelle}
          </button>
        ))}
      </div>

      {visites.includes("demander") ? (
        <div aria-labelledby="onglet-demander" hidden={onglet !== "demander"} id="panneau-demander" role="tabpanel">
          <DemanderPanel
            carnetId={carnetId}
            echanges={echanges}
            onCitation={(citation) => {
              changerOnglet("sources");
              void ouvrir(citation.source_id, citation.passage_id);
            }}
            onEchanges={setEchanges}
          />
        </div>
      ) : null}
      {visites.includes("fiches") ? (
        <div aria-labelledby="onglet-fiches" hidden={onglet !== "fiches"} id="panneau-fiches" role="tabpanel">
          <FichesPanel
            actualisation={actualisationFiches}
            brouillon={brouillon}
            carnetId={carnetId}
            onBrouillonUtilise={brouillonUtilise}
            onEntrainement={(questions) => {
              setEntrainement({ cle: Date.now(), questions });
              changerOnglet("quiz");
            }}
            onRelire={(sourceId, passageId) => {
              changerOnglet("sources");
              void ouvrir(sourceId, passageId);
            }}
          />
        </div>
      ) : null}
      {visites.includes("quiz") ? (
        <div aria-labelledby="onglet-quiz" hidden={onglet !== "quiz"} id="panneau-quiz" role="tabpanel">
          <QuizPanel
            actualisation={actualisationQuiz}
            carnetId={carnetId}
            entrainement={entrainement}
            onCitation={(citation) => {
              changerOnglet("sources");
              void ouvrir(citation.source_id, citation.passage_id);
            }}
            onFichesCreees={() => setActualisationFiches((n) => n + 1)}
          />
        </div>
      ) : null}
      <div aria-labelledby="onglet-sources" className="space-y-6" hidden={onglet !== "sources"} id="panneau-sources" role="tabpanel">
      <form
        className="flex flex-col gap-2 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card sm:flex-row"
        onSubmit={(event) => void chercher(event)}
        role="search"
        aria-label="Rechercher dans le carnet"
      >
        <label className="relative flex-1">
          <span className="sr-only">Rechercher dans mes sources</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            className={`${champ} pl-9`}
            maxLength={200}
            onChange={(event) => setRequete(event.target.value)}
            placeholder="Rechercher dans mes sources : loi d’Ohm, résistance…"
            type="search"
            value={requete}
          />
        </label>
        <button
          className="min-h-10 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          disabled={recherche || !requete.trim()}
          type="submit"
        >
          Rechercher
        </button>
      </form>

      {resultats !== null ? (
        <section aria-label="Résultats de la recherche" className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500" role="status">
            {resultats.length === 0
              ? "Aucun passage ne correspond à cette recherche."
              : `${resultats.length} passage${resultats.length > 1 ? "s" : ""} trouvé${resultats.length > 1 ? "s" : ""}`}
          </p>
          <ul className="space-y-2">
            {resultats.map((resultat) => (
              <li className="rounded-xl border border-slate-200 bg-white p-4" key={resultat.passage_id}>
                <p className="text-xs font-semibold text-slate-500">
                  {resultat.source_titre} · passage {resultat.ordre}
                </p>
                <p className="mt-1 text-sm leading-6 text-slate-700">
                  <Extrait texte={resultat.extrait} />
                </p>
                <button
                  className="mt-2 text-xs font-semibold text-indigo-700 underline-offset-2 hover:underline"
                  onClick={() => void ouvrir(resultat.source_id, resultat.passage_id)}
                  type="button"
                >
                  Voir le passage dans sa source
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="space-y-6">
          <section aria-labelledby="titre-sources" className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
            <h2 className="text-base font-semibold text-slate-900" id="titre-sources">
              Sources ({carnet.sources.length})
            </h2>
            {carnet.sources.length === 0 ? (
              <p className="mt-2 text-sm text-slate-600">
                Ajoutez un cours, un lien ou un PDF pour commencer.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {carnet.sources.map((source) => {
                  const Icone = ICONES_TYPE[source.type];
                  return (
                    <li className="flex items-center justify-between gap-3 py-2.5" key={source.id}>
                      <button
                        aria-label={`${source.titre} (${LIBELLES_TYPE[source.type]})`}
                        className="flex min-w-0 items-center gap-2 text-left text-sm font-medium text-slate-800 hover:text-indigo-700"
                        onClick={() => void ouvrir(source.id)}
                        type="button"
                      >
                        <Icone className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                        <span className="truncate">{source.titre}</span>
                      </button>
                      {aSupprimer === source.id ? (
                        <span className="flex shrink-0 items-center gap-2 text-xs">
                          <button
                            className="font-semibold text-red-700 underline"
                            onClick={() => void retirerSource(source.id)}
                            type="button"
                          >
                            Confirmer
                          </button>
                          <button className="text-slate-500 underline" onClick={() => setASupprimer(null)} type="button">
                            Annuler
                          </button>
                        </span>
                      ) : (
                        <button
                          aria-label={`Supprimer la source ${source.titre}`}
                          className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                          onClick={() => setASupprimer(source.id)}
                          type="button"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <AjoutSource
            carnetId={carnetId}
            onAjout={(source, generer) => {
              setCarnet((actuel) =>
                actuel
                  ? { ...actuel, sources: [...actuel.sources, source], nb_sources: actuel.nb_sources + 1 }
                  : actuel,
              );
              if (generer) void lancerGeneration(source);
            }}
          />
        </div>

        {lecture ? (
          <section
            aria-label={`Lecture : ${lecture.source.titre}`}
            className="max-h-[75vh] overflow-y-auto rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {LIBELLES_TYPE[lecture.source.type]}
                </p>
                <h2 className="text-base font-semibold text-slate-900">{lecture.source.titre}</h2>
                {lecture.source.url ? (
                  <a
                    className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline"
                    href={lecture.source.url}
                    rel="noreferrer"
                    target="_blank"
                  >
                    Ouvrir le lien
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                ) : null}
                {lecture.source.passages.length > 0 ? (
                  <button
                    className="mt-2 inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                    disabled={generation?.etat === "en_cours"}
                    onClick={() => void lancerGeneration(lecture.source)}
                    type="button"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Générer fiches et quiz (IA)
                  </button>
                ) : null}
              </div>
              <button
                aria-label="Fermer la lecture"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
                onClick={() => setLecture(null)}
                type="button"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {lecture.source.passages.length === 0 ? (
              <p className="mt-3 text-sm text-slate-600">Ce lien n’a pas de note.</p>
            ) : (
              <ol className="mt-3 space-y-3">
                {lecture.source.passages.map((passage) => (
                  <li
                    aria-current={passage.id === lecture.passageId ? "true" : undefined}
                    className={`whitespace-pre-line rounded-xl p-3 text-sm leading-6 text-slate-700 ${
                      passage.id === lecture.passageId ? "bg-amber-50 ring-2 ring-amber-300" : "bg-slate-50"
                    }`}
                    id={`passage-${passage.id}`}
                    key={passage.id}
                  >
                    <span className="mb-1 block text-xs font-semibold text-slate-400">
                      Passage {passage.ordre}
                    </span>
                    {passage.texte}
                    <button
                      className="mt-2 block text-xs font-semibold text-indigo-700 underline-offset-2 hover:underline"
                      onClick={() => {
                        setBrouillon({ recto: "", verso: passage.texte.slice(0, 2000), passage_id: passage.id });
                        changerOnglet("fiches");
                      }}
                      type="button"
                    >
                      Créer une fiche depuis ce passage
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>
        ) : (
          <p className="hidden rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 lg:block">
            Ouvrez une source ou un résultat de recherche pour le lire ici.
          </p>
        )}
      </div>
      </div>
    </div>
  );
}
