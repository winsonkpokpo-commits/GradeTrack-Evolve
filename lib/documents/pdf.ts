import type { PDFDocumentLoadingTask } from "pdfjs-dist/legacy/build/pdf.mjs";

/**
 * Ouvre un PDF avec PDF.js, chargé seulement ici : les navigateurs de téléphone n'affichent
 * souvent pas un PDF dans une page. Version « legacy » pour les téléphones plus anciens.
 */
export async function chargerPdf(fichier: Blob): Promise<PDFDocumentLoadingTask> {
  const [pdfjs, data] = await Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), fichier.arrayBuffer()]);
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  return pdfjs.getDocument({ data });
}

const mots = (texte: string) =>
  texte.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr").match(/\p{L}{5,}/gu) ?? [];

/**
 * Ce fichier est-il bien celui du cours ? Compare les mots de ses premières pages au texte
 * gardé. `null` : impossible à dire (PDF scanné, cours sans texte). Échoue si le PDF ne s'ouvre pas.
 */
export async function ressembleAuCours(fichier: Blob, textes: string[]): Promise<boolean | null> {
  const tache = await chargerPdf(fichier);
  try {
    const pdf = await tache.promise;
    const connus = new Set(textes.flatMap(mots));
    const lus = new Set<string>();
    for (let numero = 1; numero <= Math.min(pdf.numPages, 5); numero++) {
      const { items } = await (await pdf.getPage(numero)).getTextContent();
      mots(items.map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : "") : "")).join("")).forEach((mot) => lus.add(mot));
    }
    if (connus.size < 15 || lus.size < 15) return null;
    const communs = [...lus].filter((mot) => connus.has(mot)).length;
    // L'un peut être plus long que l'autre : le texte gardé est limité, comme les pages lues ici.
    return communs / Math.min(lus.size, connus.size) >= 0.5;
  } finally {
    void tache.destroy();
  }
}
