import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MonNom } from "@/components/compte/mon-nom";

const mocks = vi.hoisted(() => ({ refresh: vi.fn(), update: vi.fn(), eq: vi.fn(), select: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ from: () => ({ update: mocks.update }) }) }));

describe("MonNom", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.update.mockReturnValue({ eq: mocks.eq });
    mocks.eq.mockReturnValue({ select: mocks.select });
    mocks.select.mockResolvedValue({ data: [{ id: "u1" }], error: null });
  });

  it("remet le prénom et le nom dans l'ordre", async () => {
    render(<MonNom id="u1" nom="Afi" prenom="Dossou" />);
    fireEvent.click(screen.getByRole("button", { name: "Inverser prénom et nom" }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

    expect((await screen.findByRole("status")).textContent).toBe("C’est enregistré, Afi.");
    expect(mocks.update).toHaveBeenCalledWith({ prenom: "Afi", nom: "Dossou" });
    expect(mocks.eq).toHaveBeenCalledWith("id", "u1");
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });

  it("dit quand rien n'a été enregistré", async () => {
    mocks.select.mockResolvedValue({ data: [], error: null });
    render(<MonNom id="u1" nom="Dossou" prenom="Afi" />);
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect((await screen.findByRole("alert")).textContent).toContain("n’a pas été enregistré");
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
