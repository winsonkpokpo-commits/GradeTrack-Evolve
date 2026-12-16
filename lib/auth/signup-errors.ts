type SignupError = {
  code?: string;
  message: string;
};

export function signupErrorMessage(error: SignupError): string {
  const message = error.message.toLowerCase();

  if (
    error.code === "over_email_send_rate_limit" ||
    message.includes("email rate limit") ||
    message.includes("rate limit exceeded")
  ) {
    return "Trop de demandes d’e-mail de confirmation. Attendez un peu avant de réessayer.";
  }

  if (
    error.code === "unexpected_failure" ||
    message.includes("database error saving new user") ||
    message.includes("utilisateur_email_key")
  ) {
    return "La création du profil a échoué. Si vous avez déjà un compte avec cette adresse, connectez-vous ; sinon, réessayez plus tard ou contactez le support.";
  }

  return "Impossible de créer le compte. Réessayez ou contactez le support.";
}
