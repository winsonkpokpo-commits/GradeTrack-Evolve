import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CodeClassePanel } from "@/components/school/code-classe-panel";
import { RejoindreClasse } from "@/components/school/rejoindre-classe";
import * as api from "@/lib/api/code-classe";

vi.mock("@/lib/api/code-classe", async (importOriginal) => {
  const actuel = await importOriginal<typeof import("@/lib/api/code-classe")>();
  return Object.fromEntries(
    Object.entries(actuel).map(([nom, valeur]) => [nom, nom === "formaterCode" ? valeur : vi.fn()]),
  );
});

const DEMANDE = { id: "d1", nom: "Test", prenom: "Awa", email: "awa@example.test", created_at: "2026-12-22T10:00:00Z" };
const PROF = { professeur_id: "p1", nom: "Test", prenom: "Koffi", specialite: "SVT", est_principal: false };

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.fetchCodeClasse).mockResolvedValue({ code: "ABCD2345", peut_valider: true });
  vi.mocked(api.fetchDemandesClasse).mockResolvedValue([DEMANDE]);
  vi.mocked(api.fetchProfesseursClasse).mockResolvedValue([PROF]);
  vi.mocked(api.fetchMesDemandes).mockResolvedValue([]);
});

describe("CodeClassePanel", () => {
  it("affiche le code et accepte une demande", async () => {
    const onEleveAccepte = vi.fn();
    render(<CodeClassePanel classeId="c1" classeNom="2nde C" etablissementNom="CEG Test" isAdmin onEleveAccepte={onEleveAccepte} />);
    expect(await screen.findByText("ABCD-2345", { ignore: "dialog *" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Accepter Awa Test" }));
    await waitFor(() => expect(api.deciderDemande).toHaveBeenCalledWith("d1", true));
    expect(await screen.findByText(/fait maintenant partie de la classe/)).toBeInTheDocument();
    expect(onEleveAccepte).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: /Accepter/ })).toBeNull();
    expect(screen.getByRole("heading", { name: "Code de la classe" })).toHaveFocus();
  });

  it("crée un code et désigne le professeur principal", async () => {
    vi.mocked(api.fetchCodeClasse).mockResolvedValue({ code: null, peut_valider: true });
    vi.mocked(api.renouvelerCode).mockResolvedValue({ code: "WXYZ6789", peut_valider: true });
    render(<CodeClassePanel classeId="c1" classeNom="2nde C" etablissementNom="CEG Test" isAdmin onEleveAccepte={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Créer un code" }));
    expect(await screen.findByText("WXYZ-6789", { ignore: "dialog *" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Professeur principal"), { target: { value: "p1" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le professeur principal" }));
    await waitFor(() => expect(api.designerPrincipal).toHaveBeenCalledWith("c1", "p1"));
  });

  it("laisse un professeur non principal voir le code sans rien valider", async () => {
    vi.mocked(api.fetchCodeClasse).mockResolvedValue({ code: "ABCD2345", peut_valider: false });
    render(<CodeClassePanel classeId="c1" classeNom="2nde C" etablissementNom="CEG Test" isAdmin={false} onEleveAccepte={vi.fn()} />);
    expect(await screen.findByText("ABCD-2345", { ignore: "dialog *" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Changer le code" })).toBeNull();
    expect(api.fetchDemandesClasse).not.toHaveBeenCalled();
  });
});

describe("RejoindreClasse", () => {
  it("montre la classe avant d’envoyer la demande", async () => {
    vi.mocked(api.apercuCode).mockResolvedValue({
      etablissement_nom: "CEG Test", ville: "Cotonou", classe_nom: "2nde C", niveau: "2nde", annee_scolaire: null,
    });
    vi.mocked(api.demanderEntree).mockResolvedValue({ id: "d1" });
    render(<RejoindreClasse />);
    fireEvent.change(screen.getByLabelText(/Code de la classe/), { target: { value: "abcd-2345" } });
    fireEvent.click(screen.getByRole("button", { name: "Voir la classe" }));
    expect(await screen.findByRole("heading", { name: /2nde C — CEG Test/ })).toHaveFocus();
    expect(api.demanderEntree).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "J’accepte et je demande à entrer" }));
    await waitFor(() => expect(api.demanderEntree).toHaveBeenCalledWith("abcd-2345"));
    expect(await screen.findByText(/Demande envoyée/)).toBeInTheDocument();
  });

  it("explique un code inconnu et annule une demande", async () => {
    vi.mocked(api.apercuCode).mockRejectedValue(new Error("Ce code ne correspond à aucune classe."));
    vi.mocked(api.fetchMesDemandes).mockResolvedValue([
      { id: "d1", etablissement_nom: "CEG Test", classe_nom: "2nde C", statut: "en_attente", created_at: "2026-12-22T10:00:00Z" },
    ]);
    render(<RejoindreClasse />);
    fireEvent.click(await screen.findByRole("button", { name: "Annuler la demande pour 2nde C" }));
    expect(await screen.findByText("Demande annulée.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Code de la classe/), { target: { value: "zzzz" } });
    fireEvent.click(screen.getByRole("button", { name: "Voir la classe" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("aucune classe");
    expect(screen.getByLabelText(/Code de la classe/)).toHaveAttribute("aria-invalid", "true");
  });

  it("affiche la classe scannée sans envoyer de demande", async () => {
    window.history.replaceState(null, "", "/ecole?classe=ABCD2345");
    vi.mocked(api.apercuCode).mockResolvedValue({
      etablissement_nom: "CEG Test", ville: "Cotonou", classe_nom: "2nde C", niveau: "2nde", annee_scolaire: null,
    });
    render(<RejoindreClasse codeInitial="ABCD2345" />);
    expect(await screen.findByRole("heading", { name: /2nde C — CEG Test/ })).toBeInTheDocument();
    expect(api.apercuCode).toHaveBeenCalledWith("ABCD2345");
    expect(api.demanderEntree).not.toHaveBeenCalled();
    await waitFor(() => expect(window.location.search).toBe(""));
  });
});
