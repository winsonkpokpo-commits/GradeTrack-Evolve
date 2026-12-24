import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Espaces } from "./espaces";
import { Questions } from "./questions";

describe("Page d'accueil publique", () => {
  it("annonce l'espace étudiant sans le proposer encore", () => {
    render(<Espaces />);
    fireEvent.click(screen.getByRole("tab", { name: /Étudiant.*À venir/ }));
    expect(screen.getByRole("heading", { name: "L’université arrive" })).toBeVisible();
    expect(screen.getByText(/est à venir/)).toBeInTheDocument();
  });

  it("dit qu'Eureka est une IA et ce qu'elle reçoit", () => {
    render(<Questions />);
    expect(screen.getByText(/Eureka est l’IA de GradeTrack/)).toBeInTheDocument();
    expect(screen.getByText(/Jamais votre nom, votre adresse e-mail ni vos notes/)).toBeInTheDocument();
  });
});
