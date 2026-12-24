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
