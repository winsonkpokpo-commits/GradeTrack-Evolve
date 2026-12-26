import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createDisponibilite,
  createPlanEtude,
  getDisponibilites,
  getPlansEtude,
  getSeances,
} from "@/lib/api/planification";
import { PlanificationPanel } from "@/components/dashboard/planification-panel";

vi.mock("@/lib/api/planification", () => ({
  createDisponibilite: vi.fn(),
  createPlanEtude: vi.fn(),
  createSeance: vi.fn(),
  deleteDisponibilite: vi.fn(),
  getDisponibilites: vi.fn(),
  getPlansEtude: vi.fn(),
  getSeances: vi.fn(),
  updateSeanceStatut: vi.fn(),
}));

vi.mock("@/components/dashboard/mes-examens", () => ({ MesExamens: () => null }));
vi.mock("@/components/dashboard/planning-propose", () => ({ PlanningPropose: () => null }));

describe("PlanificationPanel", () => {
  afterEach(cleanup);

  beforeEach(() => {
    vi.mocked(getDisponibilites).mockResolvedValue([]);
    vi.mocked(getPlansEtude).mockResolvedValue([]);
    vi.mocked(getSeances).mockResolvedValue([]);
  });

  it("mène à la bonne page et signale une séance dont la date est passée", async () => {
    vi.mocked(getPlansEtude).mockResolvedValue([
      { id: "p", eleve_id: "e", titre: "Semaine", type_periode: "hebdomadaire", date_debut: "2020-01-01", date_fin: null, contenu: null, statut: "actif" },
    ]);
    const seance = { plan_etude_id: "p", objectif: null, heure_debut: "18:00", heure_fin: "18:45", statut: "prevue" as const };
    vi.mocked(getSeances).mockResolvedValue([
      { ...seance, id: "1", titre: "SVT : révision", date_session: "2020-01-02", lien: "/dashboard/revisions" },
      { ...seance, id: "2", titre: "Exposé", date_session: "2099-01-02", lien: null },
    ]);
    render(<PlanificationPanel />);
    expect(await screen.findByRole("link", { name: "Commencer : SVT : révision" })).toHaveAttribute("href", "/dashboard/revisions");
    expect(screen.getAllByText("Date passée, pas faite")).toHaveLength(1);
    expect(screen.queryByRole("link", { name: /Exposé/ })).toBeNull();
  });

  it("permet d'ajouter un créneau hebdomadaire", async () => {
    render(<PlanificationPanel />);

    fireEvent.change(await screen.findByLabelText("Répétition"), {
      target: { value: "hebdomadaire" },
    });
    fireEvent.change(screen.getByLabelText("Jour de la semaine"), {
      target: { value: "2" },
    });
    fireEvent.change(screen.getByLabelText("De"), {
      target: { value: "16:00" },
    });
    fireEvent.change(screen.getByLabelText("À"), {
      target: { value: "18:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter un créneau" }));

    await waitFor(() => {
      expect(createDisponibilite).toHaveBeenCalledWith({
        type_recurrence: "hebdomadaire",
        jour_semaine: 2,
        heure_debut: "16:00",
        heure_fin: "18:00",
      });
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Créneau ajouté.",
    );
  });

  it("permet de choisir une date ponctuelle au lieu d'un jour récurrent", async () => {
    render(<PlanificationPanel />);

    fireEvent.change(await screen.findByLabelText("Répétition"), {
      target: { value: "ponctuelle" },
    });

    expect(screen.getByLabelText("Date")).toHaveAttribute("type", "date");
    expect(screen.queryByLabelText("Jour de la semaine")).not.toBeInTheDocument();
  });

  it("permet de créer un plan d'étude depuis le formulaire", async () => {
    const plan = {
      id: "plan-1",
      eleve_id: "eleve-1",
      titre: "Révisions",
      type_periode: "hebdomadaire" as const,
      date_debut: "2026-03-01",
      date_fin: null,
      contenu: null,
      statut: "actif" as const,
    };
    vi.mocked(getPlansEtude)
      .mockResolvedValueOnce([])
      .mockResolvedValue([plan]);
    vi.mocked(createPlanEtude).mockResolvedValue(plan);

    render(<PlanificationPanel />);

    fireEvent.change(await screen.findByLabelText("Titre du plan"), {
      target: { value: "Révisions" },
    });
    fireEvent.change(screen.getByLabelText("Période"), {
      target: { value: "hebdomadaire" },
    });
    fireEvent.change(screen.getByLabelText("Date de début"), {
      target: { value: "2026-03-01" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Créer le plan" }));

    await waitFor(() => {
      expect(createPlanEtude).toHaveBeenCalledWith({
        titre: "Révisions",
        type_periode: "hebdomadaire",
        date_debut: "2026-03-01",
      });
    });
    expect(await screen.findByRole("status")).toHaveTextContent("Plan créé.");
    expect(await screen.findByText("Séances du plan")).toBeInTheDocument();
  });
});
