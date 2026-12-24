import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { dateBenin, FichesPanel } from "@/components/carnet/fiches-panel";
import { creerFiche, fetchFiches, fetchPointsFaibles, supprimerFiche, type Fiche } from "@/lib/api/etude";

vi.mock("@/lib/api/etude", () => ({
  creerFiche: vi.fn(),
  fetchFiches: vi.fn(),
  fetchPointsFaibles: vi.fn(),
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
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchPointsFaibles).mockResolvedValue([]);
  });

  it("montre les points faibles et ouvre le passage à relire", async () => {
    vi.mocked(fetchFiches).mockResolvedValue([FICHE]);
    vi.mocked(fetchPointsFaibles).mockResolvedValue([
      { fiche_id: "f1", recto: "Loi d’Ohm ?", nb_revisions: 4, nb_echecs: 3, passage_id: "p1", source_id: "s1", source_titre: "Électricité" },
      { fiche_id: "f2", recto: "Unité ?", nb_revisions: 1, nb_echecs: 1, passage_id: null, source_id: null, source_titre: null },
    ]);
    const onRelire = vi.fn();
    render(<FichesPanel carnetId="c1" onRelire={onRelire} />);

    const titre = await screen.findByRole("heading", { name: "Points faibles" });
    const section = titre.closest("section") as HTMLElement;
    expect(section.textContent).toContain("Ratée 3 fois sur 4 révisions");
    expect(section.textContent).toContain("Ratée 1 fois sur 1 révision");
    const boutons = screen.getAllByRole("button", { name: /Relire le passage/ });
    expect(boutons).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Relire le passage (Électricité) Loi d’Ohm ?" }));
    expect(onRelire).toHaveBeenCalledWith("s1", "p1");
  });

  it("cache les points faibles s'il n'y en a pas ou si leur chargement échoue", async () => {
    vi.mocked(fetchFiches).mockResolvedValue([FICHE]);
    vi.mocked(fetchPointsFaibles).mockRejectedValue(new Error("hors ligne"));
    render(<FichesPanel carnetId="c1" />);

    expect(await screen.findByText("Loi d’Ohm ?")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Points faibles" })).toBeNull();
    expect(screen.queryByText("hors ligne")).toBeNull();
  });

  it("liste les fiches avec leur boîte et en ajoute une", async () => {
    vi.mocked(fetchFiches).mockResolvedValue([FICHE]);
    vi.mocked(creerFiche).mockResolvedValue({ ...FICHE, id: "f2", recto: "Unité ?", verso: "L’ohm", boite: 1 });
    render(<FichesPanel carnetId="c1" />);

    expect(await screen.findByText("Boîte 2 sur 5, prochaine révision le 15/01/2099")).toBeTruthy();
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

    expect(await screen.findByText("Boîte 2 sur 5, à réviser aujourd’hui")).toBeTruthy();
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
    const badges = screen.getAllByTitle("Créée par Eureka à partir de vos sources");
    expect(badges).toHaveLength(1);
    expect(badges[0].closest("p")?.textContent).toContain("Unité ?");
  });

  it("lit la question, laisse chercher, puis lit la réponse", async () => {
    const dites: { text: string; onend?: () => void }[] = [];
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(public text: string) {} });
    vi.stubGlobal("speechSynthesis", { speak: (u: { text: string }) => dites.push(u), cancel: vi.fn(), getVoices: () => [] });
    vi.mocked(fetchFiches).mockResolvedValue([FICHE]);
    render(<FichesPanel carnetId="c1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Écouter les fiches" }));
    vi.useFakeTimers();
    expect(dites[0].text).toBe("Loi d’Ohm ?");
    expect(screen.getByText("Loi d’Ohm ?").closest("li")).toHaveAttribute("aria-current", "true");
    act(() => dites[0].onend?.());
    act(() => vi.advanceTimersByTime(3900));
    expect(dites).toHaveLength(1);
    act(() => vi.advanceTimersByTime(200));
    expect(dites[1].text).toBe("Réponse.");
    vi.useRealTimers();
    cleanup();
    vi.unstubAllGlobals();
  });

  it("calcule la date du jour à l'heure du Bénin", () => {
    expect(dateBenin(new Date("2026-12-21T23:30:00Z"))).toBe("2026-12-22");
    expect(dateBenin(new Date("2026-12-22T22:59:00Z"))).toBe("2026-12-22");
  });
});
