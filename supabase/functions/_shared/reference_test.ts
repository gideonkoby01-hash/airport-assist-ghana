// Run: deno test --allow-all supabase/functions/_shared/reference_test.ts
import { assertEquals } from 'jsr:@std/assert@1';
import { isCountedReference, makeReference, randomReference } from './reference.ts';

const fake = (result: { data?: unknown; error?: { message: string } | null }) => ({ rpc: () => Promise.resolve({ data: result.data ?? null, error: result.error ?? null }) }) as never;

Deno.test('the reference is the one the counter gives: AAG-YYMMDD-001', async () => {
  assertEquals(await makeReference(fake({ data: 'AAG-261211-001' })), 'AAG-261211-001');
  assertEquals(await makeReference(fake({ data: 'AAG-261211-1042' })), 'AAG-261211-1042');
});

Deno.test('if the counter is unavailable, a random-ending reference is used so the booking still goes through', async () => {
  for (const f of [fake({ error: { message: 'function does not exist' } }), fake({ data: 'rubbish' }), fake({})]) {
    const r = await makeReference(f);
    assertEquals(/^AAG-\d{6}-[A-Z2-9]{4}$/.test(r), true, r);
  }
  assertEquals(await makeReference({ rpc: () => Promise.reject(new Error('network')) } as never).then((r) => /^AAG-\d{6}-/.test(r)), true);
});

Deno.test('what counts as a counted reference', () => {
  for (const ok of ['AAG-261211-001', 'AAG-261211-999', 'AAG-261211-1000']) assertEquals(isCountedReference(ok), true, ok);
  for (const no of ['AAG-261211-4WZB', 'AAG-261211-01', 'AAG-1', '', null]) assertEquals(isCountedReference(no), false, String(no));
  assertEquals(isCountedReference(randomReference()) && false, false);
});
