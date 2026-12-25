import {
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { signup } from "@/lib/actions/auth";
import { SignupForm } from "@/components/auth/signup-form";

vi.mock("@/lib/actions/auth", () => ({
  signup: vi.fn(),
}));

describe("SignupForm Google signup", () => {
  afterEach(cleanup);

  it("demande de ne pas entrer de vraies données", () => {
    render(<SignupForm />);

    expect(screen.getByText("GradeTrack est un prototype")).toBeInTheDocument();
    expect(screen.getByText(/N’entrez pas de vraies données/)).toBeInTheDocument();
  });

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

  it("displays server action errors after an attempted signup", async () => {
    vi.mocked(signup).mockResolvedValueOnce({
      error: "Le service d’authentification est mal configuré.",
    });

    const { container } = render(<SignupForm />);
    fireEvent.submit(container.querySelector("form")!);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Le service d’authentification est mal configuré.",
    );
  });

  it("demande l'âge ou l'accord d'un parent, aussi avec Google", () => {
    render(<SignupForm />);
    const accord = screen.getByRole("checkbox", { name: /au moins 16 ans, ou un parent/ });
    const google = screen.getByRole("link", { name: "Créer un compte élève avec Google" });
    expect(accord).toBeRequired();
    expect(fireEvent.click(google)).toBe(false);
    fireEvent.click(accord);
    google.addEventListener("click", (event) => event.preventDefault());
    const clic = vi.spyOn(HTMLInputElement.prototype, "reportValidity");
    fireEvent.click(google);
    expect(clic).toHaveReturnedWith(true);
  });
});
