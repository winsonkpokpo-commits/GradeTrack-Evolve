import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AdminOnboardingPanel } from "@/components/auth/admin-onboarding-panel";
import {
  creerEtablissementAdmin,
  demanderAccesAdmin,
  fetchMesDemandesAdmin,
  rechercherEtablissementsAdmin,
} from "@/lib/api/admin-onboarding";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));

vi.mock("@/lib/api/admin-onboarding", () => ({
  creerEtablissementAdmin: vi.fn(),
  demanderAccesAdmin: vi.fn(),
  fetchMesDemandesAdmin: vi.fn(),
  rechercherEtablissementsAdmin: vi.fn(),
}));

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchMesDemandesAdmin).mockResolvedValue([]);
  vi.mocked(creerEtablissementAdmin).mockResolvedValue({
    etablissement_id: "etab-1",
    classe_id: "classe-1",
  });
  vi.mocked(rechercherEtablissementsAdmin).mockResolvedValue([
    { id: "etab-2", nom: "Collège B", ville: "Lyon" },
  ]);
  vi.mocked(demanderAccesAdmin).mockResolvedValue({ id: "demande-1" });
});

describe("AdminOnboardingPanel", () => {
  it("crée un établissement avec sa première classe", async () => {
    render(<AdminOnboardingPanel />);

    fireEvent.change(screen.getByLabelText("Nom de l’établissement"), {
      target: { value: "Collège A" },
    });
    fireEvent.change(screen.getByLabelText("Ville"), {
      target: { value: "Abomey-Calavi" },
    });
    fireEvent.change(screen.getByLabelText("Département"), {
      target: { value: "Atlantique" },
    });
    fireEvent.change(screen.getByLabelText("Première classe"), {
      target: { value: "2nde C1" },
    });
    expect(screen.queryByRole("group", { name: "Série" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Niveau"), {
      target: { value: "2nde" },
    });
    fireEvent.click(screen.getByRole("radio", { name: "C" }));
    expect(screen.getByRole("radio", { name: "Trimestres (privé)" })).toHaveProperty("checked", true);
    fireEvent.click(screen.getByRole("button", { name: "Créer l’établissement" }));

    await waitFor(() => {
      expect(creerEtablissementAdmin).toHaveBeenCalledWith({
        nom: "Collège A",
        ville: "Abomey-Calavi",
        type_etablissement: "college_prive",
        calendrier: "trimestre",
        departement: "Atlantique",
        commune: null,
        nom_classe: "2nde C1",
        niveau_classe: "2nde",
        serie_classe: "C",
        annee_scolaire: null,
      });
    });
    expect(mocks.push).toHaveBeenCalledWith("/administration");
  });

  it("propose les semestres pour un établissement public", () => {
    render(<AdminOnboardingPanel />);
    fireEvent.change(screen.getByLabelText("Type d’établissement"), {
      target: { value: "lycee" },
    });
    expect(screen.getByRole("radio", { name: "Semestres (public)" })).toHaveProperty("checked", true);
  });

  it("recherche une école existante et demande l’accès", async () => {
    render(<AdminOnboardingPanel />);

    fireEvent.click(
      screen.getByRole("radio", { name: /Demander l’accès à une école existante/ }),
    );
    fireEvent.change(screen.getByLabelText("Rechercher par nom ou ville"), {
      target: { value: "Collège B" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Rechercher" }));

    const option = await screen.findByLabelText("Collège B — Lyon");
    fireEvent.click(option);
    fireEvent.click(screen.getByRole("button", { name: "Envoyer la demande d’accès" }));

    await waitFor(() => {
      expect(rechercherEtablissementsAdmin).toHaveBeenCalledWith("Collège B");
      expect(demanderAccesAdmin).toHaveBeenCalledWith("etab-2");
    });
    expect(
      await screen.findByText(
        "Demande envoyée. L’administration de l’établissement doit l’approuver.",
      ),
    ).toBeInTheDocument();
  });
});
