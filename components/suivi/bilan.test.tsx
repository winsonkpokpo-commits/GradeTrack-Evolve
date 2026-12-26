import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { BoutonBilan } from "@/components/school/bouton-bilan";
import { BilanEnfant } from "@/components/suivi/bilan-enfant";
import { fetchBilanClasse, fetchBilanEnfant, type ActionBilan, type Bilan, type PointBilan } from "@/lib/api/bilan";

vi.mock("@/lib/api/bilan", () => ({ fetchBilanEnfant: vi.fn(), fetchBilanClasse: vi.fn() }));

const point = (p: Partial<PointBilan> & Pick<PointBilan, "genre">): PointBilan => ({
  matiere: null, avant: null, apres: null, moyenne: null, nombre: null, non_justifiees: null, ...p,
});
const action = (a: Partial<ActionBilan> & Pick<ActionBilan, "genre">): ActionBilan => ({
  matiere: null, nombre: null, cible: null, ...a,
});
const BILAN: Bilan = {
  nom: "TEST", prenom: "Awa", classe: "6e A", etablissement: "École", jour: "2026-12-26", verdict: "partage",
  va_bien: [point({ genre: "progres", matiere: "Anglais", avant: 8, apres: 12.5 })],
  attention: [
    point({ genre: "baisse", matiere: "Mathématiques", avant: 14.5, apres: 8.5 }),
    point({ genre: "absences", nombre: 3, non_justifiees: 1 }),
  ],
  maison: [action({ genre: "reprendre", matiere: "Mathématiques" }), action({ genre: "feliciter", matiere: "Anglais" })],
  ecole: [],
};
const bloc = (nom: string) => within(screen.getByRole("heading", { name: nom }).closest("section") as HTMLElement);

describe("bilan d'un élève", () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal = function () {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = function () {
      this.removeAttribute("open");
      this.dispatchEvent(new Event("close"));
    };
  });
  afterEach(cleanup);

  it("dit au parent ce qui va, ce qui baisse et quoi faire", async () => {
    vi.mocked(fetchBilanEnfant).mockResolvedValueOnce(BILAN);
    render(<BilanEnfant eleveId="e1" />);
    expect(await screen.findByRole("heading", { level: 2, name: "Des progrès, et des points à surveiller" })).toBeInTheDocument();
    expect(bloc("Ce qui va bien").getByRole("listitem")).toHaveTextContent(/Anglais.*En hausse 12,5\/20.*contre 8 avant/);
    expect(bloc("À surveiller").getByText("3 cours manqués")).toBeInTheDocument();
    expect(bloc("À surveiller").getByText("En 30 jours, dont 1 non justifié.")).toBeInTheDocument();
    expect(bloc("À faire à la maison").getByText("Félicitez Awa")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "À faire à l’école" })).toBeNull();
  });

  it("ne parle ni de leçon ni de quiz en sport et en conduite", async () => {
    vi.mocked(fetchBilanEnfant).mockResolvedValueOnce({
      ...BILAN,
      maison: [action({ genre: "bouger", matiere: "EPS" }), action({ genre: "dialoguer", matiere: "Conduite" }), action({ genre: "feliciter" })],
      ecole: [action({ genre: "comprendre", matiere: "EPS" }), action({ genre: "ecouter", matiere: "Conduite" })],
    });
    render(<BilanEnfant eleveId="e1" />);
    const maison = await waitFor(() => bloc("À faire à la maison"));
    expect(maison.getByText("EPS : bougez un peu chaque semaine")).toBeInTheDocument();
    expect(maison.getByText("Conduite : parlez-en ensemble, au calme")).toBeInTheDocument();
    expect(maison.getByText("Pour sa bonne conduite en classe.")).toBeInTheDocument();
    expect(bloc("À faire à l’école").getByText("EPS : cherchez la cause avec le professeur")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/leçon|quiz/i);
  });

  it("n'efface pas la page si le bilan échoue", async () => {
    vi.mocked(fetchBilanEnfant).mockRejectedValueOnce(new Error("x"));
    render(<BilanEnfant eleveId="e1" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Le bilan n’a pas pu être chargé");
  });

  it("s'ouvre à l'école, avec ses propres gestes, puis se ferme", async () => {
    vi.mocked(fetchBilanClasse).mockResolvedValueOnce({ ...BILAN, ecole: [action({ genre: "famille" })] });
    render(<BoutonBilan classeId="c1" eleveId="e1" nom="Awa TEST" />);
    expect(fetchBilanClasse).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Bilan Awa TEST" }));
    const dialogue = screen.getByRole("dialog", { name: "Awa TEST" });
    expect(await within(dialogue).findByText("Rencontrez la famille")).toBeInTheDocument();
    expect(fetchBilanClasse).toHaveBeenCalledWith("c1", "e1");
    expect(bloc("À faire à l’école").getByRole("listitem").closest(".print\\:hidden")).not.toBeNull();
    fireEvent.click(within(dialogue).getByRole("button", { name: "Fermer" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
