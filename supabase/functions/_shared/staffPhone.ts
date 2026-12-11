import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { normalizePhone } from './phone.ts';

// Finding the staff account that goes with a phone number, so a supervisor (or any staff member) can sign in with it instead of their email.
// A number counts when it is on the person's profile ("My profile") or on their supervisor directory entry. If two active accounts share a
// number it matches nobody, so the number can never open the wrong person's account.

const STAFF_ROLES = ['supervisor', 'management', 'admin', 'accounts'];

export interface ProfileRow { id: string; email: string; phone: string | null; role: string; disabled: boolean | null }
export interface DirectoryRow { user_id: string; phone: string | null; active: boolean | null }
export type PhoneMatch = { status: 'one'; email: string } | { status: 'none' } | { status: 'many' };

/** Which account (if exactly one) owns this phone number, as +E.164. Pure; tested in staffPhone_test.ts. */
export function matchStaffByPhone(profiles: ProfileRow[], directory: DirectoryRow[], phone: string): PhoneMatch {
  const live = new Map(profiles.filter((p) => STAFF_ROLES.includes(p.role) && !p.disabled && p.email).map((p) => [p.id, p]));
  const owners = new Set<string>();
  for (const p of live.values()) if (normalizePhone(p.phone) === phone) owners.add(p.id);
  for (const d of directory) if (d.active !== false && live.has(d.user_id) && normalizePhone(d.phone) === phone) owners.add(d.user_id);
  if (owners.size === 0) return { status: 'none' };
  if (owners.size > 1) return { status: 'many' };
  return { status: 'one', email: live.get([...owners][0])!.email };
}

/** Looks the number up in the database. Staff are few, so the numbers are compared after being tidied rather than matched in SQL. */
export async function findStaffByPhone(admin: SupabaseClient, phone: string): Promise<PhoneMatch> {
  const { data: profiles, error } = await admin.from('profiles').select('id,email,phone,role,disabled').in('role', STAFF_ROLES);
  if (error) throw error;
  const { data: directory } = await admin.from('supervisor_directory').select('user_id,phone,active');
  return matchStaffByPhone((profiles ?? []) as ProfileRow[], (directory ?? []) as DirectoryRow[], phone);
}
