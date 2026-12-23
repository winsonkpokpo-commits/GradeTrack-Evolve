import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { AfficheClasse } from "@/components/school/affiche-classe";
import { lienClasse, lireCodeClasse } from "@/lib/ecole/lien-classe";

afterEach(cleanup);

it("ouvre une affiche avec le QR code et le code à saisir", () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const imprimer = vi.spyOn(window, "print").mockImplementation(() => undefined);
  render(<AfficheClasse code="ABCD2345" classeNom="6e A" etablissementNom="CEG Test" className="" />);
  fireEvent.click(screen.getByRole("button", { name: "Afficher le QR code" }));
  expect(screen.getByRole("dialog", { name: "Rejoindre la classe 6e A" })).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "QR code pour rejoindre la classe 6e A" })).toBeInTheDocument();
  expect(screen.getByText("ABCD-2345")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Imprimer" }));
  expect(imprimer).toHaveBeenCalledOnce();
});

it("n’accepte dans un lien que la forme d’un code de classe", () => {
  expect(lireCodeClasse("abcd-2345")).toBe("ABCD2345");
  for (const faux of [null, undefined, "", "ABCD234", "ABCD23456", "ABCD2340", "//evil.example", ["ABCD2345"]]) {
    expect(lireCodeClasse(faux)).toBeNull();
  }
  expect(new URL(lienClasse("https://exemple.test", "ABCD2345")).searchParams.has("code")).toBe(false);
});
