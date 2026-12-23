import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ParentFollowup } from "@/components/suivi/parent-followup";
import { fetchEnfantsSuivis, fetchNotesEnfant, type NoteEnfant } from "@/lib/api/suivi";

vi.mock("@/lib/api/bulletins", () => ({ fetchMesBulletins: vi.fn(async () => []) }));
vi.mock("@/lib/api/appel", () => ({ fetchMesAbsences: vi.fn(async () => []) }));
vi.mock("@/lib/api/cahier", () => ({
  fetchMonCahier: vi.fn(async () => ({ travaux: [], seances: [], documents: [] })),
}));
vi.mock("@/lib/api/quiz-classe", () => ({ fetchMesQuiz: vi.fn(async () => []) }));
vi.mock("@/lib/api/suivi", () => ({
  fetchEnfantsSuivis: vi.fn(async () => []),
  fetchNotesEnfant: vi.fn(async () => []),
}));

function note(id: string, matiereNom: string, valeur: number, date: string): NoteEnfant {
  return {
    id,
    eleveId: "e1",
    matiereId: matiereNom,
    trimestreId: "t1",
    valeur,
    coefficient: 1,
    dateEvaluation: date,
    typeEvaluation: "devoir",
    commentaire: null,
    matiereNom,
    trimestreNom: "Trimestre 1",
  };
}

describe("ParentFollowup", () => {
  afterEach(cleanup);

  it("affiche le besoin de consentement lorsqu aucun enfant nest lie", async () => {
    render(<ParentFollowup />);

    expect(
      await screen.findByRole("heading", { name: "Aucun enfant lié" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/apparaît uniquement après consentement explicite/i),
    ).toBeInTheDocument();
  });

  it("résume les résultats : moyennes par matière, tendance et notes nommées", async () => {
    vi.mocked(fetchEnfantsSuivis).mockResolvedValueOnce([
      { eleveId: "e1", nom: "Martin", prenom: "Lina", email: null, classeId: null, lien: "mere", consentiLe: "2026-12-15T12:00:00+00:00" },
    ]);
    vi.mocked(fetchNotesEnfant).mockResolvedValueOnce([
      note("4", "PCT", 15, "2026-11-20"),
      note("3", "PCT", 13, "2026-11-02"),
      note("2", "Mathématiques", 9, "2026-10-15"),
      note("1", "Mathématiques", 7, "2026-10-01"),
    ]);
    render(<ParentFollowup />);

    expect(await screen.findByRole("heading", { name: "Lina Martin" })).toBeInTheDocument();
    expect(screen.queryByText(/Aucune note/)).toBeNull();
    await screen.findByText("Moyenne générale");
    expect(screen.queryByLabelText("Élève suivi")).toBeNull();
    const tuiles = screen.getByText("Moyenne générale").closest("dl") as HTMLElement;
    expect(within(tuiles).getByText("11/20")).toBeInTheDocument();
    expect(within(tuiles).getByText("En hausse")).toBeInTheDocument();
    expect(within(tuiles).getByText("+6 points par rapport aux premières notes")).toBeInTheDocument();

    const matieres = screen.getByRole("heading", { name: "Moyenne par matière" }).parentElement as HTMLElement;
    const lignes = within(matieres).getAllByRole("listitem");
    expect(lignes[0]).toHaveTextContent("Mathématiques");
    expect(lignes[0]).toHaveTextContent("Sous la moyenne");
    expect(lignes[1]).toHaveTextContent("PCT");

    const tableau = screen.getByRole("table", { name: "Toutes les notes" });
    expect(within(tableau).getAllByRole("rowheader")[0]).toHaveTextContent("PCTTrimestre 1");
  });
});
