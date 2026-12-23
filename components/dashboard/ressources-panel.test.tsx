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
  fetchSuggestionsRessources,
  type Ressource,
} from "@/lib/api/ressources";
import { RessourcesPanel } from "@/components/dashboard/ressources-panel";

vi.mock("@/lib/api/ressources", () => ({
  enregistrerFeedbackRessource: vi.fn(),
  fetchRessources: vi.fn(),
  fetchSuggestionsRessources: vi.fn(),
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
    matieres: ["MAT"],
    niveaux: ["6e", "5e", "4e", "3e"],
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
    matieres: ["PHC"],
    niveaux: ["2nde", "1ere", "Tle"],
    feedback_utile: null,
  },
];

describe("RessourcesPanel", () => {
  afterEach(cleanup);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchRessources).mockResolvedValue(RESSOURCES);
    vi.mocked(fetchSuggestionsRessources).mockResolvedValue([]);
    vi.mocked(enregistrerFeedbackRessource).mockImplementation(
      async (ressourceId, utile) => ({
        id: "feedback-1",
        ressource_id: ressourceId,
        utile,
      }),
    );
  });

  it("filtre le catalogue par matière et par niveau", async () => {
    render(<RessourcesPanel />);

    await screen.findByRole("heading", { name: /^Mathématiques/ });
    expect(screen.getByText("Mathématiques — 6e–3e")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Matière"), {
      target: { value: "PHC" },
    });
    fireEvent.change(screen.getByLabelText("Niveau"), {
      target: { value: "Tle" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Rechercher" }));

    expect(await screen.findByRole("heading", { name: /^Sciences/ })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /^Mathématiques/ })).toBeNull();

    fireEvent.change(screen.getByLabelText("Matière"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByLabelText("Niveau"), {
      target: { value: "3e" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Rechercher" }));

    expect(await screen.findByRole("heading", { name: /^Mathématiques/ })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /^Sciences/ })).toBeNull();
  });

  it("propose des ressources pour les matières sous 10/20", async () => {
    vi.mocked(fetchSuggestionsRessources).mockResolvedValue([
      {
        matiere_id: "matiere-pct",
        matiere_nom: "PCT",
        code: "PHC",
        moyenne: 7.4,
        ressources: [RESSOURCES[1]],
      },
    ]);
    render(<RessourcesPanel />);

    const section = await screen.findByRole("region", { name: "Pour progresser" });
    expect(within(section).getByText(/moyenne 7,4\/20/)).toBeTruthy();
    expect(
      within(section).getByRole("link", { name: /^Sciences/ }).getAttribute("href"),
    ).toBe("https://example.org/sciences");
  });

  it("affiche le catalogue même si les suggestions échouent", async () => {
    vi.mocked(fetchSuggestionsRessources).mockRejectedValue(new Error("hors service"));
    render(<RessourcesPanel />);

    expect(await screen.findByRole("heading", { name: /^Mathématiques/ })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Pour progresser" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("filtre le catalogue par thème après validation du formulaire", async () => {
    render(<RessourcesPanel />);

    await screen.findByRole("heading", { name: /^Mathématiques/ });
    fireEvent.change(screen.getByLabelText("Thème"), {
      target: { value: "sciences" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Rechercher" }));

    expect(
      await screen.findByRole("heading", { name: /^Sciences/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: /^Mathématiques/ }),
    ).not.toBeInTheDocument();
  });

  it("enregistre et affiche le feedback de l'élève", async () => {
    render(<RessourcesPanel />);

    const heading = await screen.findByRole("heading", {
      name: /^Mathématiques/,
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
