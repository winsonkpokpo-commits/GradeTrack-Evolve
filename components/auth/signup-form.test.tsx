import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SignupForm } from "@/components/auth/signup-form";

vi.mock("@/lib/actions/auth", () => ({
  signup: vi.fn(),
}));

describe("SignupForm Google signup", () => {
  afterEach(cleanup);

  it("offers Google signup for students", () => {
    render(<SignupForm />);

    expect(
      screen.getByRole("link", { name: "Créer un compte élève avec Google" }),
    ).toHaveAttribute("href", "/auth/google?type_compte=eleve");
  });

  it("offers Google signup for school administrators", () => {
    render(<SignupForm />);

    fireEvent.click(
      screen.getByRole("radio", { name: /Administration d’établissement/ }),
    );

    expect(
      screen.getByRole("link", {
        name: "Créer un compte administrateur avec Google",
      }),
    ).toHaveAttribute(
      "href",
      "/auth/google?type_compte=admin_etablissement",
    );
  });
});
