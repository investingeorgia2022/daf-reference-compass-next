/**
 * Checks whether browser/SSR Supabase credentials are configured before touching
 * the generated `@/integrations/supabase/client` proxy (which logs an error and
 * throws when accessed without env vars).
 */
export function hasBrowserSupabaseConfig(): boolean {
  const url =
    (typeof import.meta !== 'undefined' && import.meta.env?.['VITE_SUPABASE_URL']) ||
    (typeof process !== 'undefined' && process.env?.['SUPABASE_URL']);
  const key =
    (typeof import.meta !== 'undefined' && import.meta.env?.['VITE_SUPABASE_PUBLISHABLE_KEY']) ||
    (typeof process !== 'undefined' && process.env?.['SUPABASE_PUBLISHABLE_KEY']);
  return Boolean(url && key);
}
