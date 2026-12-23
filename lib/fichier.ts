/** Enregistre un fichier reçu de l'API sous un nom lisible, sans caractère interdit par Windows. */
export function enregistrerFichier(contenu: Blob, nom: string) {
  const url = URL.createObjectURL(contenu);
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = nom.replace(/[\\/:*?"<>|]+/g, "-");
  document.body.append(lien);
  lien.click();
  lien.remove();
  // Le navigateur a besoin de l'adresse le temps de lancer le téléchargement.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
