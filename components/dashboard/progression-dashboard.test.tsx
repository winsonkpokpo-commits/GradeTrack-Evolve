import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ProgressionDashboard } from "@/components/dashboard/progression-dashboard";

const mocks = vi.hoisted(() => ({
  fetchMatieres: vi.fn(),
  fetchNotes: vi.fn(),
  fetchTrimestres: vi.fn(),
  fetchLiaisonsScolaires: vi.fn(),
  getPlansEtude: vi.fn(),
  getSeances: vi.fn(),
  souscrireAuxMisesAJourNotes: vi.fn(() => () => {}),
}));

vi.mock("@/lib/api/notes", () => ({
  fetchMatieres: mocks.fetchMatieres,
  fetchNotes: mocks.fetchNotes,
  fetchTrimestres: mocks.fetchTrimestres,
  souscrireAuxMisesAJourNotes: mocks.souscrireAuxMisesAJourNotes,
}));

vi.mock("@/lib/api/maitrise", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/maitrise")>()),
  fetchMaitrise: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/lib/api/ecole", () => ({
  fetchLiaisonsScolaires: mocks.fetchLiaisonsScolaires,
}));

vi.mock("@/lib/api/planification", () => ({
  getPlansEtude: mocks.getPlansEtude,
  getSeances: mocks.getSeances,
}));

describe("ProgressionDashboard", () => {
  afterEach(cleanup);

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchMatieres.mockResolvedValue([
      { id: "m1", nom: "Maths", code: "MAT" },
      { id: "m2", nom: "Français", code: "FRA" },
    ]);
    mocks.fetchTrimestres.mockResolvedValue([
      { id: "t1", nom: "Trimestre 1", dateDebut: null, dateFin: null },
      { id: "t2", nom: "Trimestre 2", dateDebut: null, dateFin: null },
    ]);
    mocks.fetchNotes.mockResolvedValue([
      {
        id: "n1",
        matiereId: "m1",
        trimestreId: "t1",
        valeur: 16,
        coefficient: 2,
        typeEvaluation: "examen",
        dateEvaluation: "2026-10-10",
        commentaire: "Très bon travail",
      },
      {
        id: "n2",
        matiereId: "m2",
        trimestreId: "t2",
        valeur: 12,
        coefficient: 1,
        typeEvaluation: "devoir",
        dateEvaluation: "2026-11-12",
        commentaire: null,
      },
    ]);
    mocks.fetchLiaisonsScolaires.mockResolvedValue([]);
    mocks.getPlansEtude.mockResolvedValue([]);
    mocks.getSeances.mockResolvedValue([]);
  });

  it("filtre par trimestre et ouvre le détail d'une matière au clic", async () => {
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    render(<ProgressionDashboard />);

    expect(await screen.findByText("14,67")).toBeInTheDocument();

    expect(screen.getByRole("img", { name: "Moyenne 14,67 sur 20, objectif 15 sur 20" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Période"), {
      target: { value: "t1" },
    });
    expect(screen.getByRole("img", { name: "Moyenne 16 sur 20, objectif 15 sur 20" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Période"), {
      target: { value: "" },
    });

    const carteMaths = screen.getByRole("button", { name: /Maths/ });
    fireEvent.click(carteMaths);

    const dialog = await screen.findByRole("dialog", { name: "Maths" });
    expect(within(dialog).getByText("Très bon travail")).toBeInTheDocument();
  });
});
