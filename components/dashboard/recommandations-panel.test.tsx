import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RecommandationsPanel } from "@/components/dashboard/recommandations-panel";

const mocks = vi.hoisted(() => ({
  fetchRecommandations: vi.fn(),
  genererRecommandations: vi.fn(),
}));

vi.mock("@/lib/api/recommandations", () => ({
  fetchRecommandations: mocks.fetchRecommandations,
  genererRecommandations: mocks.genererRecommandations,
}));

const RECOMMANDATION = {
  id: "r1",
  type: "conseil" as const,
  titre: "Renforcer la moyenne générale",
  contenu: "Planifiez des révisions régulières.",
  priorite: "haute" as const,
  statut: "non_lue" as const,
  createdAt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("RecommandationsPanel", () => {
  it("annonce le chargement puis l'état vide", async () => {
    mocks.fetchRecommandations.mockResolvedValue([]);

    render(<RecommandationsPanel />);

    expect(screen.getByRole("status")).toHaveTextContent(
      "Chargement de vos recommandations",
    );
    expect(
      await screen.findByText(/Aucune recommandation pour le moment/),
    ).toBeInTheDocument();
  });

  it("génère, recharge et affiche les recommandations persistées", async () => {
    mocks.fetchRecommandations
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([RECOMMANDATION]);
    mocks.genererRecommandations.mockResolvedValue([RECOMMANDATION]);

    render(<RecommandationsPanel />);
    await screen.findByText(/Aucune recommandation pour le moment/);
    fireEvent.click(
      screen.getByRole("button", { name: "Générer mes recommandations" }),
    );

    expect(
      await screen.findByRole("heading", {
        name: "Renforcer la moyenne générale",
      }),
    ).toBeInTheDocument();
    expect(mocks.genererRecommandations).toHaveBeenCalledOnce();
    expect(mocks.fetchRecommandations).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status")).toHaveTextContent(
      "1 recommandation générée.",
    );
  });

  it("affiche une erreur de chargement et permet de réessayer", async () => {
    mocks.fetchRecommandations
      .mockRejectedValueOnce(new Error("Service indisponible"))
      .mockResolvedValueOnce([]);

    render(<RecommandationsPanel />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Service indisponible",
    );
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(
      await screen.findByText(/Aucune recommandation pour le moment/),
    ).toBeInTheDocument();
  });

  it("affiche une erreur de génération sans masquer les conseils existants", async () => {
    mocks.fetchRecommandations.mockResolvedValue([RECOMMANDATION]);
    mocks.genererRecommandations.mockRejectedValue(
      new Error("Génération impossible"),
    );

    render(<RecommandationsPanel />);
    await screen.findByRole("heading", {
      name: "Renforcer la moyenne générale",
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Générer mes recommandations" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Génération impossible",
    );
    expect(
      screen.getByRole("heading", { name: "Renforcer la moyenne générale" }),
    ).toBeInTheDocument();
  });
});
