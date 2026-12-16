import { describe, expect, it } from "vitest";

import { signupErrorMessage } from "@/lib/auth/signup-errors";

describe("signupErrorMessage", () => {
  it("explains email confirmation rate limits", () => {
    expect(
      signupErrorMessage({
        code: "over_email_send_rate_limit",
        message: "Too many emails",
      }),
    ).toContain("Trop de demandes d’e-mail");
  });

  it("explains provisioning errors without exposing database details", () => {
    const message = signupErrorMessage({
      message: "Database error saving new user: duplicate utilisateur_email_key",
    });

    expect(message).toContain("La création du profil a échoué");
    expect(message).not.toContain("utilisateur_email_key");
  });

  it("uses a generic message for unrelated failures", () => {
    expect(
      signupErrorMessage({ message: "Network error" }),
    ).toBe("Impossible de créer le compte. Réessayez ou contactez le support.");
  });
});
