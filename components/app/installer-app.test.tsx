import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { InstallerApp } from "@/components/app/installer-app";
import { scriptInstallation } from "@/lib/app/script-installation";

const agent = (valeur: string) => vi.spyOn(navigator, "userAgent", "get").mockReturnValue(valeur);
const bouton = () => screen.queryByRole("button", { name: /Installer l’application/ });

function inviter() {
  const prompt = vi.fn(() => Promise.resolve());
  const evenement = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
    prompt,
    userChoice: Promise.resolve({ outcome: "accepted" }),
  });
  act(() => void window.dispatchEvent(evenement));
  return { prompt, evenement };
}

let pret = false;
beforeEach(() => {
  // Le script de la page, tel qu'il est servi.
  if (!pret) new Function(scriptInstallation(false))();
  pret = true;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.invitationInstallation = undefined;
});

it("propose l'installation quand le navigateur l'accepte, une seule fois", async () => {
  agent("Mozilla/5.0 (Linux; Android 14) Chrome/140");
  render(<InstallerApp />);
  expect(bouton()).toBeNull();
  const { prompt, evenement } = inviter();
  expect(evenement.defaultPrevented).toBe(true);
  fireEvent.click(bouton()!);
  await vi.waitFor(() => expect(bouton()).toBeNull());
  expect(prompt).toHaveBeenCalledOnce();
});

it("montre les deux gestes sur iPhone", () => {
  agent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1");
  render(<InstallerApp />);
  expect(screen.queryByText("Partager")).toBeNull();
  fireEvent.click(bouton()!);
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  expect(bouton()!.getAttribute("aria-expanded")).toBe("true");
});

it("disparaît dans l'application installée", () => {
  agent("Mozilla/5.0 (iPhone) Safari/604.1");
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  render(<InstallerApp />);
  expect(bouton()).toBeNull();
});
