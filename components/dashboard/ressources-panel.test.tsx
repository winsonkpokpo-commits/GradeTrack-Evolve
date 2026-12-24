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
import { ajouterLien, creerCarnet, fetchCarnet, fetchCarnets, type Carnet } from "@/lib/api/carnets";
import { RessourcesPanel } from "@/components/dashboard/ressources-panel";

vi.mock("@/lib/api/ressources", () => ({
  enregistrerFeedbackRessource: vi.fn(),
  fetchRessources: vi.fn(),
  fetchSuggestionsRessources: vi.fn(),
}));

vi.mock("@/lib/api/carnets", () => ({
  ajouterLien: vi.fn(),
  creerCarnet: vi.fn(),
  fetchCarnet: vi.fn(),
  fetchCarnets: vi.fn(),
}));
vi.mock("@/lib/api/notes", () => ({
  fetchMatieres: vi.fn(() => Promise.resolve([{ id: "m-mat", nom: "Mathématiques", code: "MAT" }])),
}));

const carnet = (id: string, titre: string, matiere_id: string | null): Carnet => ({
  id, titre, matiere_id, description: null, nb_sources: 0, created_at: null, updated_at: null,
});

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
    expect(screen.getByText("Mathématiques, 6e–3e")).toBeTruthy();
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

  it("propose des ressources par matière", async () => {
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

  describe("vers un carnet", () => {
    const { showModal, close } = HTMLDialogElement.prototype;
    beforeEach(() => {
      HTMLDialogElement.prototype.showModal = function () {
        this.open = true;
      };
      HTMLDialogElement.prototype.close = function () {
        this.open = false;
        this.dispatchEvent(new Event("close"));
      };
      vi.mocked(fetchCarnets).mockResolvedValue([carnet("c-svt", "Cellules", null), carnet("c-mat", "Algèbre", "m-mat")]);
    });
    afterEach(() => {
      cleanup();
      Object.assign(HTMLDialogElement.prototype, { showModal, close });
    });

    async function ouvrir() {
      render(<RessourcesPanel />);
      fireEvent.click(await screen.findByRole("button", { name: "Ajouter Mathématiques à un carnet" }));
      await screen.findByRole("button", { name: "Algèbre" });
      return screen.getByRole("dialog", { name: "Dans quel carnet ?" });
    }

    it("propose d'abord le carnet de la matière et y range la ressource", async () => {
      vi.mocked(fetchCarnet).mockResolvedValue({ ...carnet("c-mat", "Algèbre", "m-mat"), sources: [] });
      const dialogue = await ouvrir();
      const choix = within(dialogue).getAllByRole("listitem").map((li) => li.textContent);
      expect(choix).toEqual(["Algèbre", "Cellules", "Nouveau carnet « Mathématiques »"]);

      fireEvent.click(within(dialogue).getByRole("button", { name: "Algèbre" }));
      const lien = await within(dialogue).findByRole("link", { name: "Ouvrir le carnet" });
      expect(lien.getAttribute("href")).toBe("/dashboard/carnets/c-mat");
      expect(ajouterLien).toHaveBeenCalledWith("c-mat", {
        titre: "Mathématiques", url: "https://example.org/maths", note: "Exercices et révisions.",
      });
      fireEvent.click(within(dialogue).getByRole("button", { name: "Fermer" }));
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("n'ajoute pas deux fois la même ressource", async () => {
      vi.mocked(fetchCarnet).mockResolvedValue({
        ...carnet("c-mat", "Algèbre", "m-mat"),
        sources: [{ id: "s", carnet_id: "c-mat", type: "lien", titre: "x", url: "https://example.org/maths/", nb_caracteres: 0, created_at: null }],
      });
      fireEvent.click(within(await ouvrir()).getByRole("button", { name: "Algèbre" }));
      expect(await screen.findByText("Déjà dans « Algèbre »")).toBeTruthy();
      expect(ajouterLien).not.toHaveBeenCalled();
    });

    it("crée le carnet une seule fois, même si l'ajout échoue", async () => {
      vi.mocked(creerCarnet).mockResolvedValue(carnet("c-neuf", "Mathématiques", "m-mat"));
      vi.mocked(ajouterLien).mockRejectedValueOnce(new Error("Réseau coupé."));
      const dialogue = await ouvrir();
      fireEvent.click(within(dialogue).getByRole("button", { name: /Nouveau carnet/ }));
      expect((await within(dialogue).findByRole("alert")).textContent).toBe("Réseau coupé.");
      expect(creerCarnet).toHaveBeenCalledWith({ titre: "Mathématiques", matiere_id: "m-mat" });
      expect(within(dialogue).getByRole("button", { name: "Mathématiques" })).toBeTruthy();
    });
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
