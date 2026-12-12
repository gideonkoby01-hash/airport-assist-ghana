import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

// A random reference, AAG-YYMMDD-XXXX, from the crypto source (no easily confused characters). Only a fallback now.
export function randomReference(): string {
  const d = new Date();
  const ymd = `${String(d.getUTCFullYear()).slice(-2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return `AAG-${ymd}-${Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')}`;
}

/** True for a reference the daily counter makes: AAG-YYMMDD-001. */
export const isCountedReference = (r: unknown) => /^AAG-\d{6}-\d{3,}$/.test(String(r ?? ''));

/**
 * The next booking reference: AAG-YYMMDD-001, AAG-YYMMDD-002, ... counting up through the day.
 * If the database cannot give one (for example the update that adds the counter has not been run yet), a random-ending
 * reference is used instead, so a booking is never refused because of it.
 */
export async function makeReference(admin: Pick<SupabaseClient, 'rpc'>): Promise<string> {
  try {
    const { data, error } = await admin.rpc('next_booking_reference');
    if (!error && isCountedReference(data)) return data as string;
    if (error) console.error('makeReference: counter unavailable, using a random reference:', error.message);
  } catch (e) {
    console.error('makeReference: counter failed, using a random reference:', e instanceof Error ? e.message : e);
  }
  return randomReference();
}
