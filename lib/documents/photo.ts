/** Assez pour lire une écriture serrée, assez léger pour une connexion lente. */
const COTE_MAX = 1600;

/**
 * Photo redressée, réduite et réécrite en JPEG sur l'appareil. La réécriture enlève aussi les
 * informations cachées de la photo, comme le lieu.
 */
export async function preparerPhoto(fichier: File): Promise<Blob> {
  const image = await createImageBitmap(fichier, { imageOrientation: "from-image" }).catch(() => {
    throw new Error("Cette image ne s’ouvre pas sur cet appareil. Essayez une photo JPEG ou PNG.");
  });
  try {
    const echelle = Math.min(1, COTE_MAX / Math.max(image.width, image.height));
    const toile = document.createElement("canvas");
    toile.width = Math.max(1, Math.round(image.width * echelle));
    toile.height = Math.max(1, Math.round(image.height * echelle));
    const dessin = toile.getContext("2d");
    if (!dessin) throw new Error("Cet appareil ne peut pas préparer la photo.");
    // Un PNG transparent deviendrait noir en JPEG.
    dessin.fillStyle = "#fff";
    dessin.fillRect(0, 0, toile.width, toile.height);
    dessin.imageSmoothingQuality = "high";
    dessin.drawImage(image, 0, 0, toile.width, toile.height);
    const jpeg = await new Promise<Blob | null>((fini) => toile.toBlob(fini, "image/jpeg", 0.85));
    // Rend la mémoire tout de suite : les téléphones modestes en ont peu.
    toile.width = toile.height = 0;
    if (!jpeg) throw new Error("Cet appareil ne peut pas préparer la photo.");
    return jpeg;
  } finally {
    image.close();
  }
}
