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

vi.mock("@/components/dashboard/planning-propose", () => ({ PlanningPropose: () => null }));

describe("PlanificationPanel", () => {
  afterEach(cleanup);

  beforeEach(() => {
    vi.mocked(getDisponibilites).mockResolvedValue([]);
    vi.mocked(getPlansEtude).mockResolvedValue([]);
    vi.mocked(getSeances).mockResolvedValue([]);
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
