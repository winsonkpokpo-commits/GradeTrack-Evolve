import { createClient } from "@/lib/supabase/client";

const API_BASE_URL =
  (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/+$/, "");

async function recupererJeton(): Promise<string> {
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session) {
    throw new Error("Session expirée ou absente : reconnectez-vous.");
  }
  return session.access_token;
}

/** Le serveur n'a pas répondu : l'action peut être retentée telle quelle. */
export class ErreurReseau extends Error {}

/** Identifiant du compte connecté, lu sur l'appareil. */
export async function compteConnecte(): Promise<string | null> {
  const { data } = await createClient().auth.getSession();
  return data.session?.user?.id ?? null;
}

async function requete(chemin: string, init?: RequestInit): Promise<Response> {
  const jeton = await recupererJeton();

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${chemin}`, {
      ...init,
      headers: {
        // Un FormData (fichier) fixe lui-même son Content-Type multipart.
        ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
        Authorization: `Bearer ${jeton}`,
        ...init?.headers,
      },
    });
  } catch (erreur) {
    if (erreur instanceof TypeError) {
      throw new ErreurReseau(
        `Impossible de joindre l’API à ${API_BASE_URL}. Vérifiez que FastAPI est démarré, que NEXT_PUBLIC_API_URL est correcte et que CORS autorise l’origine du site.`,
      );
    }
    throw erreur;
  }

  if (!response.ok) {
    let message = `Erreur ${response.status}`;
    try {
      const corps = (await response.json()) as {
        error?: { code?: string; message?: string };
        detail?: string;
      };
      if (corps.error?.message) {
        message = `${corps.error.message} (${corps.error.code ?? "erreur"})`;
      } else if (typeof corps.detail === "string") {
        message = corps.detail;
      }
    } catch {
      // Corps non JSON : garder le message générique.
    }
    throw new Error(message);
  }
  return response;
}

/** Appel authentifié d'un fichier de l'API, avec les mêmes erreurs qu'`appelApi`. */
export async function appelFichier(chemin: string, init?: RequestInit): Promise<Blob> {
  return (await requete(chemin, init)).blob();
}

/** Appel authentifié de l'API FastAPI avec gestion des erreurs normalisées. */
export async function appelApi<T>(
  chemin: string,
  init?: RequestInit,
): Promise<T> {
  const response = await requete(chemin, init);
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}
