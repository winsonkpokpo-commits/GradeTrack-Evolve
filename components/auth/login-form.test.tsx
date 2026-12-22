import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LoginForm } from "@/components/auth/login-form";

vi.mock("@/lib/actions/auth", () => ({ login: vi.fn() }));

describe("LoginForm", () => {
  afterEach(() => {
    cleanup();
    window.history.replaceState(null, "", "/");
  });

  it("confirme la suppression du compte au retour sur la connexion", async () => {
    window.history.replaceState(null, "", "/login?compte=supprime");
    render(<LoginForm />);

    expect((await screen.findByRole("status")).textContent).toBe("Votre compte et toutes ses données ont été supprimés.");
  });

  it("n'affiche rien sans paramètre", () => {
    window.history.replaceState(null, "", "/login");
    render(<LoginForm />);

    expect(screen.queryByRole("status")).toBeNull();
  });
});
