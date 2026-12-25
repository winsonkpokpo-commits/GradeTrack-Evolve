import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RechercheGlobale } from "@/components/dashboard/recherche-globale";
import { chercherAvecEureka, chercherPartout, fetchThemes } from "@/lib/api/recherche";

vi.mock("@/lib/api/recherche", () => ({
  chercherAvecEureka: vi.fn(), chercherPartout: vi.fn(), fetchThemes: vi.fn(), lireArticle: vi.fn(),
}));
vi.mock("@/components/carnet/ajouter-au-carnet", () => ({
  AjouterAuCarnet: ({ ressource }: { ressource: { titre: string } }) => <p>Ranger {ressource.titre}</p>,
}));

const RIEN = { correction: null, cours: [], ressources: [] };

describe("RechercheGlobale", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchThemes).mockResolvedValue([
      { theme: "Théorème de Thalès", matiere: "MAT", niveaux: ["4e"] },
      { theme: "La cellule", matiere: "SVT", niveaux: ["4e"] },
    ]);
    vi.mocked(chercherPartout).mockResolvedValue(RIEN);
  });

  it("montre les cours, le mot corrigé et les liens, et ouvre le bon passage", async () => {
    vi.mocked(chercherPartout).mockResolvedValue({
      correction: "thales",
      cours: [
        { origine: "carnet", carnet_id: "c1", carnet_titre: "Géométrie", source_id: "s1", passage_id: "p1", matiere: null, titre: "Triangles", extrait: "Le théorème de ⟦Thalès⟧" },
        { origine: "classe", carnet_id: null, carnet_titre: null, source_id: null, passage_id: null, matiere: "Mathématiques", titre: "Leçon 3", extrait: null },
      ],
      ressources: [{ titre: "Thalès sur Vikidia", url: "https://fr.vikidia.org/wiki/T", theme: "T", description: null, matieres: ["MAT"], niveaux: [] }],
    });
    render(<RechercheGlobale depart="talès 4e" />);
    expect(await screen.findByText("Nous avons aussi cherché « thales ».")).toBeTruthy();
    expect(chercherPartout).toHaveBeenCalledExactlyOnceWith("talès 4e");
    expect(screen.getByRole("link", { name: /Triangles/ }).getAttribute("href")).toBe("/dashboard/carnets/c1?source=s1&passage=p1");
    expect(screen.getByText("Thalès").tagName).toBe("MARK");
    expect(screen.getByRole("link", { name: /Leçon 3/ }).getAttribute("href")).toBe("/ecole");
    fireEvent.click(screen.getByRole("button", { name: "Ajouter Thalès sur Vikidia à un carnet" }));
    expect(screen.getByText("Ranger Thalès sur Vikidia")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Khan/ }).getAttribute("href")).toContain("page_search_query=thales");
  });

  it("propose les thèmes de la classe, par matière", async () => {
    render(<RechercheGlobale />);
    fireEvent.click(await screen.findByRole("button", { name: "SVT" }));
    expect(screen.queryByRole("button", { name: "Théorème de Thalès" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "La cellule" }));
    expect(await screen.findByText(/Eureka peut chercher plus loin/)).toBeTruthy();
    expect(chercherPartout).toHaveBeenCalledWith("La cellule");
    expect(window.location.search).toBe("?q=La+cellule");
  });

  it("demande à Eureka seulement quand l'élève appuie", async () => {
    vi.mocked(chercherAvecEureka).mockResolvedValue({
      pages: [{ titre: "Intégrale", url: "https://fr.wikipedia.org/wiki/I", site: "Wikipédia", raison: "Pour voir l'aire." }],
      restantes: 19,
    });
    render(<RechercheGlobale depart="les intégrales" />);
    const bouton = await screen.findByRole("button", { name: "Demander à Eureka" });
    expect(chercherAvecEureka).not.toHaveBeenCalled();
    fireEvent.click(bouton);
    expect(await screen.findByText("Pour voir l'aire.")).toBeTruthy();
    expect(screen.getByText("Demandes restantes aujourd’hui : 19")).toBeTruthy();
  });

  it("explique un refus d'Eureka et laisse réessayer", async () => {
    vi.mocked(chercherAvecEureka).mockRejectedValue(new Error("Quota épuisé."));
    render(<RechercheGlobale depart="xyz" />);
    fireEvent.click(await screen.findByRole("button", { name: "Demander à Eureka" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Quota épuisé.");
    expect(screen.getByRole("button", { name: "Demander à Eureka" })).toBeEnabled();
  });

  it("montre l'erreur de recherche et garde la barre utilisable", async () => {
    vi.mocked(fetchThemes).mockRejectedValue(new Error("x"));
    vi.mocked(chercherPartout).mockRejectedValue(new Error("Réseau coupé."));
    render(<RechercheGlobale depart="abc" />);
    expect((await screen.findByRole("alert")).textContent).toBe("Réseau coupé.");
    expect(within(screen.getByRole("search")).getByRole("searchbox")).toHaveValue("abc");
  });
});
