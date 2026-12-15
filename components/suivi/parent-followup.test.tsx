import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ParentFollowup } from "@/components/suivi/parent-followup";

vi.mock("@/lib/api/suivi", () => ({
  fetchEnfantsSuivis: vi.fn(async () => []),
  fetchNotesEnfant: vi.fn(async () => []),
}));

describe("ParentFollowup", () => {
  afterEach(cleanup);

  it("affiche le besoin de consentement lorsqu aucun enfant nest lie", async () => {
    render(<ParentFollowup />);

    expect(
      await screen.findByRole("heading", { name: "Aucun enfant lié" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/apparaît uniquement après consentement explicite/i),
    ).toBeInTheDocument();
  });
});
