import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { dateBenin, FichesPanel } from "@/components/carnet/fiches-panel";
import { creerFiche, fetchFiches, supprimerFiche, type Fiche } from "@/lib/api/etude";

vi.mock("@/lib/api/etude", () => ({
  creerFiche: vi.fn(),
  fetchFiches: vi.fn(),
  supprimerFiche: vi.fn(),
  fetchRevisions: vi.fn(),
  reviserFiche: vi.fn(),
}));

const FICHE: Fiche = {
  id: "f1",
  carnet_id: "c1",
  recto: "Loi d’Ohm ?",
  verso: "U = R × I",
  passage_id: null,
  boite: 2,
  prochaine_revision: "2099-01-15",
  nb_revisions: 1,
  nb_reussites: 1,
  created_at: null,
};

describe("FichesPanel", () => {
  afterEach(cleanup);
  beforeEach(() => vi.clearAllMocks());

  it("liste les fiches avec leur boîte et en ajoute une", async () => {
    vi.mocked(fetchFiches).mockResolvedValue([FICHE]);
    vi.mocked(creerFiche).mockResolvedValue({ ...FICHE, id: "f2", recto: "Unité ?", verso: "L’ohm", boite: 1 });
    render(<FichesPanel carnetId="c1" />);

    expect(await screen.findByText("Boîte 2/5 · prochaine révision le 15/01/2099")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Réviser ce carnet (0)" }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("Question (recto)"), { target: { value: " Unité ? " } });
    fireEvent.change(screen.getByLabelText("Réponse (verso)"), { target: { value: "L’ohm" } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter la fiche" }));

    expect(await screen.findByText("Unité ?")).toBeTruthy();
    expect(creerFiche).toHaveBeenCalledWith("c1", { recto: "Unité ?", verso: "L’ohm" });
    expect(screen.getByRole("heading", { name: "Fiches (2)" })).toBeTruthy();
  });

  it("pré-remplit une fiche depuis un passage et la lie à ce passage", async () => {
    vi.mocked(fetchFiches).mockResolvedValue([]);
    vi.mocked(creerFiche).mockResolvedValue({ ...FICHE, passage_id: "p2" });
    const utilise = vi.fn();
    render(
      <FichesPanel
        brouillon={{ recto: "", verso: "Les résistances en série s'additionnent.", passage_id: "p2" }}
        carnetId="c1"
        onBrouillonUtilise={utilise}
      />,
    );

    expect(await screen.findByText("Fiche liée au passage choisi dans vos sources.")).toBeTruthy();
    expect((screen.getByLabelText("Réponse (verso)") as HTMLTextAreaElement).value).toBe(
      "Les résistances en série s'additionnent.",
    );
    expect(utilise).toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Question (recto)"), { target: { value: "Résistances en série ?" } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter la fiche" }));
    await screen.findByText("Loi d’Ohm ?");
    expect(creerFiche).toHaveBeenCalledWith("c1", {
      recto: "Résistances en série ?",
      verso: "Les résistances en série s'additionnent.",
      passage_id: "p2",
    });
  });

  it("demande confirmation avant de supprimer et affiche les limites refusées", async () => {
    vi.mocked(fetchFiches).mockResolvedValue([{ ...FICHE, prochaine_revision: "2000-01-01" }]);
    vi.mocked(supprimerFiche).mockResolvedValue(undefined);
    render(<FichesPanel carnetId="c1" />);

    expect(await screen.findByText("Boîte 2/5 · à réviser aujourd’hui")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Réviser ce carnet (1)" }) as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Supprimer la fiche Loi d’Ohm ?" }));
    expect(supprimerFiche).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirmer" }));
    expect(await screen.findByText(/Pas encore de fiche/)).toBeTruthy();
    expect(supprimerFiche).toHaveBeenCalledWith("c1", "f1");

    vi.mocked(creerFiche).mockRejectedValue(new Error("Ce carnet a atteint 500 fiches."));
    fireEvent.change(screen.getByLabelText("Question (recto)"), { target: { value: "Q" } });
    fireEvent.change(screen.getByLabelText("Réponse (verso)"), { target: { value: "R" } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter la fiche" }));
    expect((await screen.findByRole("alert")).textContent).toContain("500 fiches");
  });

  it("signale les fiches créées par l'IA", async () => {
    vi.mocked(fetchFiches).mockResolvedValue([FICHE, { ...FICHE, id: "f9", recto: "Unité ?", origine: "ia" }]);
    render(<FichesPanel carnetId="c1" />);
    await screen.findByText("Unité ?");
    const badges = screen.getAllByTitle("Créée par l’IA à partir de vos sources");
    expect(badges).toHaveLength(1);
    expect(badges[0].closest("p")?.textContent).toContain("Unité ?");
  });

  it("calcule la date du jour à l'heure du Bénin", () => {
    expect(dateBenin(new Date("2026-12-21T23:30:00Z"))).toBe("2026-12-22");
    expect(dateBenin(new Date("2026-12-22T22:59:00Z"))).toBe("2026-12-22");
  });
});
