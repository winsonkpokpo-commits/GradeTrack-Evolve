import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { StudentNavigation, StudentTabBar } from "@/components/dashboard/student-navigation";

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

describe("StudentTabBar", () => {
  afterEach(cleanup);

  it("donne les pages du quotidien et ouvre le menu complet", () => {
    const onMore = vi.fn();
    render(<StudentTabBar currentPage="carnets" onMore={onMore} />);
    const barre = screen.getByRole("navigation", { name: "Raccourcis de l’espace élève" });

    expect(within(barre).getByRole("link", { name: "Carnets" })).toHaveAttribute("aria-current", "page");
    expect(within(barre).getByRole("link", { name: "Révisions" })).toHaveAttribute("href", "/dashboard/revisions");
    expect(within(barre).getByRole("link", { name: "Progression" })).not.toHaveAttribute("aria-current");
    fireEvent.click(within(barre).getByRole("button", { name: "Plus" }));
    expect(onMore).toHaveBeenCalledTimes(1);
  });
});
