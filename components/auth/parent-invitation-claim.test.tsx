import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ParentInvitationClaim } from "@/components/auth/parent-invitation-claim";
import {
  fetchNombreInvitationsParent,
  reclamerInvitationsParent,
} from "@/lib/api/suivi";

const { replace, refresh } = vi.hoisted(() => ({
  replace: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh }),
}));

vi.mock("@/lib/api/suivi", () => ({
  fetchNombreInvitationsParent: vi.fn(),
  reclamerInvitationsParent: vi.fn(),
}));

describe("ParentInvitationClaim", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("affiche l’avertissement et redirige après la conversion explicite", async () => {
    vi.mocked(fetchNombreInvitationsParent).mockResolvedValue(1);
    vi.mocked(reclamerInvitationsParent).mockResolvedValue({
      nombreInvitations: 1,
      compteConverti: true,
    });

    render(<ParentInvitationClaim role="eleve" />);

    expect(
      await screen.findByText(/utilisez une adresse e-mail distincte/i),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Convertir ce compte en Parent" }),
    );

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/suivi"));
    expect(refresh).toHaveBeenCalled();
  });

  it("affiche le blocage métier si le profil Élève a déjà des données", async () => {
    vi.mocked(fetchNombreInvitationsParent).mockResolvedValue(1);
    vi.mocked(reclamerInvitationsParent).mockRejectedValue(
      new Error(
        "Ce compte Élève contient déjà des données scolaires. Utilisez une adresse e-mail distincte pour le compte Parent.",
      ),
    );

    render(<ParentInvitationClaim role="eleve" />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Convertir ce compte en Parent" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Utilisez une adresse e-mail distincte",
    );
    expect(replace).not.toHaveBeenCalled();
  });
});
