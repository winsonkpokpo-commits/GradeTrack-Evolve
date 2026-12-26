"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, BookOpenText, Compass, Camera, ExternalLink, FileText, FileUp, Layers, Link2, ListChecks, MessageCircleQuestion, PencilLine, Search, Sparkles, Trash2, X } from "lucide-react";

import { Onglets, type Onglet as DefinitionOnglet } from "@/components/ui/onglets";
import { boutonErreur, boutonNuit, petitAction, petitDanger, petitNeutre } from "@/components/ui/boutons";
import { taireLecture } from "@/lib/audio/use-lecture";
import { DemanderPanel, type Echange } from "@/components/carnet/demander-panel";
import { ExercicesPanel } from "@/components/carnet/exercices-panel";
import { FichesPanel, type BrouillonFiche } from "@/components/carnet/fiches-panel";
import { GuidePanel } from "@/components/carnet/guide-panel";
import { NiveauCarnet } from "@/components/carnet/niveau-carnet";
import { PdfDeSource } from "@/components/carnet/lecteur-pdf";
import { RessourcesDuCarnet } from "@/components/carnet/ressources-du-carnet";
import { PhotosCours, photosPretes, texteDesPages, usePhotosCours } from "@/components/carnet/photos-cours";
import { LienLisible } from "@/components/ui/lecteur-lien";
import { modeLecture } from "@/lib/ressources/lecture";
import { QuizPanel } from "@/components/carnet/quiz-panel";
import { TexteEnLigne } from "@/components/ui/texte-riche";
import { fetchCartes, fetchGuides, fetchLecons, genererCarte, genererDepuisSource, genererGuide, genererLecon, noterLecon, type CarteMentale, type GuideCours, type LeconCours, type QuestionQuiz } from "@/lib/api/etude";
import {
  ajouterLien,
  lirePageDuLien,
  ajouterPdf,
  ajouterTexte,
  fetchCarnet,
  fetchSource,
  lirePhoto,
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
import { garderPdf, oublierPdf } from "@/lib/documents/appareil";
import { Eureka } from "@/components/ui/personnages";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const LIBELLES_TYPE: Record<TypeSource, string> = { texte: "Texte", lien: "Lien", pdf: "PDF" };
const ICONES_TYPE = { texte: FileText, lien: Link2, pdf: FileUp } as const;

/** Une photo entre dans le carnet comme un texte : l'image n'est jamais gardée. */
type ModeAjout = TypeSource | "photo" | "ressource";
const LIBELLES_MODE: Record<ModeAjout, string> = { photo: "Photo", ...LIBELLES_TYPE, ressource: "Ressources" };
const ICONES_MODE = { photo: Camera, ...ICONES_TYPE, ressource: Compass } as const;

const champ =
  "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-600 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20";

function messageErreur(t: Traducteur, erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : t("Une erreur inattendue est survenue.");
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
  matiereId,
  sources,
  onAjout,
}: {
  carnetId: string;
  matiereId: string | null;
  sources: SourceCarnet[];
  onAjout: (source: SourceCarnet, generer: boolean) => void;
}) {
  const t = useT();
  const [onglet, setOnglet] = useState<ModeAjout>("photo");
  const [titre, setTitre] = useState("");
  const [contenu, setContenu] = useState("");
  const [url, setUrl] = useState("");
  const [fichier, setFichier] = useState<File | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [generer, setGenerer] = useState(true);
  const champFichier = useRef<HTMLInputElement>(null);
  const photos = usePhotosCours((photo) => lirePhoto(carnetId, photo));
  const titrePhotos = photos.pages.find((p) => p.titre)?.titre;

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
      if (onglet === "photo") {
        source = await ajouterTexte(carnetId, {
          titre: titre.trim() || titrePhotos || t("Cours en photo"),
          contenu: texteDesPages(photos.pages),
        });
        photos.vider();
      } else if (onglet === "texte") {
        source = await ajouterTexte(carnetId, { titre: titre.trim(), contenu });
      } else if (onglet === "lien") {
        source = await ajouterLien(carnetId, {
          titre: titre.trim(),
          url: url.trim(),
          ...(contenu.trim() ? { note: contenu } : {}),
        });
      } else {
        if (!fichier) throw new Error(t("Choisissez un fichier PDF."));
        source = await ajouterPdf(carnetId, fichier, titre);
        // Refusé (appareil plein, navigation privée) : le texte suffit, le PDF se rechoisira.
        await garderPdf(source.id, fichier).catch(() => undefined);
      }
      // Un lien sans note ni article lu n'a pas de texte : rien à générer.
      onAjout(source, generer && source.nb_caracteres > 0);
      reinitialiser();
    } catch (cause) {
      setErreur(messageErreur(t, cause));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <section
      aria-labelledby="titre-ajout-source"
      className="rounded-3xl bg-indigo-50 p-5 sm:p-7"
    >
      <h2 className="text-2xl font-bold" id="titre-ajout-source">
        {t("Ajouter une source")}
      </h2>
      <div aria-label={t("Type de source")} className="mt-3 flex flex-wrap gap-1 sm:gap-1.5" role="tablist">
        {(Object.keys(LIBELLES_MODE) as ModeAjout[]).map((type) => {
          const Icone = ICONES_MODE[type];
          return (
          <button
            aria-selected={onglet === type}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2.5 text-sm sm:px-3.5 font-semibold transition-colors ${
              onglet === type ? "bg-indigo-900 text-white" : "bg-white text-indigo-900 hover:bg-indigo-100"
            }`}
            key={type}
            onClick={() => {
              setOnglet(type);
              setErreur(null);
            }}
            role="tab"
            type="button"
          >
            <Icone aria-hidden="true" className="h-4 w-4 shrink-0" />
            {t(LIBELLES_MODE[type])}</button>
          );
        })}
      </div>

      {onglet === "ressource" ? (
        <RessourcesDuCarnet
          carnetId={carnetId}
          matiereId={matiereId}
          onAjout={(source) => onAjout(source, false)}
          sources={sources}
        />
      ) : (
      <form className="mt-4 space-y-3" onSubmit={(event) => void envoyer(event)}>
        {onglet === "photo" ? <PhotosCours {...photos} quota={t("Chaque photo compte pour une de vos 20 demandes du jour à Eureka.")} /> : null}
        <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
          <span>{onglet === "pdf" || onglet === "photo" ? t("Titre (facultatif)") : t("Titre")}</span>
          <input
            className={champ}
            maxLength={200}
            onChange={(event) => setTitre(event.target.value)}
            placeholder={
              onglet === "photo" && titrePhotos
                ? titrePhotos
                : onglet === "lien"
                  ? t("Exemple : simulation PhET, circuits")
                  : t("Exemple : cours du 12 novembre")
            }
            required={onglet === "texte" || onglet === "lien"}
            value={titre}
          />
        </label>

        {onglet === "lien" ? (
          <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
            <span>{t("Adresse du lien")}</span>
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
          <div className="grid gap-1.5 text-sm">
            <label className="grid gap-1.5 font-semibold text-slate-700">
              <span>{t("Fichier PDF (10 Mo au plus)")}</span>
              <input
                accept="application/pdf,.pdf"
                aria-describedby="aide-pdf"
                className="text-sm font-normal text-slate-700"
                onChange={(event) => setFichier(event.target.files?.[0] ?? null)}
                ref={champFichier}
                type="file"
              />
            </label>
            <p className="text-slate-700" id="aide-pdf">
              {t("Le PDF reste sur cet appareil, pour le lire ici. GradeTrack ne garde que son texte. Un PDF scanné ne contient pas de texte : prenez plutôt ses pages en photo.")}
            </p>
          </div>
        ) : null}
        {onglet === "texte" || onglet === "lien" ? (
          <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
            <span>{onglet === "lien" ? t("Note (facultatif, utilisée par la recherche)") : t("Contenu")}</span>
            <textarea
              className={`${champ} min-h-32`}
              maxLength={onglet === "lien" ? 20000 : 300000}
              onChange={(event) => setContenu(event.target.value)}
              placeholder={onglet === "lien" ? t("Ce qu’il faut retenir de ce lien…") : t("Collez ou tapez votre cours ici.")}
              required={onglet === "texte"}
              value={contenu}
            />
          </label>
        ) : null}

        {erreur ? (
          <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
            {t(erreur)}</p>
        ) : null}
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input checked={generer} className="mt-0.5" onChange={(event) => setGenerer(event.target.checked)} type="checkbox" />
          <span>
            <span className="font-semibold">{t("Laisser Eureka préparer l’essentiel, les fiches et le quiz")}</span>
            <span className="block text-slate-700">{t("Eureka reçoit votre cours et votre niveau de travail, jamais votre compte ni vos notes.")}</span>
          </span>
        </label>
        <button
          className="min-h-11 rounded-xl bg-indigo-900 px-5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
          disabled={envoi || (onglet === "photo" && !photosPretes(photos.pages))}
          type="submit"
        >
          {envoi ? t("Ajout en cours…") : t("Ajouter au carnet")}
        </button>
      </form>
      )}
    </section>
  );
}

type Onglet = "essentiel" | "sources" | "demander" | "fiches" | "quiz" | "exercices";

const ONGLETS: DefinitionOnglet<Onglet>[] = [
  { id: "essentiel", label: "L’essentiel", icone: BookOpenText },
  { id: "sources", label: "Sources", icone: FileText },
  { id: "demander", label: "Demander", icone: MessageCircleQuestion },
  { id: "fiches", label: "Fiches", icone: Layers },
  { id: "quiz", label: "Quiz", icone: ListChecks },
  { id: "exercices", label: "Exercices", icone: PencilLine },
];

function compter(t: Traducteur, { nb_fiches, nb_questions }: { nb_fiches: number; nb_questions: number }): string {
  return t("{0} fiche{1} et {2} question{3}", nb_fiches, nb_fiches > 1 ? "s" : "", nb_questions, nb_questions > 1 ? "s" : "");
}

export function CarnetWorkspace({ carnetId, sourceDepart, passageDepart }: {
  carnetId: string;
  /** Ouverts à l'arrivée depuis un résultat de recherche. */
  sourceDepart?: string;
  passageDepart?: string;
}) {
  const t = useT();
  const router = useRouter();
  const [carnet, setCarnet] = useState<CarnetDetail | null>(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [requete, setRequete] = useState("");
  const [resultats, setResultats] = useState<ResultatRecherche[] | null>(null);
  const [recherche, setRecherche] = useState(false);
  // « envoi », ou l'erreur de la dernière page demandée.
  const [pageLue, setPageLue] = useState<string | null>(null);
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
  const [aPoser, setAPoser] = useState<{ cle: number; question: string } | null>(null);
  const [guides, setGuides] = useState<GuideCours[]>([]);
  const [cartes, setCartes] = useState<CarteMentale[]>([]);
  const [lecons, setLecons] = useState<LeconCours[]>([]);
  const [generation, setGeneration] = useState<{
    etat: "en_cours" | "ok" | "erreur";
    message: string;
    suite?: "essentiel" | "fiches";
  } | null>(null);

  function changerOnglet(suivant: Onglet) {
    // Les commandes de lecture restent dans l'onglet quitté : la voix ne continue pas sans elles.
    if (suivant !== onglet) taireLecture();
    setOnglet(suivant);
    setVisites((actuels) => (actuels.includes(suivant) ? actuels : [...actuels, suivant]));
  }

  async function preparerGuide(sourceId: string) {
    const guide = await genererGuide(carnetId, sourceId);
    setGuides((actuels) => [...actuels.filter((g) => g.source_id !== sourceId), guide]);
  }

  async function lancerGuide(source: { id: string; titre: string }) {
    setGeneration({ etat: "en_cours", message: t("Eureka lit « {0} » et prépare l’essentiel…", source.titre) });
    try {
      await preparerGuide(source.id);
      setGeneration(null);
    } catch (cause) {
      setGeneration({ etat: "erreur", message: messageErreur(t, cause) });
    }
  }

  async function lancerCarte(source: { id: string; titre: string }) {
    setGeneration({ etat: "en_cours", message: t("Eureka lit « {0} » et dessine la carte…", source.titre) });
    try {
      const carte = await genererCarte(carnetId, source.id);
      setCartes((actuelles) => [...actuelles.filter((c) => c.source_id !== source.id), carte]);
      setGeneration(null);
    } catch (cause) {
      setGeneration({ etat: "erreur", message: messageErreur(t, cause) });
    }
  }

  async function lancerLecon(source: { id: string; titre: string }) {
    setGeneration({ etat: "en_cours", message: t("Eureka lit « {0} », écrit la leçon, puis vérifie chaque question…", source.titre) });
    try {
      const lecon = await genererLecon(carnetId, source.id);
      setLecons((actuelles) => [...actuelles.filter((l) => l.source_id !== source.id), lecon]);
      setGeneration(null);
    } catch (cause) {
      setGeneration({ etat: "erreur", message: messageErreur(t, cause) });
    }
  }

  /** Après l'ajout d'un cours : tout est préparé en même temps, et ce qui réussit est gardé. */
  async function toutPreparer(source: { id: string; titre: string }) {
    setGeneration({
      etat: "en_cours",
      message: t("Eureka lit « {0} » et prépare l’essentiel, les fiches et le quiz…", source.titre),
    });
    const [guide, fiches] = await Promise.allSettled([
      preparerGuide(source.id),
      genererDepuisSource(carnetId, source.id),
    ]);
    if (fiches.status === "fulfilled") {
      setActualisationFiches((n) => n + 1);
      setActualisationQuiz((n) => n + 1);
    }
    if (guide.status === "rejected" && fiches.status === "rejected") {
      setGeneration({ etat: "erreur", message: messageErreur(t, guide.reason) });
      return;
    }
    const phrases = [
      guide.status === "fulfilled"
        ? t("L’essentiel de « {0} » est prêt.", source.titre)
        : t("L’essentiel de « {0} » n’a pas pu être préparé : relancez-le dans l’onglet L’essentiel.", source.titre),
      fiches.status === "fulfilled"
        ? t("{0} sont déjà dans vos révisions.", compter(t, fiches.value))
        : t("Les fiches et le quiz n’ont pas pu être créés : relancez-les en ouvrant la source."),
    ];
    setGeneration({
      etat: "ok",
      message: phrases.join(" "),
      suite: guide.status === "fulfilled" ? "essentiel" : "fiches",
    });
  }

  async function lancerGeneration(source: { id: string; titre: string }) {
    setGeneration({ etat: "en_cours", message: t("Eureka prépare vos fiches et votre quiz depuis « {0} »…", source.titre) });
    try {
      const resultat = await genererDepuisSource(carnetId, source.id);
      setGeneration({
        etat: "ok",
        message: t("{0} créées depuis « {1} ». Les fiches sont déjà dans vos révisions du jour.", compter(t, resultat), source.titre),
        suite: "fiches",
      });
      setActualisationFiches((n) => n + 1);
      setActualisationQuiz((n) => n + 1);
    } catch (cause) {
      setGeneration({ etat: "erreur", message: messageErreur(t, cause) });
    }
  }

  const charger = useCallback(async () => {
    setErreur(null);
    setChargement(true);
    try {
      const [detail, prets, dessinees, ecrites] = await Promise.all([
        fetchCarnet(carnetId),
        // Sans l'essentiel, le carnet reste utilisable.
        fetchGuides(carnetId).catch(() => []),
        fetchCartes(carnetId).catch(() => []),
        fetchLecons(carnetId).catch(() => []),
      ]);
      setCarnet(detail);
      setGuides(prets);
      setCartes(dessinees);
      setLecons(ecrites);
      if (sourceDepart && detail.sources.some((source) => source.id === sourceDepart)) {
        setLecture({ source: await fetchSource(carnetId, sourceDepart), passageId: passageDepart ?? null });
      } else if (prets.length > 0) setOnglet("essentiel");
    } catch (cause) {
      setErreur(messageErreur(t, cause));
    } finally {
      setChargement(false);
    }
  }, [carnetId, passageDepart, sourceDepart, t]);

  useEffect(() => {
    void charger();
  }, [charger]);

  useEffect(() => {
    if (lecture?.passageId) {
      document.getElementById(`passage-${lecture.passageId}`)?.scrollIntoView?.({ block: "center" });
    } else if (lecture) {
      // Sur téléphone, la lecture est sous la liste et le formulaire : on y descend.
      document.getElementById("lecture-source")?.scrollIntoView?.({ block: "nearest" });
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
      setErreur(messageErreur(t, cause));
    } finally {
      setRecherche(false);
    }
  }

  async function ouvrir(sourceId: string, passageId: string | null = null) {
    setErreur(null);
    setPageLue(null);
    try {
      setLecture({ source: await fetchSource(carnetId, sourceId), passageId });
    } catch (cause) {
      setErreur(messageErreur(t, cause));
    }
  }

  async function donnerLaPage(source: SourceDetail) {
    setErreur(null);
    setPageLue("envoi");
    try {
      const complete = await lirePageDuLien(carnetId, source.id);
      setCarnet((c) => c && { ...c, sources: c.sources.map((s) => (s.id === complete.id ? complete : s)) });
      setLecture({ source: await fetchSource(carnetId, source.id), passageId: null });
      setPageLue(null);
    } catch (cause) {
      setPageLue(messageErreur(t, cause));
    }
  }

  async function retirerSource(sourceId: string) {
    setErreur(null);
    try {
      await supprimerSource(carnetId, sourceId);
      void oublierPdf([sourceId]);
      setCarnet((actuel) =>
        actuel
          ? { ...actuel, sources: actuel.sources.filter((s) => s.id !== sourceId), nb_sources: actuel.nb_sources - 1 }
          : actuel,
      );
      setGuides((actuels) => actuels.filter((g) => g.source_id !== sourceId));
      setCartes((actuelles) => actuelles.filter((c) => c.source_id !== sourceId));
      setLecons((actuelles) => actuelles.filter((l) => l.source_id !== sourceId));
      setResultats((actuels) => actuels?.filter((r) => r.source_id !== sourceId) ?? null);
      if (lecture?.source.id === sourceId) setLecture(null);
    } catch (cause) {
      setErreur(messageErreur(t, cause));
    } finally {
      setASupprimer(null);
    }
  }

  async function retirerCarnet() {
    setErreur(null);
    try {
      await supprimerCarnet(carnetId);
      void oublierPdf(carnet?.sources.map((s) => s.id) ?? []);
      router.push("/dashboard/carnets");
    } catch (cause) {
      setErreur(messageErreur(t, cause));
      setASupprimer(null);
    }
  }

  if (chargement) {
    return (
      <p className="text-sm font-medium text-slate-700" role="status">
        {t("Chargement du carnet…")}
      </p>
    );
  }
  if (!carnet) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900" role="alert">
        <p>{erreur ?? t("Carnet introuvable.")}</p>
        <Link className={`mt-3 ${boutonErreur}`} href="/dashboard/carnets">
          {t("Retour à mes carnets")}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-3xl bg-indigo-900 p-5 text-white sm:p-7">
        <div className="min-w-0">
          <Link
            className={boutonNuit}
            href="/dashboard/carnets"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {t("Mes carnets")}
          </Link>
          <h1 className="mt-4 break-words text-3xl font-bold sm:text-5xl">{carnet.titre}</h1>
        </div>
        {aSupprimer === "carnet" ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base">{t("Supprimer ce carnet et toutes ses sources ?")}</span>
            <button
              className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-700"
              onClick={() => void retirerCarnet()}
              type="button"
            >
              {t("Confirmer la suppression")}
            </button>
            <button className={petitNeutre} onClick={() => setASupprimer(null)} type="button">
              {t("Annuler")}
            </button>
          </div>
        ) : (
          <button
            className={boutonNuit}
            onClick={() => setASupprimer("carnet")}
            type="button"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t("Supprimer le carnet")}
          </button>
        )}
      </div>

      {erreur ? (
        <p className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900" role="alert">
          {t(erreur)}</p>
      ) : null}

      {generation ? (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 text-sm ${
            generation.etat === "erreur"
              ? "border-red-200 bg-red-50 text-red-900"
              : generation.etat === "ok"
                ? "border-transparent bg-sauge text-indigo-900"
                : "border-transparent bg-indigo-50 text-indigo-900"
          }`}
          role={generation.etat === "erreur" ? "alert" : "status"}
        >
          <p className="flex items-center gap-2">
            <Eureka active={generation.etat === "en_cours"} className="w-10" petit />
            {t(generation.message)}</p>
          <span className="flex flex-wrap gap-2">
            {generation.etat === "ok" ? (
              <>
                <button
                  className={petitNeutre}
                  onClick={() => changerOnglet(generation.suite ?? "fiches")}
                  type="button"
                >
                  {generation.suite === "essentiel" ? t("Voir l’essentiel") : t("Voir les fiches")}
                </button>
                <Link className={petitAction} href="/dashboard/revisions">
                  {t("Réviser maintenant")}
                </Link>
              </>
            ) : null}
            {generation.etat !== "en_cours" ? (
              <button aria-label={t("Fermer le message")} className={petitNeutre} onClick={() => setGeneration(null)} type="button">
                {t("Fermer")}
              </button>
            ) : null}
          </span>
        </div>
      ) : null}

      {carnet.sources.length > 0 ? <NiveauCarnet actualisation={onglet} carnetId={carnetId} /> : null}

      <Onglets actif={onglet} label={t("Sections du carnet")} onChange={changerOnglet} onglets={ONGLETS.map((o) => ({ ...o, label: t(o.label) }))} prefixe="onglet" />

      <div aria-labelledby="onglet-essentiel" hidden={onglet !== "essentiel"} id="panneau-essentiel" role="tabpanel">
        <GuidePanel
          cartes={cartes}
          guides={guides}
          lecons={lecons}
          occupe={generation?.etat === "en_cours"}
          onAjouter={() => changerOnglet("sources")}
          onPassage={(sourceId, passageId) => {
            changerOnglet("sources");
            void ouvrir(sourceId, passageId);
          }}
          onDessiner={(source) => void lancerCarte(source)}
          onLecon={(source) => void lancerLecon(source)}
          onLeconFaite={async (sourceId, bonnes) => {
            await noterLecon(carnetId, sourceId, bonnes);
            setLecons((actuelles) => actuelles.map((l) => (l.source_id === sourceId ? { ...l, bonnes } : l)));
          }}
          onPreparer={(source) => void lancerGuide(source)}
          onQuestion={(question) => {
            setAPoser({ cle: Date.now(), question });
            changerOnglet("demander");
          }}
          sources={carnet.sources}
        />
      </div>
      {visites.includes("demander") ? (
        <div aria-labelledby="onglet-demander" hidden={onglet !== "demander"} id="panneau-demander" role="tabpanel">
          <DemanderPanel
            aPoser={aPoser}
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
            sujet={carnet.titre}
            onCitation={(citation) => {
              changerOnglet("sources");
              void ouvrir(citation.source_id, citation.passage_id);
            }}
            onFichesCreees={() => setActualisationFiches((n) => n + 1)}
          />
        </div>
      ) : null}
      {visites.includes("exercices") ? (
        <div aria-labelledby="onglet-exercices" hidden={onglet !== "exercices"} id="panneau-exercices" role="tabpanel">
          <ExercicesPanel
            carnetId={carnetId}
            onAjouter={() => changerOnglet("sources")}
            onPassage={(sourceId, passageId) => {
              changerOnglet("sources");
              void ouvrir(sourceId, passageId);
            }}
            sources={carnet.sources}
          />
        </div>
      ) : null}
      <div aria-labelledby="onglet-sources" className="space-y-6" hidden={onglet !== "sources"} id="panneau-sources" role="tabpanel">
      <form
        className="flex flex-col gap-2 rounded-3xl bg-indigo-50 p-4 sm:flex-row"
        onSubmit={(event) => void chercher(event)}
        role="search"
        aria-label={t("Rechercher dans le carnet")}
      >
        <label className="relative flex-1">
          <span className="sr-only">{t("Rechercher dans mes sources")}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" aria-hidden="true" />
          <input
            className={`${champ} pl-9`}
            maxLength={200}
            onChange={(event) => setRequete(event.target.value)}
            placeholder={t("Rechercher dans mes sources : loi d’Ohm, résistance…")}
            type="search"
            value={requete}
          />
        </label>
        <button
          className="min-h-11 rounded-xl bg-indigo-900 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          disabled={recherche || !requete.trim()}
          type="submit"
        >
          {t("Rechercher")}
        </button>
      </form>

      {resultats !== null ? (
        <section aria-label={t("Résultats de la recherche")} className="space-y-2">
          <p className="text-xs font-semibold text-slate-700" role="status">
            {resultats.length === 0
              ? t("Aucun passage ne correspond à cette recherche.")
              : t("{0} passage{1} trouvé{2}", resultats.length, resultats.length > 1 ? "s" : "", resultats.length > 1 ? "s" : "")}
          </p>
          <ul className="space-y-2">
            {resultats.map((resultat) => (
              <li className="rounded-2xl bg-indigo-50 p-4" key={resultat.passage_id}>
                <p className="text-xs font-semibold text-slate-700">
                  {t("{0}, passage {1}", resultat.source_titre, resultat.ordre)}
                </p>
                <p className="mt-1 text-sm leading-6 text-slate-700">
                  <Extrait texte={resultat.extrait} />
                </p>
                <button
                  className={`mt-2 ${petitAction}`}
                  onClick={() => void ouvrir(resultat.source_id, resultat.passage_id)}
                  type="button"
                >
                  {t("Voir le passage dans sa source")}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="space-y-6">
          <section aria-labelledby="titre-sources" className="rounded-3xl bg-indigo-50 p-5 sm:p-7">
            <h2 className="text-2xl font-bold" id="titre-sources">
              {t("Sources ({0})", carnet.sources.length)}
            </h2>
            {carnet.sources.length === 0 ? (
              <p className="mt-2 text-sm text-slate-700">
                {t("Prenez un cours en photo pour commencer, ou ajoutez un texte, un lien, un PDF.")}
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {carnet.sources.map((source) => {
                  const Icone = ICONES_TYPE[source.type];
                  return (
                    <li className="flex items-center justify-between gap-2 rounded-2xl bg-white p-2 pl-3" key={source.id}>
                      <button
                        aria-label={`${source.titre} (${LIBELLES_TYPE[source.type]})`}
                        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left font-semibold hover:text-indigo-700"
                        onClick={() => void ouvrir(source.id)}
                        type="button"
                      >
                        <Icone className="h-5 w-5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{source.titre}</span>
                      </button>
                      {aSupprimer === source.id ? (
                        <span className="flex shrink-0 items-center gap-2 text-sm">
                          <button
                            className={petitDanger}
                            onClick={() => void retirerSource(source.id)}
                            type="button"
                          >
                            {t("Confirmer")}
                          </button>
                          <button className={petitNeutre} onClick={() => setASupprimer(null)} type="button">
                            {t("Annuler")}
                          </button>
                        </span>
                      ) : (
                        <button
                          aria-label={t("Supprimer la source {0}", source.titre)}
                          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-700 hover:bg-indigo-50 hover:text-red-800"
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
            matiereId={carnet.matiere_id}
            sources={carnet.sources}
            onAjout={(source, generer) => {
              setCarnet((actuel) =>
                actuel
                  ? { ...actuel, sources: [...actuel.sources, source], nb_sources: actuel.nb_sources + 1 }
                  : actuel,
              );
              if (generer) void toutPreparer(source);
            }}
          />
        </div>

        {lecture ? (
          <section
            aria-label={t("Lecture : {0}", lecture.source.titre)}
            className="max-h-[75vh] scroll-my-24 overflow-y-auto rounded-3xl bg-indigo-50 p-5 sm:p-7"
            id="lecture-source"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-700">
                  {t(LIBELLES_TYPE[lecture.source.type])}</p>
                <h2 className="text-2xl font-bold">{lecture.source.titre}</h2>
                {lecture.source.url ? (
                  <LienLisible className={`mt-2 ${petitAction}`} titre={lecture.source.titre} url={lecture.source.url}>
                    {modeLecture(lecture.source.url) ? t("Lire la page ici") : t("Ouvrir le lien")}
                    {modeLecture(lecture.source.url) ? (
                      <BookOpenText className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </LienLisible>
                ) : null}
                {lecture.source.type === "pdf" ? (
                  <PdfDeSource
                    key={lecture.source.id}
                    sourceId={lecture.source.id}
                    textes={lecture.source.passages.map((passage) => passage.texte)}
                    titre={lecture.source.titre}
                  />
                ) : null}
                {lecture.source.type === "lien" && modeLecture(lecture.source.url ?? "") === "article" && lecture.source.nb_caracteres < 1000 ? (
                  <button
                    className={`ml-2 mt-2 ${petitAction}`}
                    disabled={pageLue === "envoi"}
                    onClick={() => void donnerLaPage(lecture.source)}
                    type="button"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    {pageLue === "envoi" ? t("Lecture de la page…") : t("Donner cette page à Eureka")}
                  </button>
                ) : null}
                {pageLue && pageLue !== "envoi" ? (
                  <p className="mt-2 text-sm font-medium text-rose-800" role="alert">{t(pageLue)}</p>
                ) : null}
                {lecture.source.passages.length > 0 ? (
                  <button
                    className="mt-2 inline-flex items-center gap-1 rounded-lg bg-indigo-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                    disabled={generation?.etat === "en_cours"}
                    onClick={() => void lancerGeneration(lecture.source)}
                    type="button"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    {t("Générer fiches et quiz avec Eureka")}
                  </button>
                ) : null}
              </div>
              <button
                aria-label={t("Fermer la lecture")}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-xl hover:bg-white"
                onClick={() => setLecture(null)}
                type="button"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {lecture.source.passages.length === 0 ? (
              <p className="mt-3 text-sm text-slate-700">
                {modeLecture(lecture.source.url ?? "") === "article"
                  ? t("Eureka n’a pas encore le texte de cette page.")
                  : t("Eureka ne lit pas ce site. Collez un passage dans « Texte » pour des fiches et un quiz.")}
              </p>
            ) : (
              <ol className="mt-3 space-y-3">
                {lecture.source.passages.map((passage) => (
                  <li
                    aria-current={passage.id === lecture.passageId ? "true" : undefined}
                    className={`whitespace-pre-line rounded-2xl p-4 text-base leading-7 text-slate-700 ${
                      passage.id === lecture.passageId ? "bg-sable ring-2 ring-indigo-900" : "bg-white"
                    }`}
                    id={`passage-${passage.id}`}
                    key={passage.id}
                  >
                    <span className="mb-1 block text-xs font-semibold text-slate-600">
                      {t("Passage {0}", passage.ordre)}
                    </span>
                    <TexteEnLigne texte={passage.texte} />
                    <button
                      className={`mt-2 !flex ${petitAction}`}
                      onClick={() => {
                        setBrouillon({ recto: "", verso: passage.texte.slice(0, 2000), passage_id: passage.id });
                        changerOnglet("fiches");
                      }}
                      type="button"
                    >
                      {t("Créer une fiche depuis ce passage")}
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>
        ) : (
          <p className="hidden place-content-center rounded-3xl bg-sauge p-8 text-center text-lg font-semibold text-indigo-900 lg:grid">
            {t("Ouvrez une source ou un résultat de recherche pour le lire ici.")}
          </p>
        )}
      </div>
      </div>
    </div>
  );
}
