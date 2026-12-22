import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CarnetsList } from "@/components/carnet/carnets-list";
import { creerCarnet, fetchCarnets, type Carnet } from "@/lib/api/carnets";
import { fetchMatieres } from "@/lib/api/notes";

vi.mock("@/lib/api/carnets", () => ({ creerCarnet: vi.fn(), fetchCarnets: vi.fn() }));
vi.mock("@/lib/api/notes", () => ({ fetchMatieres: vi.fn() }));

const CARNET: Carnet = {
  id: "c1",
  titre: "PCT — électricité",
  matiere_id: "m-pct",
  description: null,
  nb_sources: 2,
  created_at: null,
  updated_at: null,
};

describe("CarnetsList", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchMatieres).mockResolvedValue([{ id: "m-pct", nom: "Physique-Chimie", code: "PHC" }]);
  });

  it("guide vers la création quand il n'y a aucun carnet", async () => {
    vi.mocked(fetchCarnets).mockResolvedValue([]);
    render(<CarnetsList />);

    expect(await screen.findByText(/pas encore de carnet/)).toBeTruthy();
  });

  it("liste les carnets avec leur nombre de sources et leur matière", async () => {
    vi.mocked(fetchCarnets).mockResolvedValue([CARNET]);
    render(<CarnetsList />);

    const lien = await screen.findByRole("link", { name: /PCT — électricité/ });
    expect(lien).toHaveAttribute("href", "/dashboard/carnets/c1");
    expect(await screen.findByText("2 sources · Physique-Chimie")).toBeTruthy();
  });

  it("crée un carnet et l'ajoute à la liste", async () => {
    vi.mocked(fetchCarnets).mockResolvedValue([]);
    vi.mocked(creerCarnet).mockResolvedValue({ ...CARNET, id: "c2", titre: "SVT", nb_sources: 0, matiere_id: null });
    render(<CarnetsList />);
    await screen.findByText(/pas encore de carnet/);

    fireEvent.change(screen.getByLabelText("Titre du carnet"), { target: { value: "  SVT " } });
    fireEvent.click(screen.getByRole("button", { name: "Créer le carnet" }));

    expect(await screen.findByRole("link", { name: /SVT/ })).toBeTruthy();
    expect(creerCarnet).toHaveBeenCalledWith({ titre: "SVT", matiere_id: null });
  });

  it("explique qu'il faut un titre au lieu de rester sans réaction", async () => {
    vi.mocked(fetchCarnets).mockResolvedValue([]);
    render(<CarnetsList />);
    await screen.findByText(/pas encore de carnet/);

    expect(screen.getByPlaceholderText("Exemple : PCT — électricité")).toHaveAttribute("aria-invalid", "false");
    const bouton = screen.getByRole("button", { name: "Créer le carnet" }) as HTMLButtonElement;
    expect(bouton.disabled).toBe(false);
    fireEvent.click(bouton);

    const champ = screen.getByPlaceholderText("Exemple : PCT — électricité");
    expect(champ).toHaveAttribute("aria-invalid", "true");
    expect(document.activeElement).toBe(champ);
    // L'erreur est liée au champ : elle est lue quand le focus y arrive.
    expect(champ).toHaveAccessibleDescription("Erreur : écrivez d’abord un titre pour le carnet.");
    expect(creerCarnet).not.toHaveBeenCalled();

    fireEvent.change(champ, { target: { value: "SVT" } });
    expect(champ).toHaveAttribute("aria-invalid", "false");
    expect(screen.queryByText(/écrivez d’abord un titre/)).toBeNull();
  });

  it("affiche l'erreur de l'API, par exemple la limite de carnets", async () => {
    vi.mocked(fetchCarnets).mockResolvedValue([]);
    vi.mocked(creerCarnet).mockRejectedValue(new Error("Vous avez atteint la limite de 30 carnets."));
    render(<CarnetsList />);
    await screen.findByText(/pas encore de carnet/);

    fireEvent.change(screen.getByLabelText("Titre du carnet"), { target: { value: "Carnet 31" } });
    fireEvent.click(screen.getByRole("button", { name: "Créer le carnet" }));

    expect((await screen.findByRole("alert")).textContent).toContain("limite de 30 carnets");
  });
});
