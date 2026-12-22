import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { SuppressionCompte } from "@/components/compte/suppression-compte";
import { supprimerMonCompte } from "@/lib/api/compte";

vi.mock("@/lib/api/compte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/compte")>()),
  supprimerMonCompte: vi.fn(),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));

const descripteurs = {
  showModal: Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal"),
  close: Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close"),
};

describe("SuppressionCompte", () => {
  beforeAll(() => {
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
      },
    });
  });
  afterAll(() => {
    for (const [nom, descripteur] of Object.entries(descripteurs)) {
      if (descripteur) Object.defineProperty(HTMLDialogElement.prototype, nom, descripteur);
    }
  });
  afterEach(cleanup);
  beforeEach(() => vi.clearAllMocks());

  function ouvrir() {
    fireEvent.click(screen.getByRole("button", { name: "Supprimer mon compte…" }));
    return screen.getByRole("dialog", { name: "Supprimer définitivement votre compte ?" });
  }

  it("liste ce qui sera supprimé selon le rôle", () => {
    const { unmount } = render(<SuppressionCompte role="eleve" />);
    expect(screen.getByText("vos notes, y compris celles saisies par vos professeurs ;")).toBeTruthy();
    unmount();
    render(<SuppressionCompte role="parent" />);
    expect(screen.getByText("vos liens de suivi avec vos enfants ;")).toBeTruthy();
    expect(screen.queryByText(/vos notes/)).toBeNull();
  });

  it("refuse une confirmation inexacte sans appeler l'API", () => {
    render(<SuppressionCompte role="eleve" apresSuppression={vi.fn()} />);
    const dialogue = ouvrir();
    expect(dialogue.hasAttribute("open")).toBe(true);
    const champ = screen.getByLabelText("Pour confirmer, tapez SUPPRIMER");
    expect(champ.getAttribute("aria-invalid")).toBe("false");

    fireEvent.change(champ, { target: { value: "supprimer" } });
    fireEvent.click(screen.getByRole("button", { name: "Supprimer définitivement" }));

    expect(champ.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText(/tapez exactement SUPPRIMER/)).toBeTruthy();
    expect(document.activeElement).toBe(champ);
    expect(supprimerMonCompte).not.toHaveBeenCalled();
  });

  it("supprime le compte puis quitte la session", async () => {
    vi.mocked(supprimerMonCompte).mockResolvedValue(undefined);
    const apresSuppression = vi.fn();
    render(<SuppressionCompte role="eleve" apresSuppression={apresSuppression} />);
    ouvrir();

    fireEvent.change(screen.getByLabelText("Pour confirmer, tapez SUPPRIMER"), { target: { value: " SUPPRIMER " } });
    fireEvent.click(screen.getByRole("button", { name: "Supprimer définitivement" }));

    await vi.waitFor(() => expect(apresSuppression).toHaveBeenCalledTimes(1));
    expect(supprimerMonCompte).toHaveBeenCalledWith("SUPPRIMER");
  });

  it("affiche l'erreur de l'API et garde le compte", async () => {
    vi.mocked(supprimerMonCompte).mockRejectedValue(new Error("Les comptes professeur se suppriment par l'établissement."));
    const apresSuppression = vi.fn();
    render(<SuppressionCompte role="eleve" apresSuppression={apresSuppression} />);
    ouvrir();

    fireEvent.change(screen.getByLabelText("Pour confirmer, tapez SUPPRIMER"), { target: { value: "SUPPRIMER" } });
    fireEvent.click(screen.getByRole("button", { name: "Supprimer définitivement" }));

    expect((await screen.findByRole("alert")).textContent).toContain("par l'établissement");
    expect(apresSuppression).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Supprimer définitivement" }).hasAttribute("disabled")).toBe(false);
  });

  it("Annuler ferme la fenêtre", () => {
    render(<SuppressionCompte role="parent" />);
    const dialogue = ouvrir();
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(dialogue.hasAttribute("open")).toBe(false);
  });
});
