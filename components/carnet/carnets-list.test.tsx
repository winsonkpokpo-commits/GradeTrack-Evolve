import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CarnetsList } from "@/components/carnet/carnets-list";
import { fetchMonCahier } from "@/lib/api/cahier";
import { recupererCours } from "@/lib/api/cours";
import { creerCarnet, fetchCarnets, type Carnet } from "@/lib/api/carnets";
import { fetchMatieres } from "@/lib/api/notes";

vi.mock("@/lib/api/carnets", () => ({ creerCarnet: vi.fn(), fetchCarnets: vi.fn() }));
vi.mock("@/lib/api/cahier", () => ({ fetchMonCahier: vi.fn() }));
vi.mock("@/lib/api/cours", () => ({ recupererCours: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/api/notes", () => ({ fetchMatieres: vi.fn() }));

const push = vi.fn();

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
    vi.mocked(fetchMonCahier).mockRejectedValue(new Error("Sans école"));
    vi.mocked(fetchMatieres).mockResolvedValue([{ id: "m-pct", nom: "Physique-Chimie", code: "PHC" }]);
  });

  it("ajoute d'un appui un cours préparé par le professeur, et tait ceux déjà ajoutés", async () => {
    const cours = (id: string, titre: string, carnet_id: string | null) => ({
      id, titre, matiere_id: "m", matiere: "Maths", url: null, contenu: "x", le: "2027-01-10T08:00:00Z",
      cours: { nb_points: 4, nb_fiches: 8, nb_questions: 1, carnet_id },
    });
    vi.mocked(fetchCarnets).mockResolvedValue([]);
    vi.mocked(fetchMonCahier).mockResolvedValue({
      travaux: [], seances: [], documents: [cours("d1", "Fractions", null), cours("d2", "Aires", "k2")],
    });
    vi.mocked(recupererCours).mockRejectedValueOnce(new Error("Coupure")).mockResolvedValue({ carnet_id: "k1" });
    render(<CarnetsList />);
    expect(await screen.findByText("Maths : résumé, 8 fiches et 1 question")).toBeTruthy();
    expect(screen.queryByText("Aires")).toBeNull();
    const bouton = screen.getByRole("button", { name: "Ajouter à mes carnets : Fractions" });
    fireEvent.click(bouton);
    expect(await screen.findByRole("alert")).toHaveTextContent("Coupure");
    fireEvent.click(bouton);
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard/carnets/k1"));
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
    expect(await screen.findByText("Physique-Chimie, 2 sources")).toBeTruthy();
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

    expect(screen.getByPlaceholderText("Exemple : l’électricité")).toHaveAttribute("aria-invalid", "false");
    const bouton = screen.getByRole("button", { name: "Créer le carnet" }) as HTMLButtonElement;
    expect(bouton.disabled).toBe(false);
    fireEvent.click(bouton);

    const champ = screen.getByPlaceholderText("Exemple : l’électricité");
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
