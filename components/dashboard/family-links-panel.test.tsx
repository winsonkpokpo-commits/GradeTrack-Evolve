import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FamilyLinksPanel } from "@/components/dashboard/family-links-panel";
import { demanderLienParent } from "@/lib/api/suivi";

vi.mock("@/lib/api/suivi", () => ({
  accepterDemandeParent: vi.fn(),
  demanderLienParent: vi.fn(async () => undefined),
  fetchDemandesParent: vi.fn(async () => []),
}));

describe("FamilyLinksPanel", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("soumet une demande Parent sans exposer si le compte existe", async () => {
    render(<FamilyLinksPanel />);

    const email = screen.getByRole("textbox", {
      name: "Adresse e-mail du compte Parent",
    });
    fireEvent.change(email, { target: { value: "parent@example.test" } });
    fireEvent.submit(screen.getByRole("form", { name: "Accès Parent" }));

    expect(demanderLienParent).toHaveBeenCalledWith(
      "parent@example.test",
      "autre",
    );
    expect(
      await screen.findByText(/se connecter avec Google et réclamer le lien/i),
    ).toBeInTheDocument();
  });

  it("annonce une adresse invalide après la validation native", () => {
    render(<FamilyLinksPanel />);

    fireEvent.invalid(
      screen.getByRole("textbox", {
        name: "Adresse e-mail du compte Parent",
      }),
    );

    expect(screen.getByText(/erreur : entre une adresse e-mail valide/i))
      .toBeInTheDocument();
    expect(demanderLienParent).not.toHaveBeenCalled();
  });
});
