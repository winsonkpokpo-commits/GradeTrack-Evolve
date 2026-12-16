import { createBrowserClient } from "@supabase/ssr";

import { getSupabasePublicConfig } from "@/lib/supabase/config";
import type { Database } from "@/types/database";

/**
 * Client Supabase côté navigateur (composants client).
 * Utilise les variables publiques NEXT_PUBLIC_*.
 */
export function createClient() {
  const { url, key } = getSupabasePublicConfig();

  return createBrowserClient<Database>(url, key);
}
