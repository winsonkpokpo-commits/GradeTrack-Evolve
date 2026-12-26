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
  choisirCalendrier: vi.fn(),
  emettreMiseAJourNotes: vi.fn(),
  fetchMatieres: vi.fn(),
  fetchNotes: vi.fn(),
  fetchTrimestres: vi.fn(),
  fetchLiaisonsScolaires: vi.fn(),
  getPlansEtude: vi.fn(),
  getSeances: vi.fn(),
  souscrireAuxMisesAJourNotes: vi.fn(() => () => {}),
}));

vi.mock("@/lib/api/notes", () => ({
  choisirCalendrier: mocks.choisirCalendrier,
  emettreMiseAJourNotes: mocks.emettreMiseAJourNotes,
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

  it("annonce la prochaine séance à venir, jamais une séance passée", async () => {
    const plan = { eleve_id: "e", titre: "P", type_periode: "hebdomadaire", contenu: null, statut: "actif" };
    mocks.getPlansEtude.mockResolvedValue([
      { ...plan, id: "vieux", date_debut: "2020-01-01", date_fin: "2020-01-07" },
      { ...plan, id: "actuel", date_debut: "2020-01-01", date_fin: null },
    ]);
    const seance = { plan_etude_id: "actuel", objectif: null, heure_debut: "18:00:00", heure_fin: "18:45:00", statut: "prevue" };
    mocks.getSeances.mockResolvedValue([
      { ...seance, id: "1", titre: "Séance oubliée", date_session: "2020-01-02" },
      { ...seance, id: "2", titre: "Séance future", date_session: "2099-01-02" },
    ]);
    render(<ProgressionDashboard />);
    expect(await screen.findByText(/Séance future/)).toBeInTheDocument();
    expect(screen.queryByText(/Séance oubliée/)).toBeNull();
    expect(mocks.getSeances).not.toHaveBeenCalledWith("vieux");
  });

  it("suit les semestres, filtre d'un geste et laisse changer de découpage", async () => {
    mocks.fetchTrimestres.mockResolvedValue([
      { id: "t1", nom: "1er semestre", dateDebut: "2026-09-15", dateFin: "2027-01-31", calendrier: "semestre", rang: 1 },
      { id: "t2", nom: "2e semestre", dateDebut: "2027-02-01", dateFin: "2027-06-30", calendrier: "semestre", rang: 2 },
    ]);
    mocks.choisirCalendrier.mockResolvedValue([]);
    render(<ProgressionDashboard />);

    // (16 + 2 × 12) / 3, et non la moyenne de toutes les notes (14,67).
    expect(await screen.findByRole("img", { name: "Moyenne 13,33 sur 20, objectif 15 sur 20" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Période")).not.toBeInTheDocument();

    const premier = screen.getByRole("button", { name: /1er semestre/ });
    fireEvent.click(premier);
    expect(premier).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("img", { name: "Moyenne 16 sur 20, objectif 15 sur 20" })).toBeInTheDocument();
    fireEvent.click(premier);
    expect(screen.getByRole("img", { name: "Moyenne 13,33 sur 20, objectif 15 sur 20" })).toBeInTheDocument();

    expect(screen.getByRole("button", { name: "Semestres" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Trimestres" }));
    await vi.waitFor(() => expect(mocks.emettreMiseAJourNotes).toHaveBeenCalled());
    expect(mocks.choisirCalendrier).toHaveBeenCalledWith("trimestre");
  });

  it("explique un refus et garde le choix d'avant", async () => {
    mocks.fetchTrimestres.mockResolvedValue([
      { id: "t1", nom: "1er trimestre", dateDebut: "2026-09-15", dateFin: null, calendrier: "trimestre", rang: 1 },
    ]);
    mocks.choisirCalendrier.mockRejectedValue(new Error("Refus fictif"));
    render(<ProgressionDashboard />);
    fireEvent.click(await screen.findByRole("button", { name: "Semestres" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Refus fictif");
    expect(screen.getByRole("button", { name: "Trimestres" })).toHaveAttribute("aria-pressed", "true");
    expect(mocks.emettreMiseAJourNotes).not.toHaveBeenCalled();
  });
});
