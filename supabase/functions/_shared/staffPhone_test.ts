// Run: deno test --allow-all supabase/functions/_shared/staffPhone_test.ts
import { assertEquals } from 'jsr:@std/assert@1';
import { matchStaffByPhone, type DirectoryRow, type ProfileRow } from './staffPhone.ts';

const profile = (id: string, email: string, phone: string | null, role = 'supervisor', disabled = false): ProfileRow => ({ id, email, phone, role, disabled });
const ama = profile('1', 'ama@x.com', '024 123 4567');
const kofi = profile('2', 'kofi@x.com', '');

Deno.test('a number written any usual way finds the one account that has it', () => {
  for (const typed of ['+233241234567']) assertEquals(matchStaffByPhone([ama, kofi], [], typed), { status: 'one', email: 'ama@x.com' });
  assertEquals(matchStaffByPhone([profile('1', 'ama@x.com', '0241234567')], [], '+233241234567'), { status: 'one', email: 'ama@x.com' });
  assertEquals(matchStaffByPhone([profile('1', 'ama@x.com', '+233 24 123 4567')], [], '+233241234567').status, 'one');
});

Deno.test('the supervisor directory number works when the profile has none', () => {
  const dir: DirectoryRow[] = [{ user_id: '2', phone: '0245550000', active: true }];
  assertEquals(matchStaffByPhone([ama, kofi], dir, '+233245550000'), { status: 'one', email: 'kofi@x.com' });
  assertEquals(matchStaffByPhone([ama, kofi], [{ user_id: '2', phone: '0245550000', active: false }], '+233245550000').status, 'none');
});

Deno.test('the same person on both lists is still one account', () => {
  const dir: DirectoryRow[] = [{ user_id: '1', phone: '0241234567', active: true }];
  assertEquals(matchStaffByPhone([ama], dir, '+233241234567'), { status: 'one', email: 'ama@x.com' });
});

Deno.test('a number on two accounts opens neither, and unknown numbers match nobody', () => {
  const twin = profile('3', 'twin@x.com', '0241234567');
  assertEquals(matchStaffByPhone([ama, twin], [], '+233241234567').status, 'many');
  assertEquals(matchStaffByPhone([ama], [], '+233200000000').status, 'none');
  assertEquals(matchStaffByPhone([], [], '+233241234567').status, 'none');
});

Deno.test('disabled accounts and non-staff accounts never match', () => {
  assertEquals(matchStaffByPhone([profile('1', 'a@x.com', '0241234567', 'supervisor', true)], [], '+233241234567').status, 'none');
  assertEquals(matchStaffByPhone([profile('1', 'a@x.com', '0241234567', 'passenger')], [], '+233241234567').status, 'none');
  // a disabled twin does not make a live account ambiguous
  assertEquals(matchStaffByPhone([ama, profile('9', 'old@x.com', '0241234567', 'supervisor', true)], [], '+233241234567').status, 'one');
});
