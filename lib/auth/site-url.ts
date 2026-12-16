export function getAuthSiteUrl(): URL | null {
  const vercelHost =
    process.env.VERCEL_ENV === "preview"
      ? process.env.VERCEL_URL
      : process.env.VERCEL_ENV === "production"
        ? process.env.VERCEL_PROJECT_PRODUCTION_URL
        : undefined;
  const configuredUrl = vercelHost
    ? `https://${vercelHost}`
    : process.env.NEXT_PUBLIC_SITE_URL;

  return configuredUrl ? new URL(configuredUrl) : null;
}
