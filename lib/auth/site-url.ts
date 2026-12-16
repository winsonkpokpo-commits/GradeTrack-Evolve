export function getAuthSiteUrl(): URL | null {
  const previewHost =
    process.env.VERCEL_ENV === "preview" ? process.env.VERCEL_URL : undefined;
  const configuredUrl = previewHost
    ? `https://${previewHost}`
    : process.env.NEXT_PUBLIC_SITE_URL;

  return configuredUrl ? new URL(configuredUrl) : null;
}
