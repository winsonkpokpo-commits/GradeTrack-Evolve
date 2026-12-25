"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist/legacy/build/pdf.mjs";
import { BookOpenText, FolderOpen, X, ZoomIn, ZoomOut } from "lucide-react";

import { boutonNeutre, boutonNuit, boutonPrincipal } from "@/components/ui/boutons";
import { garderPdf, lirePdf } from "@/lib/documents/appareil";
import { chargerPdf, ressembleAuCours } from "@/lib/documents/pdf";
import { useT } from "@/lib/langue/contexte";

const ZOOMS = [1, 1.5, 2, 3];
// Au-delà, certains téléphones rendent une page blanche.
const PIXELS_MAX = 8_000_000;

/** Une page, dessinée quand elle approche de l'écran et libérée quand elle s'en éloigne. */
function PagePdf({ pdf, numero, largeur, defileur }: {
  pdf: PDFDocumentProxy;
  numero: number;
  largeur: number;
  defileur: React.RefObject<HTMLDivElement | null>;
}) {
  const t = useT();
  const boite = useRef<HTMLDivElement>(null);
  const toile = useRef<HTMLCanvasElement>(null);
  const [proche, setProche] = useState(false);
  // A4 debout en attendant la vraie page.
  const [ratio, setRatio] = useState(1 / Math.SQRT2);

  useEffect(() => {
    if (!boite.current) return;
    const observateur = new IntersectionObserver(([entree]) => setProche(entree.isIntersecting), {
      root: defileur.current,
      rootMargin: "800px",
    });
    observateur.observe(boite.current);
    return () => observateur.disconnect();
  }, [defileur]);

  useEffect(() => {
    const canevas = toile.current;
    if (!proche || !canevas || !largeur) return;
    let actif = true;
    let rendu: RenderTask | null = null;
    void (async () => {
      try {
        const page = await pdf.getPage(numero);
        if (!actif) return;
        const base = page.getViewport({ scale: 1 });
        setRatio(base.width / base.height);
        const voulue = (largeur * Math.min(window.devicePixelRatio || 1, 2)) / base.width;
        const viewport = page.getViewport({
          scale: Math.min(voulue, Math.sqrt(PIXELS_MAX / (base.width * base.height))),
        });
        canevas.width = Math.floor(viewport.width);
        canevas.height = Math.floor(viewport.height);
        rendu = page.render({ canvas: canevas, viewport });
        await rendu.promise;
      } catch {
        // Rendu annulé (page éloignée, zoom changé) ou page abîmée : les autres restent lisibles.
      }
    })();
    return () => {
      actif = false;
      rendu?.cancel();
      canevas.width = canevas.height = 0;
    };
  }, [pdf, numero, largeur, proche]);

  return (
    <li className="mx-auto" style={{ width: largeur || "100%" }}>
      <div className="overflow-hidden rounded-lg bg-white" ref={boite} style={{ aspectRatio: ratio }}>
        <canvas aria-label={t("Page {0}", numero)} className="h-full w-full" ref={toile} role="img" />
      </div>
      <p className="py-2 text-center text-sm text-white">
        {t("Page {0} sur {1}", numero, pdf.numPages)}
      </p>
    </li>
  );
}

function LecteurPdf({ fichier, titre, onFermer }: { fichier: Blob; titre: string; onFermer: () => void }) {
  const t = useT();
  const id = useId();
  const dialogue = useRef<HTMLDialogElement>(null);
  const defileur = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [erreur, setErreur] = useState(false);
  const [place, setPlace] = useState(0);
  const [zoom, setZoom] = useState(0);

  useEffect(() => {
    if (!dialogue.current?.open) dialogue.current?.showModal();
  }, []);

  useEffect(() => {
    let actif = true;
    let fermer: (() => unknown) | null = null;
    chargerPdf(fichier)
      .then(async (tache) => {
        fermer = () => tache.destroy();
        if (!actif) return void fermer();
        const ouvert = await tache.promise;
        if (actif) setPdf(ouvert);
      })
      .catch(() => actif && setErreur(true));
    return () => {
      actif = false;
      fermer?.();
    };
  }, [fichier]);

  useEffect(() => {
    if (!defileur.current) return;
    const observateur = new ResizeObserver(([entree]) => setPlace(Math.floor(entree.contentRect.width)));
    observateur.observe(defileur.current);
    return () => observateur.disconnect();
  }, []);

  return (
    <dialog
      aria-labelledby={id}
      className="m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-indigo-900 p-0 text-white"
      onClose={onFermer}
      ref={dialogue}
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-2 p-3">
          <h2 className="min-w-0 flex-1 truncate text-lg font-bold" id={id}>
            {titre}
          </h2>
          <button
            aria-label={t("Réduire")}
            className={`${boutonNuit} !px-3`}
            disabled={zoom === 0}
            onClick={() => setZoom((z) => z - 1)}
            type="button"
          >
            <ZoomOut aria-hidden="true" className="h-5 w-5" />
          </button>
          <button
            aria-label={t("Agrandir")}
            className={`${boutonNuit} !px-3`}
            disabled={zoom === ZOOMS.length - 1}
            onClick={() => setZoom((z) => z + 1)}
            type="button"
          >
            <ZoomIn aria-hidden="true" className="h-5 w-5" />
          </button>
          <button
            aria-label={t("Fermer le document")}
            autoFocus
            className={`${boutonNuit} !px-3`}
            onClick={() => dialogue.current?.close()}
            type="button"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
        {/* Zone focalisable : les flèches du clavier font défiler les pages. */}
        <div
          aria-label={t("Pages du document")}
          className="min-h-0 flex-1 overflow-auto overscroll-contain px-3 [scrollbar-gutter:stable] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
          ref={defileur}
          role="region"
          tabIndex={0}
        >
          {erreur ? (
            <p className="mx-auto max-w-prose rounded-2xl bg-white p-4 text-red-900" role="alert">
              {t("Ce PDF ne s’ouvre pas : il est peut-être abîmé ou protégé par un mot de passe.")}
            </p>
          ) : pdf ? (
            <ol className="w-fit min-w-full">
              {Array.from({ length: pdf.numPages }, (_, i) => (
                <PagePdf
                  defileur={defileur}
                  key={i}
                  largeur={Math.floor(Math.min(place, 900) * ZOOMS[zoom])}
                  numero={i + 1}
                  pdf={pdf}
                />
              ))}
            </ol>
          ) : (
            <p className="p-6 text-center" role="status">
              {t("Ouverture du document…")}
            </p>
          )}
        </div>
      </div>
    </dialog>
  );
}

/** Lire le PDF d'une source, ou le rouvrir depuis le téléphone s'il n'est pas sur cet appareil. */
export function PdfDeSource({ sourceId, titre, textes }: { sourceId: string; titre: string; textes: string[] }) {
  const t = useT();
  // undefined : pas encore cherché.
  const [fichier, setFichier] = useState<Blob | null | undefined>(undefined);
  const [ouvert, setOuvert] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [verification, setVerification] = useState(false);
  // Choisi, mais son texte n'est pas celui du cours : l'élève décide.
  const [douteux, setDouteux] = useState<File | null>(null);
  const choix = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let actif = true;
    void lirePdf(sourceId).then((lu) => actif && setFichier(lu));
    return () => {
      actif = false;
    };
  }, [sourceId]);

  async function garder(choisi: File) {
    setDouteux(null);
    setFichier(choisi);
    setOuvert(true);
    await garderPdf(sourceId, choisi).catch(() =>
      setMessage(t("Cet appareil n’a pas pu garder le PDF : il faudra le choisir de nouveau la prochaine fois.")),
    );
  }

  async function choisir(event: React.ChangeEvent<HTMLInputElement>) {
    const choisi = event.target.files?.[0];
    event.target.value = "";
    if (!choisi) return;
    setMessage(null);
    setErreur(null);
    setDouteux(null);
    setVerification(true);
    try {
      // Vérifié avant d'être gardé : un mauvais fichier ne remplace jamais le bon.
      if ((await ressembleAuCours(choisi, textes)) === false) setDouteux(choisi);
      else await garder(choisi);
    } catch {
      setErreur(t("Ce PDF ne s’ouvre pas : il est peut-être abîmé ou protégé par un mot de passe."));
    } finally {
      setVerification(false);
    }
  }

  if (fichier === undefined) return null;
  const ouvrirChoix = () => choix.current?.click();
  return (
    <div className="mt-3 text-base">
      {fichier ? null : <p>{t("Le PDF n’est pas sur cet appareil. Choisissez le fichier pour le lire ici.")}</p>}
      {douteux ? (
        <div className="mt-2 rounded-2xl bg-sable p-4" role="alert">
          <p className="break-words font-semibold">{t("« {0} » ne ressemble pas à ce cours.", douteux.name)}</p>
          <p className="mt-1 text-sm">{t("Vous avez peut-être pris un autre fichier.")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className={boutonPrincipal} onClick={ouvrirChoix} type="button">
              <FolderOpen aria-hidden="true" className="h-4 w-4" />
              {t("Choisir un autre fichier")}
            </button>
            <button className={boutonNeutre} onClick={() => void garder(douteux)} type="button">
              {t("Garder celui-ci")}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          {fichier ? (
            <button className={boutonPrincipal} onClick={() => setOuvert(true)} type="button">
              <BookOpenText aria-hidden="true" className="h-4 w-4" />
              {t("Lire le PDF")}
            </button>
          ) : null}
          <button className={fichier ? boutonNeutre : boutonPrincipal} disabled={verification} onClick={ouvrirChoix} type="button">
            <FolderOpen aria-hidden="true" className="h-4 w-4" />
            {verification ? t("Vérification du fichier…") : fichier ? t("Changer de fichier") : t("Choisir le PDF")}
          </button>
        </div>
      )}
      <input
        accept="application/pdf,.pdf"
        aria-label={t("PDF de {0}", titre)}
        className="hidden"
        onChange={(event) => void choisir(event)}
        ref={choix}
        type="file"
      />
      {erreur ? (
        <p className="mt-2 rounded-xl bg-red-50 p-3 text-sm text-red-900" role="alert">
          {t(erreur)}</p>
      ) : null}
      {message ? (
        <p className="mt-2 text-sm" role="status">
          {t(message)}</p>
      ) : null}
      {ouvert && fichier ? <LecteurPdf fichier={fichier} onFermer={() => setOuvert(false)} titre={titre} /> : null}
    </div>
  );
}
