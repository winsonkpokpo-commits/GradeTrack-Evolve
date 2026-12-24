import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RecommandationsPanel } from "@/components/dashboard/recommandations-panel";

const mocks = vi.hoisted(() => ({ fetchRecommandations: vi.fn(), souscrire: vi.fn() }));

vi.mock("@/lib/api/recommandations", () => ({ fetchRecommandations: mocks.fetchRecommandations }));
vi.mock("@/lib/api/notes", () => ({ souscrireAuxMisesAJourNotes: mocks.souscrire }));

const GENERAL = {
  id: "general",
  type: "conseil",
  titre: "Votre prochaine étape",
  contenu: "Vos bases sont bonnes, vous pouvez viser plus haut.",
  matiere_nom: null,
  moyenne: 13.25,
  cible: 14,
  action: { texte: "Préparer ma semaine", lien: "/dashboard/planification" },
};
const SVT = {
  ...GENERAL,
  id: "matiere-svt",
  titre: "SVT, votre point fort",
  matiere_nom: "SVT",
  moyenne: 18.5,
  cible: null,
  action: { texte: "Réviser 3 fiches", lien: "/dashboard/revisions" },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.souscrire.mockReturnValue(() => {});
});
afterEach(cleanup);

describe("RecommandationsPanel", () => {
  it("montre les conseils sans rien demander, avec l'étape et l'action", async () => {
    mocks.fetchRecommandations.mockResolvedValue([GENERAL, SVT]);
    render(<RecommandationsPanel />);

    expect(screen.getByRole("status")).toHaveTextContent("Chargement de vos conseils");
    expect(await screen.findByRole("heading", { name: "Votre prochaine étape" })).toBeInTheDocument();
    expect(screen.getByText("13,25")).toBeInTheDocument();
    expect(screen.getByText("14")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Réviser 3 fiches, SVT" })).toHaveAttribute("href", "/dashboard/revisions");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("se met à jour quand une note change", async () => {
    mocks.fetchRecommandations.mockResolvedValueOnce([GENERAL]).mockResolvedValueOnce([SVT]);
    render(<RecommandationsPanel />);
    await screen.findByRole("heading", { name: "Votre prochaine étape" });

    await act(async () => mocks.souscrire.mock.calls[0][0]());

    expect(screen.getByRole("heading", { name: "SVT, votre point fort" })).toBeInTheDocument();
  });

  it("signale une erreur et permet de réessayer", async () => {
    mocks.fetchRecommandations.mockRejectedValueOnce(new Error("Service indisponible")).mockResolvedValueOnce([GENERAL]);
    render(<RecommandationsPanel />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Service indisponible");
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("heading", { name: "Votre prochaine étape" })).toBeInTheDocument();
  });

  it("ignore les anciens conseils d'une API pas encore à jour", async () => {
    mocks.fetchRecommandations.mockResolvedValue([{ id: "r1", type: "conseil", titre: "Ancien", contenu: "x" }]);
    const { container } = render(<RecommandationsPanel />);
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();
  });
});
