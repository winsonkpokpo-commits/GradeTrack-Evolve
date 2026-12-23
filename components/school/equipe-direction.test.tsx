import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EquipeDirection } from "@/components/school/equipe-direction";
import { deciderDemandeAdmin, fetchDemandesAdminAExaminer } from "@/lib/api/admin-onboarding";
import { fetchEtablissementsAdmin } from "@/lib/api/ecole";
import {
  changerFonctionMembre,
  fetchEquipeDirection,
  retirerMembre,
} from "@/lib/api/equipe-direction";

vi.mock("@/lib/api/ecole", () => ({ fetchEtablissementsAdmin: vi.fn() }));
vi.mock("@/lib/api/admin-onboarding", () => ({
  fetchDemandesAdminAExaminer: vi.fn(),
  deciderDemandeAdmin: vi.fn(),
}));
vi.mock("@/lib/api/equipe-direction", () => ({
  fetchEquipeDirection: vi.fn(),
  changerFonctionMembre: vi.fn(),
  retirerMembre: vi.fn(),
}));

const ECOLE = { id: "e1", nom: "École Test", ville: "Ville", type_etablissement: "ceg" };
const MOI = {
  utilisateur_id: "u1", nom: "TEST", prenom: "Koffi", email: "k@test.local",
  fonction: "directeur" as const, est_createur: true, est_moi: true,
};
const AWA = {
  utilisateur_id: "u2", nom: "TEST", prenom: "Awa", email: "a@test.local",
  fonction: "censeur" as const, est_createur: false, est_moi: false,
};

describe("EquipeDirection", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
      this.dispatchEvent(new Event("close"));
    };
    vi.mocked(fetchEtablissementsAdmin).mockResolvedValue([{ ...ECOLE, fonction: "directeur" }]);
    vi.mocked(fetchEquipeDirection).mockResolvedValue([MOI, AWA]);
    vi.mocked(fetchDemandesAdminAExaminer).mockResolvedValue([]);
  });

  it("laisse le directeur changer une fonction, sauf la sienne", async () => {
    render(<EquipeDirection />);
    fireEvent.change(await screen.findByLabelText("Fonction de Awa TEST"), { target: { value: "surveillant" } });
    expect(screen.queryByLabelText("Fonction de Koffi TEST")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la fonction de Awa TEST" }));
    await waitFor(() => expect(changerFonctionMembre).toHaveBeenCalledWith("e1", "u2", "surveillant"));
    expect(await screen.findByText("Awa TEST : Surveillant général.")).toBeTruthy();
  });

  it("demande confirmation avant de retirer quelqu’un", async () => {
    render(<EquipeDirection />);
    fireEvent.click(await screen.findByRole("button", { name: "Retirer Awa TEST de l’équipe" }));
    expect(retirerMembre).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Retirer de l’équipe" }));
    await waitFor(() => expect(retirerMembre).toHaveBeenCalledWith("e1", "u2"));
  });

  it("n’accepte une demande qu’avec une fonction choisie", async () => {
    vi.mocked(fetchDemandesAdminAExaminer).mockResolvedValue([{
      id: "d1", etablissement_id: "e1", etablissement_nom: "École Test", utilisateur_id: "u3",
      email: "s@test.local", nom: "TEST", prenom: "Sena", created_at: "2026-12-20T00:00:00Z",
    }]);
    render(<EquipeDirection />);
    fireEvent.click(await screen.findByRole("button", { name: "Approuver" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Choisissez d’abord la fonction");
    expect(deciderDemandeAdmin).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Fonction de Sena TEST"), { target: { value: "censeur" } });
    fireEvent.click(screen.getByRole("button", { name: "Approuver" }));
    await waitFor(() => expect(deciderDemandeAdmin).toHaveBeenCalledWith("d1", true, "censeur"));
    await waitFor(() => expect(fetchEquipeDirection).toHaveBeenCalledTimes(2));
  });

  it("montre l’équipe au surveillant sans rien à modifier", async () => {
    vi.mocked(fetchEtablissementsAdmin).mockResolvedValue([{ ...ECOLE, fonction: "surveillant" }]);
    vi.mocked(fetchEquipeDirection).mockResolvedValue([{ ...AWA, email: null }]);
    render(<EquipeDirection />);
    expect(await screen.findByText("Awa TEST")).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(fetchDemandesAdminAExaminer).not.toHaveBeenCalled();
  });
});
