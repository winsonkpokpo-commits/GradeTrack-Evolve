/**
 * PDF des carnets, gardés dans le navigateur de l'appareil (IndexedDB) et jamais sur le
 * serveur, qui n'a que leur texte. Le navigateur peut les effacer (données du site vidées,
 * appareil plein, Safari après plusieurs jours sans visite) : l'élève rouvre alors le fichier.
 */
const BASE = "gradetrack-documents";
const TABLE = "pdf";

function ouvrirBase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const demande = indexedDB.open(BASE, 1);
    demande.onupgradeneeded = () => demande.result.createObjectStore(TABLE);
    demande.onsuccess = () => resolve(demande.result);
    demande.onerror = () => reject(demande.error);
  });
}

async function executer<T>(mode: IDBTransactionMode, action: (table: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const base = await ouvrirBase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = base.transaction(TABLE, mode);
      const demande = action(transaction.objectStore(TABLE));
      // À la fin de la transaction : un appareil plein échoue après la demande.
      transaction.oncomplete = () => resolve(demande.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    base.close();
  }
}

export const garderPdf = (sourceId: string, fichier: Blob) =>
  executer("readwrite", (table) => table.put(fichier, sourceId)).then(() => undefined);

/** Le PDF de cette source, ou `null` s'il n'est pas sur cet appareil. */
export async function lirePdf(sourceId: string): Promise<Blob | null> {
  try {
    return ((await executer("readonly", (table) => table.get(sourceId))) as Blob | undefined) ?? null;
  } catch {
    // Navigation privée ou stockage refusé : comme un fichier absent.
    return null;
  }
}

/** Sans effet si le fichier n'y est pas ou si le navigateur refuse. */
export async function oublierPdf(sourceIds: string[]): Promise<void> {
  for (const id of sourceIds) await executer("readwrite", (table) => table.delete(id)).catch(() => undefined);
}

export async function oublierTousLesPdf(): Promise<void> {
  await executer("readwrite", (table) => table.clear()).catch(() => undefined);
}
