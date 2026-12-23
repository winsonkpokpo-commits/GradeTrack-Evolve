/** Limites de la base (0053), en caractères. */
const MAXIMUM = { photo: 60_000, logo: 120_000 } as const;

export const TYPES_IMAGE = "image/jpeg,image/png,image/webp";

/**
 * Réduit une image choisie sur l'appareil : photo recadrée en 4 × 5, logo entier.
 * L'original ne quitte pas l'appareil.
 */
export async function reduireImage(fichier: Blob, forme: "photo" | "logo"): Promise<string> {
  let source: ImageBitmap;
  try {
    source = await createImageBitmap(fichier, { imageOrientation: "from-image" });
  } catch {
    throw new Error("Image illisible. Choisissez une photo JPEG, PNG ou WebP.");
  }
  try {
    for (const taille of [240, 180, 120]) {
      const toile = document.createElement("canvas");
      let [largeur, hauteur, x, y] = [source.width, source.height, 0, 0];
      if (forme === "photo") {
        // Le visage est plus souvent dans le haut de l'image.
        largeur = Math.min(source.width, source.height * 0.8);
        hauteur = largeur / 0.8;
        x = (source.width - largeur) / 2;
        y = (source.height - hauteur) / 4;
        toile.width = taille;
        toile.height = taille * 1.25;
      } else {
        const echelle = Math.min(1, taille / Math.max(largeur, hauteur));
        toile.width = Math.max(1, Math.round(largeur * echelle));
        toile.height = Math.max(1, Math.round(hauteur * echelle));
      }
      const dessin = toile.getContext("2d");
      if (!dessin) break;
      if (forme === "photo") {
        dessin.fillStyle = "#fff";
        dessin.fillRect(0, 0, toile.width, toile.height);
      }
      dessin.imageSmoothingQuality = "high";
      dessin.drawImage(source, x, y, largeur, hauteur, 0, 0, toile.width, toile.height);
      // Le logo garde sa transparence.
      const image = forme === "photo" ? toile.toDataURL("image/jpeg", 0.82) : toile.toDataURL("image/png");
      if (image.length <= MAXIMUM[forme]) return image;
    }
  } finally {
    source.close();
  }
  throw new Error("Image trop lourde. Choisissez-en une plus simple.");
}
