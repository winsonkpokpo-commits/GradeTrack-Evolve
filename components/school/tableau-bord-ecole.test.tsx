import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TableauBordEcole } from "@/components/school/tableau-bord-ecole";
import { fetchEtablissementsAdmin } from "@/lib/api/ecole";
import { fetchTableauBord, type ClasseTableau } from "@/lib/api/tableau-bord";
import { aCompleter, totauxEcole } from "@/lib/ecole/tableau-bord";

vi.mock("@/lib/api/ecole", () => ({ fetchEtablissementsAdmin: vi.fn() }));
vi.mock("@/lib/api/tableau-bord", () => ({ fetchTableauBord: vi.fn() }));

const A: ClasseTableau = {
  classe_id: "a", nom: "6e A", niveau: "6e", serie: null, effectif: 30, a_rejoindre: 2, demandes: 1,
  professeur_principal: "Prof TEST", nb_professeurs: 3, nb_matieres: 6,
  matieres_sans_note: ["Anglais", "EPS", "Français", "SVT", "PCT"], nb_notes: 40, eleves_notes: 30,
  sous_moyenne: 4, moyenne: 12, provisoires: 0, matieres_incompletes: [],
};
const B: ClasseTableau = {
  ...A, classe_id: "b", nom: "6e B", effectif: 10, a_rejoindre: 0, demandes: null,
  matieres_sans_note: [], eleves_notes: 10, sous_moyenne: 6, moyenne: 8,
};

describe("TableauBordEcole", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchEtablissementsAdmin).mockResolvedValue([
      { id: "e1", nom: "École Test", ville: "Ville", type_etablissement: "ceg" },
    ]);
    vi.mocked(fetchTableauBord).mockResolvedValue({
      annee: "2026-2027", periodes: [{ rang: 1, nom: "Trimestre 1" }], classes: [A, B],
    });
  });

  it("compte chaque élève noté une fois dans la moyenne de l’école", () => {
    expect(totauxEcole([A, B])).toMatchObject({ effectif: 40, moyenne: 11, sousMoyenne: 10, aCompleter: 1 });
    expect(totauxEcole([]).moyenne).toBeNull();
  });

  it("résume ce qui manque sans tout énumérer", () => {
    expect(aCompleter(A)).toEqual([
      "1 demande d’entrée à traiter",
      "Sans note : Anglais, EPS, Français et 2 autres",
    ]);
    expect(aCompleter(B)).toEqual([]);
    expect(aCompleter({ ...B, matieres_sans_note: ["SVT"], matieres_incompletes: ["Maths", "SVT"] })).toEqual([
      "Sans note : SVT",
      "Moyenne incomplète : Maths",
    ]);
    expect(aCompleter({ ...B, effectif: 0, nb_professeurs: 0, professeur_principal: null, nb_matieres: 0 })).toEqual([
      "Aucun professeur",
      "Aucune matière au référentiel",
    ]);
  });

  it("change de période et ouvre une classe", async () => {
    const ouvrir = vi.fn();
    render(<TableauBordEcole onOuvrirClasse={ouvrir} />);
    const carte = (await screen.findByRole("heading", { name: "6e B" })).closest("li") as HTMLElement;
    expect(within(carte).getByText("6 sur 10 sous 10")).toBeInTheDocument();
    fireEvent.click(within(carte).getByRole("button", { name: "Ouvrir la classe 6e B" }));
    expect(ouvrir).toHaveBeenCalledWith("b");
    // La 6e A a une demande d'entrée à traiter.
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir la classe 6e A" }));
    expect(ouvrir).toHaveBeenLastCalledWith("a", "eleves");
    fireEvent.change(screen.getByLabelText("Période"), { target: { value: "1" } });
    await waitFor(() => expect(fetchTableauBord).toHaveBeenLastCalledWith("e1", 1));
  });

  it("n’affiche pas d’anciens chiffres après une erreur", async () => {
    render(<TableauBordEcole onOuvrirClasse={vi.fn()} />);
    await screen.findByRole("heading", { name: "6e A" });
    vi.mocked(fetchTableauBord).mockRejectedValue(new Error("Service indisponible"));
    fireEvent.click(screen.getByRole("button", { name: "Actualiser" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Service indisponible");
    expect(screen.queryByText("6e A")).toBeNull();
  });

  it("dit quand l’école ne peut pas être chargée", async () => {
    vi.mocked(fetchEtablissementsAdmin).mockRejectedValue(new Error("Hors ligne"));
    render(<TableauBordEcole onOuvrirClasse={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Hors ligne");
  });
});
