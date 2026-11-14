import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { StudentNavigation } from "@/components/dashboard/student-navigation";

describe("StudentNavigation", () => {
  afterEach(cleanup);

  it("permet de passer des notes à la progression et indique la page active", () => {
    render(<StudentNavigation currentPage="notes" />);

    expect(
      screen.getByRole("link", { name: "Ma progression" }),
    ).toHaveAttribute("href", "/dashboard");
    expect(
      screen.getByRole("link", { name: "Mes notes" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("propose l'accès à la planification et indique sa page active", () => {
    render(<StudentNavigation currentPage="planification" />);
    const navigation = screen.getByRole("navigation", {
      name: "Navigation de l’espace élève",
    });

    expect(
      within(navigation).getByRole("link", { name: "Planification" }),
    ).toHaveAttribute("href", "/dashboard/planification");
    expect(
      within(navigation).getByRole("link", { name: "Planification" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("propose les ressources extrascolaires dans la navigation", () => {
    render(<StudentNavigation currentPage="ressources" />);
    const navigation = screen.getByRole("navigation", {
      name: "Navigation de l’espace élève",
    });

    expect(
      within(navigation).getByRole("link", { name: "Ressources" }),
    ).toHaveAttribute("href", "/dashboard/ressources");
    expect(
      within(navigation).getByRole("link", { name: "Ressources" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("propose l’espace scolaire et indique sa page active", () => {
    render(<StudentNavigation currentPage="school" />);
    const navigation = screen.getByRole("navigation", {
      name: "Navigation de l’espace élève",
    });

    expect(
      within(navigation).getByRole("link", { name: "Mon école" }),
    ).toHaveAttribute("href", "/ecole");
    expect(
      within(navigation).getByRole("link", { name: "Mon école" }),
    ).toHaveAttribute("aria-current", "page");
  });
});
