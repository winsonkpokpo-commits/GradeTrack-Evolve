import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ExportsPanel } from "@/components/school/exports-panel";
import { JournalExports } from "@/components/school/journal-exports";
import * as ecole from "@/lib/api/ecole";
import * as api from "@/lib/api/exports";
import { enregistrerFichier } from "@/lib/fichier";

vi.mock("@/lib/api/ecole");
vi.mock("@/lib/api/exports");

const choix = (direction: boolean): api.ExportsClasse => ({
  direction,
  matieres: [{ id: "m1", nom: "Maths" }],
  periodes: [{ rang: 1, nom: "Trimestre 1" }],
});
let noms: string[] = [];

beforeEach(() => {
  vi.resetAllMocks();
  noms = [];
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    noms.push(this.download);
  });
});
afterEach(cleanup);

describe("Exports", () => {
  it("le professeur ne voit que la liste et sa matière, et peut réessayer après une coupure", async () => {
    vi.mocked(api.fetchExports).mockResolvedValue(choix(false));
    vi.mocked(api.telechargerExport).mockRejectedValueOnce(new Error("Coupure")).mockResolvedValue(new Blob(["x"]));
    render(<ExportsPanel classe="6e A" classeId="c1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Télécharger Notes Maths" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Coupure");
    expect(noms).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Télécharger Notes Maths" }));
    expect(await screen.findByText("« Notes Maths 6e A » est téléchargé.")).toBeInTheDocument();
    expect(noms).toEqual(["Notes Maths 6e A.xlsx"]);
    expect(api.telechargerExport).toHaveBeenLastCalledWith("c1", { type: "notes", matiere_id: "m1" });
    expect(screen.queryByRole("button", { name: /Absences|Moyennes/ })).toBeNull();
  });

  it("la direction choisit la période des moyennes", async () => {
    vi.mocked(api.fetchExports).mockResolvedValue(choix(true));
    vi.mocked(api.telechargerExport).mockResolvedValue(new Blob(["x"]));
    render(<ExportsPanel classe="6e A" classeId="c1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Télécharger Moyennes de l’année" }));
    await screen.findByText(/est téléchargé/);
    expect(api.telechargerExport).toHaveBeenCalledWith("c1", { type: "moyennes", rang: 0 });
    expect(screen.getByRole("button", { name: "Télécharger Moyennes Trimestre 1" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Télécharger Absences" })).toBeEnabled();
  });

  it("retire du nom de fichier ce que Windows refuse", () => {
    enregistrerFichier(new Blob(), 'Notes 6e A/B : "x".xlsx');
    expect(noms).toEqual(["Notes 6e A-B - -x-.xlsx"]);
  });
});

describe("Journal", () => {
  it("seul le directeur le charge", async () => {
    vi.mocked(ecole.fetchEtablissementsAdmin).mockResolvedValue([
      { id: "e1", nom: "École A", fonction: "directeur" },
      { id: "e2", nom: "École B", fonction: "censeur" },
    ] as ecole.EtablissementAdmin[]);
    vi.mocked(api.fetchJournalExports).mockResolvedValue([
      { id: 1, type: "notes", detail: "Maths", classe: "6e A", nb_lignes: 30, le: "2027-01-11T10:00:00Z", auteur: "Ama TEST" },
    ]);
    render(<JournalExports />);
    expect(await screen.findByText("Notes, Maths · 6e A")).toBeInTheDocument();
    expect(screen.getByText("Ama TEST")).toBeInTheDocument();
    expect(vi.mocked(api.fetchJournalExports).mock.calls).toEqual([["e1"]]);
  });
});
