import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  enregistrerFeedbackRessource,
  fetchRessources,
  type Ressource,
} from "@/lib/api/ressources";
import { RessourcesPanel } from "@/components/dashboard/ressources-panel";

vi.mock("@/lib/api/ressources", () => ({
  enregistrerFeedbackRessource: vi.fn(),
  fetchRessources: vi.fn(),
}));

const RESSOURCES: Ressource[] = [
  {
    id: "ressource-maths",
    titre: "Mathématiques",
    url: "https://example.org/maths",
    categorie: "Révisions",
    description: "Exercices et révisions.",
    matiere_id: null,
    tags: ["mathématiques", "exercices"],
    feedback_utile: null,
  },
  {
    id: "ressource-sciences",
    titre: "Sciences",
    url: "https://example.org/sciences",
    categorie: "Découverte",
    description: "Découvrir les sciences.",
    matiere_id: null,
    tags: ["sciences", "numérique"],
    feedback_utile: null,
  },
];

describe("RessourcesPanel", () => {
  afterEach(cleanup);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchRessources).mockResolvedValue(RESSOURCES);
    vi.mocked(enregistrerFeedbackRessource).mockImplementation(
      async (ressourceId, utile) => ({
        id: "feedback-1",
        ressource_id: ressourceId,
        utile,
      }),
    );
  });

  it("filtre le catalogue par thème après validation du formulaire", async () => {
    render(<RessourcesPanel />);

    await screen.findByRole("heading", { name: "Mathématiques" });
    fireEvent.change(screen.getByLabelText("Thème"), {
      target: { value: "sciences" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Rechercher" }));

    expect(
      await screen.findByRole("heading", { name: "Sciences" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Mathématiques" }),
    ).not.toBeInTheDocument();
  });

  it("enregistre et affiche le feedback de l'élève", async () => {
    render(<RessourcesPanel />);

    const heading = await screen.findByRole("heading", {
      name: "Mathématiques",
    });
    const carte = heading.closest("li");
    expect(carte).not.toBeNull();
    fireEvent.click(within(carte!).getByRole("button", { name: "Utile" }));

    expect(enregistrerFeedbackRessource).toHaveBeenCalledWith(
      "ressource-maths",
      true,
    );
    expect(
      await within(carte!).findByRole("button", { name: "Utile" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(await screen.findByText("Merci pour votre avis.")).toHaveAttribute(
      "role",
      "status",
    );
  });
});
