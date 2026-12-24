import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { PageLogin } from "@/components/auth/page-login";
import FournisseurAnglais from "@/components/langue/fournisseur-anglais";

import { ChoixLangue } from "./choix-langue";

it("propose l'autre langue, écrite dans cette langue", () => {
  const { unmount } = render(<ChoixLangue className="" />);
  expect(screen.getByRole("button", { name: "English" })).toHaveAttribute("lang", "en");
  unmount();
  render(
    <FournisseurAnglais>
      <ChoixLangue className="" />
    </FournisseurAnglais>,
  );
  expect(screen.getByRole("button", { name: "Français" })).toHaveAttribute("lang", "fr");
  expect(document.documentElement.lang).toBe("en");
});

it("affiche la page de connexion en anglais", () => {
  render(
    <FournisseurAnglais>
      <PageLogin langue="en" />
    </FournisseurAnglais>,
  );
  expect(screen.getByRole("heading", { name: "Good to see you again." })).toBeVisible();
  expect(screen.getByLabelText("Password")).toBeVisible();
  expect(screen.queryByText(/Mot de passe|Se connecter/)).toBeNull();
});
