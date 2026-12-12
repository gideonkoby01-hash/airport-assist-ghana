import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

// A random reference, AAG-XXXXXX, from the crypto source (no easily confused characters). Only a fallback now.
// It always starts with a letter, so it can never look like (or clash with) a counted reference such as AAG-001.
export function randomReference(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const alphabet = letters + '23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `AAG-${Array.from(bytes, (b, i) => (i === 0 ? letters : alphabet)[b % (i === 0 ? letters : alphabet).length]).join('')}`;
}

/** True for a reference the counter makes: AAG-001, AAG-002, ... AAG-1000. */
export const isCountedReference = (r: unknown) => /^AAG-\d{3,}$/.test(String(r ?? ''));

/**
 * The next booking reference: AAG-001, AAG-002, ... counting up for ever (the date is already on the receipt, so it is not part of the number).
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
