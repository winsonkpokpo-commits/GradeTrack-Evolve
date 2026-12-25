import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { LienLisible } from "@/components/ui/lecteur-lien";
import { lireArticle } from "@/lib/api/recherche";

vi.mock("@/lib/api/recherche", () => ({ lireArticle: vi.fn() }));
const { showModal, close } = HTMLDialogElement.prototype;

describe("LienLisible", () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
      this.dispatchEvent(new Event("close"));
    };
  });
  afterAll(() => {
    Object.assign(HTMLDialogElement.prototype, { showModal, close });
  });
  afterEach(cleanup);

  it("affiche l'article dans GradeTrack, avec sa source, puis se ferme", async () => {
    vi.mocked(lireArticle).mockResolvedValue({
      titre: "Aire", site: "Vikidia", url: "https://fr.vikidia.org/wiki/Aire",
      blocs: [
        { type: "titre", texte: "Formule", url: null },
        { type: "paragraphe", texte: "<b>4 cm²</b>", url: null },
        { type: "image", texte: "Un carré", url: "https://upload.wikimedia.org/a.png" },
      ],
    });
    render(<LienLisible titre="Aire" url="https://fr.vikidia.org/wiki/Aire">Aire</LienLisible>);
    fireEvent.click(screen.getByRole("link", { name: "Aire" }));
    expect(await screen.findByRole("heading", { name: "Formule" })).toBeTruthy();
    // Texte montré tel quel, jamais interprété comme du HTML.
    expect(screen.getByText("<b>4 cm²</b>")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Un carré" })).toBeTruthy();
    expect(screen.getByText(/de Vikidia, écrit par ses contributeurs/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Fermer la page" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("dit pourquoi un article manque", async () => {
    vi.mocked(lireArticle).mockRejectedValue(new Error("Cette page ne répond pas."));
    render(<LienLisible titre="Aire" url="https://fr.vikidia.org/wiki/Aire">Aire</LienLisible>);
    fireEvent.click(screen.getByRole("link", { name: "Aire" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Cette page ne répond pas.");
  });

  it("met les autres sites dans un cadre qui ne peut pas remplacer GradeTrack", () => {
    render(<LienLisible titre="GeoGebra" url="https://www.geogebra.org/">GeoGebra</LienLisible>);
    fireEvent.click(screen.getByRole("link", { name: "GeoGebra" }));
    const cadre = screen.getByTitle("GeoGebra");
    expect(cadre.getAttribute("sandbox")).not.toContain("top-navigation");
    expect(cadre.getAttribute("referrerpolicy")).toBe("no-referrer");
  });

  it("laisse un vrai lien aux sites qui refusent et à Ctrl + clic", () => {
    render(<><LienLisible titre="Lumni" url="https://www.lumni.fr/">Lumni</LienLisible>
      <LienLisible titre="G" url="https://www.geogebra.org/">G</LienLisible></>);
    const lumni = screen.getByRole("link", { name: /^Lumni.*nouvel onglet/ });
    expect(lumni.getAttribute("target")).toBe("_blank");
    expect(fireEvent.click(lumni)).toBe(true);
    expect(fireEvent.click(screen.getByRole("link", { name: "G" }), { ctrlKey: true })).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
