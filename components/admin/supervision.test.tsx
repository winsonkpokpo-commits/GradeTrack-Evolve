import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SupervisionSysteme } from "@/components/admin/supervision";
import { fetchSupervision, type Supervision } from "@/lib/api/supervision";

vi.mock("@/lib/api/supervision", () => ({ fetchSupervision: vi.fn() }));

const DONNEES: Supervision = {
  comptes: { eleves: 1200, parents: 6, professeurs: 8, directions: 3 },
  ecoles: [{ id: "e1", nom: "École Test", ville: "Ville", classes: 1, professeurs: 8, eleves: 36 }],
  semaines: [{ debut: "2026-12-14", comptes: 9 }, { debut: "2026-12-21", comptes: 4 }],
  ia: [{ jour: "2026-12-22", demandes: 0 }, { jour: "2026-12-23", demandes: 7 }],
  demandes: [{ ecole: "École Test", ville: "Ville", nb: 2, depuis: "2026-12-20T10:00:00Z" }],
};

describe("SupervisionSysteme", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchSupervision).mockResolvedValue(DONNEES);
  });

  it("montre les écoles, les demandes et les chiffres des graphiques", async () => {
    render(<SupervisionSysteme />);
    expect(await screen.findByRole("heading", { name: "2 demandes d’accès en attente" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Supervision" })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Comptes" })).getByText(/^1\s217$/)).toBeInTheDocument();
    expect(screen.queryByText(/Pas encore de/)).toBeNull();
    expect(screen.getByText("1 classe")).toBeInTheDocument();
    expect(screen.getByText("36 élèves")).toBeInTheDocument();
    const tableau = screen.getByRole("table", { name: "Comptes créés", hidden: true });
    // Le plus récent en premier, sans glisser d'un jour.
    const lignes = within(tableau).getAllByRole("row", { hidden: true });
    expect(lignes[1]).toHaveTextContent(/21 déc\.?4/);
    expect(lignes[2]).toHaveTextContent(/14 déc\.?9/);
  });

  it("signale une école qui n’a pas encore de classe", async () => {
    vi.mocked(fetchSupervision).mockResolvedValue({ ...DONNEES, ecoles: [{ ...DONNEES.ecoles[0], classes: 0 }] });
    render(<SupervisionSysteme />);
    expect(await screen.findByText("Pas encore de classe")).toBeInTheDocument();
  });

  it("supporte un système vide", async () => {
    vi.mocked(fetchSupervision).mockResolvedValue({
      ...DONNEES, ecoles: [], demandes: [], semaines: [{ debut: "2026-12-21", comptes: 0 }], ia: [],
    });
    render(<SupervisionSysteme />);
    expect(await screen.findByText("Aucune demande d’accès en attente")).toBeInTheDocument();
    expect(screen.getByText("Aucune école pour l’instant.")).toBeInTheDocument();
  });

  it("n’affiche pas d’anciens chiffres après une erreur", async () => {
    render(<SupervisionSysteme />);
    await screen.findByText("36 élèves");
    vi.mocked(fetchSupervision).mockRejectedValue(new Error("Service indisponible"));
    fireEvent.click(screen.getByRole("button", { name: "Actualiser" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Service indisponible");
    expect(screen.queryByText("36 élèves")).toBeNull();
  });
});
