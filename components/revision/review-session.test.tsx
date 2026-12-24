import { cleanup, waitFor, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RevisionsDuJourCard, ReviewSession } from "@/components/revision/review-session";
import { fetchRevisions, reviserFiche, type FicheAReviser } from "@/lib/api/etude";

vi.mock("@/lib/api/etude", () => ({ fetchRevisions: vi.fn(), reviserFiche: vi.fn() }));

function fiche(id: string, recto: string, verso: string): FicheAReviser {
  return {
    id,
    carnet_id: "c1",
    carnet_titre: "PCT — électricité",
    recto,
    verso,
    passage_id: null,
    boite: 1,
    prochaine_revision: "2026-12-22",
  };
}

describe("ReviewSession", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(reviserFiche).mockResolvedValue({ boite: 2, prochaine_revision: "2026-12-24" });
  });

  it("montre la question, révèle la réponse et fait repasser une fiche ratée en fin de séance", async () => {
    vi.mocked(fetchRevisions).mockResolvedValue({
      nombre: 2,
      fiches: [fiche("f1", "Loi d’Ohm ?", "U = R × I"), fiche("f2", "Unité de la résistance ?", "L’ohm")],
    });
    render(<ReviewSession />);

    expect(await screen.findByText("Loi d’Ohm ?")).toBeTruthy();
    expect(screen.queryByText("U = R × I")).toBeNull();
    expect(screen.getByText("2 fiches restantes")).toBeTruthy();
    expect(screen.getByText("Niveau 1 sur 5")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Voir la réponse" }));
    expect(screen.getByText("U = R × I")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "À revoir" }));

    expect(await screen.findByText("Unité de la résistance ?")).toBeTruthy();
    expect(reviserFiche).toHaveBeenCalledWith("f1", "rate");
    fireEvent.click(screen.getByRole("button", { name: "Voir la réponse" }));
    fireEvent.click(screen.getByRole("button", { name: "Je savais" }));

    // La fiche ratée revient.
    expect(await screen.findByText("Loi d’Ohm ?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Voir la réponse" }));
    fireEvent.click(screen.getByRole("button", { name: "Je savais" }));

    expect(await screen.findByText("Séance terminée !")).toBeTruthy();
    expect(screen.getByText("2 réponses sues sur 3 révisions.")).toBeTruthy();
    expect(reviserFiche).toHaveBeenCalledTimes(3);
  });

  it("dit quand il n'y a rien à réviser", async () => {
    vi.mocked(fetchRevisions).mockResolvedValue({ nombre: 0, fiches: [] });
    render(<ReviewSession carnetId="c1" />);
    expect(await screen.findByText("Aucune fiche à réviser aujourd’hui.")).toBeTruthy();
    expect(fetchRevisions).toHaveBeenCalledWith("c1");
  });

  it("garde la fiche affichée si l'enregistrement échoue", async () => {
    vi.mocked(fetchRevisions).mockResolvedValue({ nombre: 1, fiches: [fiche("f1", "Loi d’Ohm ?", "U = R × I")] });
    vi.mocked(reviserFiche).mockRejectedValue(new Error("Connexion perdue."));
    render(<ReviewSession />);
    fireEvent.click(await screen.findByRole("button", { name: "Voir la réponse" }));
    fireEvent.click(screen.getByRole("button", { name: "Je savais" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Connexion perdue.");
    expect(screen.getByText("Loi d’Ohm ?")).toBeTruthy();
  });
});

describe("RevisionsDuJourCard", () => {
  afterEach(cleanup);

  it("annonce les fiches du jour avec un lien vers les révisions", async () => {
    vi.mocked(fetchRevisions).mockResolvedValue({ nombre: 3, fiches: [] });
    render(<RevisionsDuJourCard />);
    const lien = await screen.findByRole("link", { name: /3 fiches à réviser aujourd’hui/ });
    expect(lien.getAttribute("href")).toBe("/dashboard/revisions");
  });

  it("invite à ajouter un cours quand rien n'est dû", async () => {
    vi.mocked(fetchRevisions).mockResolvedValue({ nombre: 0, fiches: [] });
    render(<RevisionsDuJourCard />);
    const lien = await screen.findByRole("link", { name: /Rien à réviser aujourd’hui/ });
    expect(lien.getAttribute("href")).toBe("/dashboard/carnets");
  });

  it("réserve sa place pendant le chargement, sans l'exposer aux lecteurs d'écran", () => {
    vi.mocked(fetchRevisions).mockReturnValue(new Promise(() => {}));
    const { container } = render(<RevisionsDuJourCard />);
    const squelette = container.querySelector('[aria-busy="true"]');
    expect(squelette?.getAttribute("aria-hidden")).toBe("true");
    expect(squelette?.hasAttribute("inert")).toBe(true);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("s'efface en cas d'erreur", async () => {
    vi.mocked(fetchRevisions).mockRejectedValue(new Error("404"));
    const { container } = render(<RevisionsDuJourCard />);
    await waitFor(() => expect(container.textContent).toBe(""));
  });
});
