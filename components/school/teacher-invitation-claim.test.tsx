import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TeacherInvitationClaim } from "@/components/school/teacher-invitation-claim";
import {
  accepterInvitationProfesseur,
  fetchInvitationsProfesseurRecues,
  refuserInvitationProfesseur,
} from "@/lib/api/ecole";

const replace = vi.fn();
const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh }),
}));

vi.mock("@/lib/api/ecole", () => ({
  accepterInvitationProfesseur: vi.fn(),
  fetchInvitationsProfesseurRecues: vi.fn(),
  refuserInvitationProfesseur: vi.fn(),
}));

const invitation = {
  id: "inv-1",
  etablissement_id: "etab-1",
  etablissement_nom: "Collège A",
  classe_id: "classe-1",
  classe_nom: "3ème A",
  specialite: "SVT",
  expire_le: "2027-01-04T00:00:00Z",
};

describe("TeacherInvitationClaim", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("n’affiche rien sans invitation", async () => {
    vi.mocked(fetchInvitationsProfesseurRecues).mockResolvedValue([]);

    const { container } = render(<TeacherInvitationClaim />);

    await waitFor(() => expect(fetchInvitationsProfesseurRecues).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("accepte une invitation et ouvre l’espace Professeur", async () => {
    vi.mocked(fetchInvitationsProfesseurRecues).mockResolvedValue([invitation]);
    vi.mocked(accepterInvitationProfesseur).mockResolvedValue({ professeur_id: "prof-1" });

    render(<TeacherInvitationClaim />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Accepter l’invitation de Collège A" }),
    );

    await waitFor(() => expect(accepterInvitationProfesseur).toHaveBeenCalledWith("inv-1"));
    await waitFor(() => expect(replace).toHaveBeenCalled());
    expect(refresh).toHaveBeenCalled();
  });

  it("affiche le refus du serveur sans changer d’espace", async () => {
    vi.mocked(fetchInvitationsProfesseurRecues).mockResolvedValue([invitation]);
    vi.mocked(accepterInvitationProfesseur).mockRejectedValue(
      new Error("Utilisez une adresse e-mail distincte."),
    );

    render(<TeacherInvitationClaim />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Accepter l’invitation de Collège A" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("adresse e-mail distincte");
    expect(replace).not.toHaveBeenCalled();
  });

  it("refuse une invitation", async () => {
    vi.mocked(fetchInvitationsProfesseurRecues).mockResolvedValue([invitation]);
    vi.mocked(refuserInvitationProfesseur).mockResolvedValue();

    render(<TeacherInvitationClaim />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Refuser l’invitation de Collège A" }),
    );

    await waitFor(() => expect(refuserInvitationProfesseur).toHaveBeenCalledWith("inv-1"));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Invitation de Collège A refusée.",
    );
  });
});
