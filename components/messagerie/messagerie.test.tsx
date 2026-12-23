import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LienMessages } from "@/components/messagerie/lien-messages";
import { Messagerie } from "@/components/messagerie/messagerie";
import { Signalements } from "@/components/school/signalements";
import * as api from "@/lib/api/messagerie";

vi.mock("@/lib/api/messagerie");
vi.mock("next/navigation", () => ({ usePathname: () => "/suivi" }));

const LE = "2027-01-11T10:00:00Z";
const conv = (plus: Partial<api.Conversation> = {}): api.Conversation => ({
  id: "c1", eleve_id: "e1", eleve_nom: "AGBO", eleve_prenom: "Ama", classe: "6e A", je_suis_professeur: false,
  interlocuteur_id: "p1", nom: "Zinsou", prenom: "Koffi", lien: "mere", matieres: ["Maths"], ouverte: true, non_lus: 0, dernier: null, ...plus,
});
const msg = (id: string, texte: string, de_moi = false): api.Message => ({ id, texte, le: LE, de_moi, signale: false });
const saisie = () => screen.getByLabelText("Votre message");

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Messagerie", () => {
  it("écrit à un nouveau contact avec un message prêt, et garde le texte après une coupure", async () => {
    vi.mocked(api.fetchConversations).mockResolvedValue([conv({ id: null })]);
    vi.mocked(api.envoyerMessage).mockRejectedValueOnce(new Error("Coupure")).mockResolvedValue("c1");
    vi.mocked(api.fetchMessages).mockResolvedValue([msg("m1", "Bonjour, comment aider Ama à la maison ?", true)]);
    render(<Messagerie />);
    fireEvent.click(await screen.findByRole("button", { name: /Koffi ZINSOU/ }));
    expect(screen.getByRole("heading", { name: "Koffi ZINSOU" })).toHaveFocus();
    expect(api.fetchMessages).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /comment aider Ama/ }));
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Coupure");
    expect(saisie()).toHaveValue("Bonjour, comment aider Ama à la maison ?");
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    await waitFor(() => expect(saisie()).toHaveValue(""));
    expect(api.envoyerMessage).toHaveBeenLastCalledWith("e1", "p1", "Bonjour, comment aider Ama à la maison ?");
    expect(await within(screen.getByRole("log")).findByText(/comment aider Ama/)).toBeInTheDocument();
  });

  it("ouvrir marque lu, et on signale seulement le message reçu", async () => {
    vi.mocked(api.fetchConversations).mockResolvedValueOnce([conv({ non_lus: 1 })]).mockResolvedValue([conv()]);
    vi.mocked(api.fetchMessages).mockResolvedValue([msg("m1", "Reçu"), msg("m2", "Envoyé", true)]);
    render(<Messagerie />);
    fireEvent.click(await screen.findByRole("button", { name: /1 non lu/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Signaler le message : Reçu" }));
    expect(await screen.findByText("Signalé")).toBeInTheDocument();
    expect(vi.mocked(window.confirm).mock.calls[0][0]).toContain("3 qui le précèdent");
    expect(api.signalerMessage).toHaveBeenCalledWith("m1");
    expect(screen.queryByRole("button", { name: /Signaler/ })).toBeNull();
    expect(screen.queryByText(/non lu/)).toBeNull();
  });

  it("garde le brouillon de chaque personne et bloque l'écriture quand l'échange est fermé", async () => {
    vi.mocked(api.fetchConversations).mockResolvedValue([
      conv(),
      conv({ id: "c2", interlocuteur_id: "p2", prenom: "Afi", nom: "Dossou", ouverte: false }),
    ]);
    vi.mocked(api.fetchMessages).mockResolvedValue([]);
    render(<Messagerie />);
    fireEvent.click(await screen.findByRole("button", { name: /Koffi/ }));
    fireEvent.change(saisie(), { target: { value: "À finir" } });
    fireEvent.click(screen.getByRole("button", { name: /Afi/ }));
    expect(screen.getByText(/Lecture seule/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Votre message")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Koffi/ }));
    expect(saisie()).toHaveValue("À finir");
  });

  it("montre un nouveau message sans recharger la page", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(api.fetchConversations).mockResolvedValue([conv()]);
    vi.mocked(api.fetchMessages).mockResolvedValueOnce([msg("m1", "Un")]).mockResolvedValue([msg("m1", "Un"), msg("m2", "Deux")]);
    render(<Messagerie />);
    fireEvent.click(await screen.findByRole("button", { name: /Koffi/ }));
    await screen.findByText("Un");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await screen.findByText("Deux")).toBeInTheDocument();
  });
});

describe("Accès et signalements", () => {
  it("met en avant les nouveaux messages", async () => {
    vi.mocked(api.fetchNonLus).mockResolvedValue(2);
    render(<LienMessages href="/suivi/messages" texte="Écrire à un professeur" />);
    expect(await screen.findByRole("link", { name: "2 nouveaux messages" })).toHaveAttribute("href", "/suivi/messages");
  });

  it("la direction lit le message signalé et le marque traité", async () => {
    vi.mocked(api.fetchSignalements).mockResolvedValue([
      { id: "m1", etablissement: "École Test", texte: "Message", le: LE, du_professeur: false, signale_le: LE, traite_le: null, eleve: "Ama", parent: "Mme A", professeur: "M. B", avant: [{ texte: "Avant", du_professeur: true }] },
    ]);
    render(<Signalements />);
    expect(await screen.findByText("Mme A a écrit :")).toBeInTheDocument();
    expect(screen.getByText("Avant")).toHaveTextContent("M. B : Avant");
    fireEvent.click(screen.getByRole("button", { name: "Marquer comme traité" }));
    expect(await screen.findByText("Tout est traité.")).toBeInTheDocument();
    expect(api.traiterSignalement).toHaveBeenCalledWith("m1");
  });
});
