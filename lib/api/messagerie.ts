import { appelApi } from "@/lib/api/client";

export type Conversation = {
  /** null : aucun message échangé encore. */
  id: string | null;
  eleve_id: string;
  eleve_nom: string | null;
  eleve_prenom: string | null;
  classe: string | null;
  je_suis_professeur: boolean;
  interlocuteur_id: string;
  nom: string | null;
  prenom: string | null;
  lien: string | null;
  matieres: string[];
  /** false : lecture seule. */
  ouverte: boolean;
  non_lus: number;
  dernier: { texte: string; le: string; de_moi: boolean } | null;
};

export type Message = { id: string; texte: string; le: string; de_moi: boolean; signale: boolean };

export type Signalement = {
  id: string;
  etablissement: string;
  texte: string;
  le: string;
  du_professeur: boolean;
  signale_le: string;
  traite_le: string | null;
  eleve: string | null;
  parent: string | null;
  professeur: string | null;
  /** Les 3 messages précédents, au plus. */
  avant: { texte: string; du_professeur: boolean }[];
};

const e = encodeURIComponent;

export const fetchConversations = () => appelApi<Conversation[]>("/conversations");
export const fetchNonLus = async () => (await appelApi<{ non_lus: number }>("/conversations/non-lus")).non_lus;
/** Ouvrir une conversation la marque lue. */
export const fetchMessages = (conversationId: string) => appelApi<Message[]>(`/conversations/${e(conversationId)}`);
export const envoyerMessage = async (eleve_id: string, interlocuteur_id: string, texte: string) =>
  (
    await appelApi<{ conversation_id: string }>("/messages", {
      method: "POST",
      body: JSON.stringify({ eleve_id, interlocuteur_id, texte }),
    })
  ).conversation_id;
export const signalerMessage = (messageId: string) =>
  appelApi<void>(`/messages/${e(messageId)}/signalement`, { method: "POST" });

export const fetchSignalements = () => appelApi<Signalement[]>("/signalements");
export const traiterSignalement = (messageId: string) =>
  appelApi<void>(`/signalements/${e(messageId)}/traitement`, { method: "POST" });
