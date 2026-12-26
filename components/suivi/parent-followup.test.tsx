import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ParentFollowup } from "@/components/suivi/parent-followup";
import { fetchEnfantsSuivis, fetchNotesEnfant, type NoteEnfant } from "@/lib/api/suivi";

vi.mock("@/lib/api/bulletins", () => ({ fetchMesBulletins: vi.fn(async () => []) }));
vi.mock("@/lib/api/appel", () => ({ fetchMesAbsences: vi.fn(async () => []) }));
vi.mock("@/lib/api/cahier", () => ({
  fetchMonCahier: vi.fn(async () => ({ travaux: [], seances: [], documents: [] })),
}));
vi.mock("@/components/messagerie/non-lus", () => ({ useNonLus: () => 0 }));
vi.mock("@/lib/api/bilan", () => ({ fetchBilanEnfant: vi.fn(() => new Promise(() => {})) }));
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
      screen.getByText(/puis accepte le lien/i),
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

    expect(await screen.findByRole("heading", { level: 1, name: "La semaine de Lina" })).toBeInTheDocument();
    const carte = screen.getByRole("region", { name: "Moyenne générale" });
    expect(await within(carte).findByText("11")).toHaveTextContent("11/20");
    expect(within(carte).getByText("En hausse de 6")).toBeInTheDocument();
    expect(screen.getByText("Mathématiques est sous la moyenne : 8/20.")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Choisir l’enfant" })).toBeNull();

    const lignes = within(carte).getAllByRole("listitem");
    expect(lignes[0]).toHaveTextContent("Mathématiques8/20, sous la moyenne");
    expect(lignes[1]).toHaveTextContent("PCT14/20");
    expect(within(screen.getByRole("list", { name: "Toutes les notes" })).getAllByRole("listitem")[0]).toHaveTextContent(
      "PCT",
    );
  });

  it("passe d’un enfant à l’autre", async () => {
    const enfant = { nom: "Martin", email: null, classeId: null, lien: "mere", consentiLe: null };
    vi.mocked(fetchEnfantsSuivis).mockResolvedValueOnce([
      { ...enfant, eleveId: "e1", prenom: "Lina" },
      { ...enfant, eleveId: "e2", prenom: "Élise" },
    ]);
    render(<ParentFollowup />);
    const bouton = await screen.findByRole("button", { name: "Élise" });
    expect(bouton).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(bouton);
    expect(bouton).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { level: 1, name: "La semaine d’Élise" })).toBeInTheDocument();
    await waitFor(() => expect(fetchNotesEnfant).toHaveBeenLastCalledWith("e2"));
  });
});
