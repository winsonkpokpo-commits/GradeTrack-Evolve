import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SchoolConsentPanel } from "@/components/school/school-consent-panel";
import {
  accepterInvitationScolaire,
  annulerInvitationScolaire,
  creerInvitationScolaire,
  fetchClassesScolairesGerees,
  fetchInvitationsScolaires,
} from "@/lib/api/ecole";

vi.mock("@/lib/api/ecole", () => ({
  accepterInvitationScolaire: vi.fn(),
  annulerInvitationScolaire: vi.fn(),
  creerInvitationScolaire: vi.fn(),
  fetchClassesScolairesGerees: vi.fn(),
  fetchInvitationsScolaires: vi.fn(),
}));

const classe = {
  id: "classe-1",
  etablissement_id: "etablissement-1",
  etablissement_nom: "Collège A",
  nom: "3ème A",
  niveau: "3ème",
  annee_scolaire: "2025-2026",
};

const invitation = {
  id: "invitation-1",
  etablissement_id: "etablissement-1",
  etablissement_nom: "Collège A",
  classe_id: "classe-1",
  classe_nom: "3ème A",
  email_invite: "eleve@example.test",
  statut: "en_attente",
  expire_le: "2030-01-01T00:00:00Z",
  created_at: "2029-12-01T00:00:00Z",
};

describe("SchoolConsentPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchInvitationsScolaires).mockResolvedValue([]);
    vi.mocked(fetchClassesScolairesGerees).mockResolvedValue([classe]);
  });

  it("affiche le contexte et accepte une invitation côté élève", async () => {
    vi.mocked(fetchInvitationsScolaires).mockResolvedValue([invitation]);
    vi.mocked(accepterInvitationScolaire).mockResolvedValue();

    render(<SchoolConsentPanel mode="eleve" />);

    expect(await screen.findByText("Collège A — 3ème A")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accepter l’invitation" }));

    await waitFor(() => {
      expect(accepterInvitationScolaire).toHaveBeenCalledWith("invitation-1");
    });
  });

  it("crée une invitation dans une classe gérée", async () => {
    vi.mocked(creerInvitationScolaire).mockResolvedValue();

    render(<SchoolConsentPanel mode="personnel" />);

    await screen.findByRole("option", {
      name: "Collège A — 3ème A (3ème, 2025-2026)",
    });
    fireEvent.change(screen.getByLabelText("Classe"), {
      target: { value: "classe-1" },
    });
    fireEvent.change(screen.getByLabelText("Adresse e-mail de l’élève"), {
      target: { value: "eleve@example.test" },
    });
    fireEvent.submit(screen.getByRole("form", { name: "Inviter un élève" }));

    await waitFor(() => {
      expect(creerInvitationScolaire).toHaveBeenCalledWith(
        expect.objectContaining({
          classe_id: "classe-1",
          email_invite: "eleve@example.test",
        }),
      );
    });
  });

  it("demande une confirmation avant d’annuler une invitation", async () => {
    const showModalDescriptor = Object.getOwnPropertyDescriptor(
      HTMLDialogElement.prototype,
      "showModal",
    );
    const closeDescriptor = Object.getOwnPropertyDescriptor(
      HTMLDialogElement.prototype,
      "close",
    );
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.setAttribute("open", "");
      },
    });
    Object.defineProperty(HTMLDialogElement.prototype, "close", {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.removeAttribute("open");
        this.dispatchEvent(new Event("close"));
      },
    });

    try {
      vi.mocked(fetchInvitationsScolaires).mockResolvedValue([invitation]);
      vi.mocked(annulerInvitationScolaire).mockResolvedValue();
      render(<SchoolConsentPanel mode="personnel" />);

      fireEvent.click(
        await screen.findByRole("button", {
          name: "Annuler l’invitation pour eleve@example.test, classe 3ème A",
        }),
      );
      expect(
        screen.getByRole("dialog", { name: "Annuler cette invitation ?" }),
      ).toBeTruthy();
      fireEvent.click(
        screen.getByRole("button", { name: "Confirmer l’annulation" }),
      );

      await waitFor(() => {
        expect(annulerInvitationScolaire).toHaveBeenCalledWith("invitation-1");
      });
    } finally {
      if (showModalDescriptor) {
        Object.defineProperty(
          HTMLDialogElement.prototype,
          "showModal",
          showModalDescriptor,
        );
      } else {
        delete (HTMLDialogElement.prototype as { showModal?: unknown }).showModal;
      }
      if (closeDescriptor) {
        Object.defineProperty(
          HTMLDialogElement.prototype,
          "close",
          closeDescriptor,
        );
      } else {
        delete (HTMLDialogElement.prototype as { close?: unknown }).close;
      }
    }
  });
});
