import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ProfilEtablissement } from "@/components/school/profil-etablissement";
import { fetchEtablissementsAdmin, modifierProfilEtablissement } from "@/lib/api/ecole";

vi.mock("@/lib/api/ecole", () => ({
  fetchEtablissementsAdmin: vi.fn(),
  modifierProfilEtablissement: vi.fn(),
}));

vi.mock("@/lib/api/fiches", () => ({
  fetchLogo: vi.fn().mockResolvedValue({ image: null }),
  enregistrerLogo: vi.fn(),
}));

const ETABLISSEMENT = {
  id: "e1",
  nom: "CPEG Test",
  ville: "Abomey-Calavi",
  type_etablissement: "college",
  pays: "Bénin",
  departement: null,
  commune: null,
  calendrier: "trimestre" as const,
};

describe("ProfilEtablissement", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchEtablissementsAdmin).mockResolvedValue([ETABLISSEMENT]);
  });

  it("affiche le profil, y compris un ancien type d’établissement", async () => {
    render(<ProfilEtablissement />);
    expect(await screen.findByRole("heading", { name: "CPEG Test" })).toBeInTheDocument();
    expect(screen.getByText("Collège")).toBeInTheDocument();
    expect(screen.getByText("Trimestres")).toBeInTheDocument();
  });

  it("modifie le profil et passe en semestres", async () => {
    vi.mocked(modifierProfilEtablissement).mockResolvedValue({
      ...ETABLISSEMENT,
      type_etablissement: "lycee",
      departement: "Atlantique",
      calendrier: "semestre",
    });
    render(<ProfilEtablissement />);

    fireEvent.click(await screen.findByRole("button", { name: /Modifier le profil/ }));
    expect(screen.getByLabelText("Nom de l’établissement")).toHaveFocus();
    fireEvent.change(screen.getByLabelText("Type d’établissement"), { target: { value: "lycee" } });
    fireEvent.change(screen.getByLabelText("Département"), { target: { value: "Atlantique" } });
    fireEvent.click(screen.getByRole("radio", { name: "Semestres (public)" }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le profil" }));

    await waitFor(() =>
      expect(modifierProfilEtablissement).toHaveBeenCalledWith("e1", {
        nom: "CPEG Test",
        ville: "Abomey-Calavi",
        type_etablissement: "lycee",
        departement: "Atlantique",
        commune: "",
        calendrier: "semestre",
      }),
    );
    expect(await screen.findByText("Semestres")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Profil de l’établissement enregistré.");
  });

  it("garde le formulaire ouvert et affiche l’erreur en cas de refus", async () => {
    vi.mocked(modifierProfilEtablissement).mockRejectedValue(
      new Error("Seul un administrateur de l'établissement peut modifier son profil."),
    );
    render(<ProfilEtablissement />);
    fireEvent.click(await screen.findByRole("button", { name: /Modifier le profil/ }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le profil" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Seul un administrateur");
    expect(screen.getByRole("button", { name: "Enregistrer le profil" })).toBeInTheDocument();
  });

  it("réserve la modification du profil au directeur", async () => {
    vi.mocked(fetchEtablissementsAdmin).mockResolvedValue([{ ...ETABLISSEMENT, fonction: "censeur" }]);
    render(<ProfilEtablissement />);
    expect(await screen.findByText("Votre fonction : Censeur")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Modifier le profil/ })).toBeNull();
  });
});
