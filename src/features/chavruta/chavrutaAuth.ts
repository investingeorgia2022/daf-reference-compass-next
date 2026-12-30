import { supabase } from '@/integrations/supabase/client';

/**
 * Returns the current signed-in Supabase access token for optional Chavruta
 * administrator verification. Guests remain able to join rooms without auth.
 */
export async function getChavrutaOptionalAuthHeaders(): Promise<Record<string, string>> {
  try {
    const { data, error } = await supabase.auth.getSession();
    const token = !error ? data.session?.access_token?.trim() : '';
    return token ? { authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}
