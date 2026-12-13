// Run: deno test --allow-all supabase/functions/_shared/sms_test.ts
import { assertEquals } from 'jsr:@std/assert@1';
import { parseHubtelReply, sendViaHubtel, getHubtelMessage, senderProblem, smsConfirmed, smsNumber, smsStatus, smsSupervisorAssigned } from './sms.ts';
import { SETTING_BY_KEY, SECRET_BY_NAME, validateSetting, validateTogether } from './settingsRegistry.ts';

const booking = { reference: 'AAG-1234', airline: 'BA', flight_number: '078', flight_date: '2026-12-01', scheduled_flight_time: '10:30', outstanding_balance: 100 };

Deno.test('numbers are sent the way Hubtel wants them: country code, no plus', () => {
  for (const t of ['0241234567', '024 123 4567', '+233241234567', '233241234567']) assertEquals(smsNumber(t), '233241234567', t);
  assertEquals(smsNumber('+447911123456'), '447911123456');
  for (const t of ['', 'ama@example.com', 'call me', '123', null, undefined]) assertEquals(smsNumber(t), null, String(t));
});

Deno.test('sender names: up to 11 letters or numbers', () => {
  assertEquals(senderProblem('AirportAsst'), null);
  assertEquals(senderProblem(''), 'Enter the sender name first (Admin > Settings > Text messages).');
  for (const bad of ['Airport Assist', 'TwelveLetters', 'Air-port']) assertEquals(senderProblem(bad)?.startsWith('The sender name'), true, bad);
});

Deno.test('the texts say what happened, in plain letters', () => {
  const withService = { ...booking, package_name: 'Porter Service Only' };
  assertEquals(smsConfirmed(withService, 'Airport Assist Ghana'), 'Airport Assist Ghana: Porter Service Only confirmed. Ref AAG-1234, BA 078 on 2026-12-01 10:30. Pay at the airport.');
  assertEquals(smsConfirmed(withService, 'AAG', 'https://x.example/pay?r=1'), 'AAG: Porter Service Only confirmed. Ref AAG-1234, BA 078 on 2026-12-01 10:30. Pay online: https://x.example/pay?r=1');
  assertEquals(smsConfirmed({ ...withService, outstanding_balance: 0 }, 'AAG'), 'AAG: Porter Service Only confirmed. Ref AAG-1234, BA 078 on 2026-12-01 10:30.');
  assertEquals(smsConfirmed({ reference: 'R1' }, 'AAG'), 'AAG: booking confirmed. Ref R1.');
  assertEquals(smsSupervisorAssigned(booking, 'AAG', 'Doreen  Mensah', '0240000000'), 'AAG: Doreen Mensah will meet you for booking AAG-1234. Call 0240000000.');
  assertEquals(smsSupervisorAssigned(booking, 'AAG', '', ''), 'AAG: Your supervisor will meet you for booking AAG-1234.');
  assertEquals(smsStatus('in_progress', booking, 'AAG'), 'AAG: your service for AAG-1234 has started. Your supervisor is with you.');
  assertEquals(smsStatus('assigned', booking, 'AAG'), null);
  for (const s of ['in_progress', 'completed', 'cancelled', 'no_show']) assertEquals(/^[\x20-\x7e]+$/.test(smsStatus(s, booking, 'AAG')!), true, s);
});

Deno.test('Hubtel replies are understood whatever the capital letters', () => {
  assertEquals(parseHubtelReply(200, '{"rate":1,"messageId":"abc","status":0,"networkId":"62002"}'), { ok: true, message: 'Accepted by Hubtel', messageId: 'abc' });
  assertEquals(parseHubtelReply(200, '{"Status":0,"MessageId":"xyz"}'), { ok: true, message: 'Accepted by Hubtel', messageId: 'xyz' });
  assertEquals(parseHubtelReply(201, '{}').ok, true);
  assertEquals(parseHubtelReply(401, 'nope').message.includes('client ID and secret'), true);
  assertEquals(parseHubtelReply(403, '').ok, false);
  assertEquals(parseHubtelReply(402, '{}').message.includes('too little credit'), true);
  assertEquals(parseHubtelReply(400, '{"Message":"Insufficient balance"}').message.includes('too little credit'), true);
  const bad = parseHubtelReply(400, '{"status":4,"message":"Invalid sender"}');
  assertEquals([bad.ok, bad.message], [false, 'Hubtel did not send the text (400, status 4): Invalid sender']);
  assertEquals(parseHubtelReply(200, '{"status":1,"message":"Rejected"}').ok, false, 'a 200 with a non-zero status is a failure');
  assertEquals(parseHubtelReply(500, '<html>oops</html>').ok, false);
});

Deno.test('a send posts JSON with the client ID and secret as Basic auth', async () => {
  const seen: { url: string; init?: RequestInit }[] = [];
  const fakeFetch = ((url: string, init?: RequestInit) => { seen.push({ url, init }); return Promise.resolve(new Response('{"status":0,"messageId":"m1"}', { status: 200 })); }) as typeof fetch;
  const r = await sendViaHubtel({ clientId: 'id', clientSecret: 'sec', from: 'AAG' }, { to: '233241234567', content: 'Hello', reference: 'ref-1' }, fakeFetch);
  assertEquals(r.ok, true);
  assertEquals(seen.length, 1);
  assertEquals(seen[0].init?.method, 'POST');
  assertEquals(seen[0].url, 'https://sms.hubtel.com/v1/messages/send');
  assertEquals((seen[0].init?.headers as Record<string, string>).Authorization, `Basic ${btoa('id:sec')}`);
  assertEquals(JSON.parse(String(seen[0].init?.body)), { From: 'AAG', To: '233241234567', Content: 'Hello' });
});

Deno.test('the keys are never put in the address, even when Hubtel does not know the POST', async () => {
  const seen: string[] = [];
  const fakeFetch = ((url: string, init?: RequestInit) => { seen.push(`${init?.method ?? 'GET'} ${url}`); return Promise.resolve(new Response('', { status: 404 })); }) as typeof fetch;
  const r = await sendViaHubtel({ clientId: 'id', clientSecret: 'sec', from: 'AAG' }, { to: '233241234567', content: 'Hi there' }, fakeFetch);
  assertEquals(r.ok, false);
  assertEquals(seen, ['POST https://sms.hubtel.com/v1/messages/send']);
});

Deno.test('reading a message back from Hubtel: delivered, not found, bad keys, odd ids', async () => {
  const reply = (status: number, body: string) => ((url: string, init?: RequestInit) => {
    assertEquals(init?.method ?? 'GET', 'GET');
    assertEquals((init?.headers as Record<string, string>).Authorization, `Basic ${btoa('id:sec')}`);
    assertEquals(url, 'https://sms.hubtel.com/v1/messages/fab43849-6c5b-4334-a88b-d06520b1ace8');
    return Promise.resolve(new Response(body, { status }));
  }) as typeof fetch;
  const id = 'fab43849-6c5b-4334-a88b-d06520b1ace8';
  const ok = await getHubtelMessage({ clientId: 'id', clientSecret: 'sec' }, id, reply(200, '{"messageId":"fab43849-6c5b-4334-a88b-d06520b1ace8","status":"Delivered","to":"233241234567"}'));
  assertEquals([ok.ok, ok.delivery], [true, 'Delivered']);
  assertEquals((await getHubtelMessage({ clientId: 'id', clientSecret: 'sec' }, id, reply(404, '{}'))).message, 'Hubtel has no message with that id.');
  assertEquals((await getHubtelMessage({ clientId: 'id', clientSecret: 'sec' }, id, reply(401, '{}'))).ok, false);
  assertEquals((await getHubtelMessage({ clientId: 'id', clientSecret: 'sec' }, '../../x?y=1', reply(200, '{}'))).httpStatus, 0);
});

Deno.test('text message settings: off by default, a sender name is checked, and it is needed to switch on', () => {
  assertEquals(SETTING_BY_KEY.get('sms_enabled')?.default, 'false');
  const sender = SETTING_BY_KEY.get('sms_sender_id')!;
  assertEquals(validateSetting(sender, 'AirportAsst'), { ok: true, value: 'AirportAsst' });
  assertEquals(validateSetting(sender, ''), { ok: true, value: '' });
  assertEquals(validateSetting(sender, 'Airport Assist').ok, false);
  assertEquals(validateSetting(sender, 'WayTooLongName').ok, false);
  assertEquals(validateTogether({ sms_enabled: 'true', sms_sender_id: '' }), 'Enter the sender name before switching text messages on.');
  assertEquals(validateTogether({ sms_enabled: 'true', sms_sender_id: 'AAG' }), null);
  assertEquals(SECRET_BY_NAME.get('HUBTEL_CLIENT_ID')?.group, 'sms');
  assertEquals(SECRET_BY_NAME.get('HUBTEL_CLIENT_SECRET')?.group, 'sms');
});

// ---- who is texted what: a small in-memory stand-in for the database, with text messages on and no Hubtel keys saved ----
import { clearConfigCache } from './config.ts';
import { companyLtd, smsBookingPassenger, smsDate, smsPaymentReceipt, smsPorter, smsPorterJobDone } from './sms.ts';

function fakeDb({ smsOn = true, porterTexts = true, porters = [] as Record<string, any>[] } = {}) {
  const sent: Record<string, any>[] = [];
  const db: any = {
    sent,
    from: (table: string) => {
      if (table === 'app_settings') return { select: () => Promise.resolve({ data: smsOn ? [{ key: 'sms_enabled', value: 'true' }, { key: 'sms_sender_id', value: 'AirportAsst' }, { key: 'sms_porter_commission', value: String(porterTexts) }] : [], error: null }) };
      if (table === 'app_secrets') return { select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: null }) }) }) };
      if (table === 'porters') {
        return {
          select: () => ({
            eq: (col: string, val: unknown) => {
              if (col === 'id') return { maybeSingle: () => Promise.resolve({ data: porters.find((p) => p.id === val) ?? null }) };
              return { ilike: (_c: string, name: string) => Promise.resolve({ data: porters.filter((p) => p.active && p.full_name.toLowerCase() === name.toLowerCase()), error: null }) };
            },
          }),
        };
      }
      if (table === 'sms_deliveries') {
        return {
          insert: (row: Record<string, any>) => { sent.push({ ...row }); return { select: () => ({ single: () => Promise.resolve({ data: { id: `row${sent.length}` }, error: null }) }) }; },
          update: () => ({ eq: () => Promise.resolve({ error: null }) }),
        };
      }
      throw new Error('unexpected table ' + table);
    },
  };
  return db;
}
const done = { reference: 'AAG-77', outstanding_balance: 0 };

Deno.test('the texts for a receipt and a finished job', () => {
  // The wording the business asked for, in its exact order.
  assertEquals(
    smsPaymentReceipt({ reference: 'AAG-003', package_name: 'Porter Service', created_date: '2026-12-13T09:30:00Z' }, 'Airport Assist Ghana', 100, 'cash'),
    'Cash payment of GHS 100 received by Airport Assist Ghana Ltd. Your booking AAG-003 was made on 13/12/26, for Porter Service. Thank you for using our services.',
  );
  assertEquals(
    smsPaymentReceipt({ reference: 'AAG-1000', package_name: 'Full Departure Assist', created_date: '2026-01-05T23:59:00Z' }, 'Airport Assist Ghana Ltd', 850.5, 'mobile_money'),
    'Mobile money payment of GHS 850.50 received by Airport Assist Ghana Ltd. Your booking AAG-1000 was made on 05/01/26, for Full Departure Assist. Thank you for using our services.',
  );
  assertEquals(smsDate('2026-12-13T00:10:00Z'), '13/12/26');
  assertEquals(companyLtd('Airport Assist Ghana Limited'), 'Airport Assist Ghana Limited');
  assertEquals(smsPorterJobDone(done, 'AAG', { passengers_handled: 2, commission: 60 }), 'AAG: job AAG-77 is done. You handled 2 passengers. You earned GHS 60.00. Thank you.');
  assertEquals(smsPorterJobDone(done, 'AAG', { passengers_handled: 1, commission: 30 }), 'AAG: job AAG-77 is done. You handled 1 passenger. You earned GHS 30.00. Thank you.');
  assertEquals(smsPorterJobDone(done, 'AAG', {}), 'AAG: job AAG-77 is done. Thank you.');
});

Deno.test('a porter is texted on the register number, a name-only entry only when it matches one porter', async () => {
  clearConfigCache();
  const db = fakeDb({ porters: [
    { id: 'p1', full_name: 'Kofi Mensah', phone_number: '0241111111', active: true },
    { id: 'p2', full_name: 'Ama Boateng', phone_number: '0242222222', active: true },
    { id: 'p3', full_name: 'Twin', phone_number: '0243333333', active: true },
    { id: 'p4', full_name: 'twin', phone_number: '0244444444', active: true },
  ] });
  const build = (c: string) => smsPorterJobDone(done, c, { passengers_handled: 2, commission: 60 });
  await smsPorter(db, { porter_id: 'p1', porter_name: 'Kofi Mensah' }, { eventKey: 'k1', relatedEntityId: 'b1', build });
  assertEquals(db.sent.length, 1);
  assertEquals([db.sent[0].to_phone, db.sent[0].body.includes('job AAG-77 is done. You handled 2 passengers. You earned GHS 60.00')], ['233241111111', true]);
  await smsPorter(db, { porter_name: 'ama boateng' }, { eventKey: 'k2', build });
  assertEquals(db.sent[1].to_phone, '233242222222');
  const ambiguous = await smsPorter(db, { porter_name: 'Twin' }, { eventKey: 'k3', build });
  assertEquals([ambiguous.status, ambiguous.reason, db.sent.length], ['skipped', 'no_phone', 2]);
  const unknown = await smsPorter(db, { porter_id: 'nobody' }, { eventKey: 'k4', build });
  assertEquals([unknown.reason, db.sent.length], ['no_phone', 2]);
});

Deno.test('nobody is texted while text messages are off, and a customer with only an email is not texted at all', async () => {
  clearConfigCache();
  const off = fakeDb({ smsOn: false, porters: [{ id: 'p1', full_name: 'Kofi', phone_number: '0241111111', active: true }] });
  assertEquals((await smsPorter(off, { porter_id: 'p1' }, { eventKey: 'k', build: () => 'x' })).reason, 'sms_off');
  assertEquals((await smsBookingPassenger(off, { id: 'b', contact: '0241234567' }, { eventKey: 'k', build: () => 'x' })).reason, 'sms_off');
  assertEquals(off.sent.length, 0);

  clearConfigCache();
  const on = fakeDb();
  const emailOnly = await smsBookingPassenger(on, { id: 'b', contact: null, contact_email: 'a@b.co' }, { eventKey: 'k1', build: () => 'x' });
  assertEquals([emailOnly.reason, on.sent.length], ['no_phone', 0]);
  await smsBookingPassenger(on, { id: 'b', contact: '024 123 4567' }, { eventKey: 'k2', build: (c) => `${c}: hi` });
  assertEquals([on.sent.length, on.sent[0].to_phone, on.sent[0].body], [1, '233241234567', 'Airport Assist Ghana: hi']);
});

Deno.test('the admin can switch porter commission texts off without stopping passenger texts', async () => {
  clearConfigCache();
  const db = fakeDb({ porterTexts: false, porters: [{ id: 'p1', full_name: 'Kofi', phone_number: '0241111111', active: true }] });
  assertEquals((await smsPorter(db, { porter_id: 'p1' }, { eventKey: 'k', build: () => 'x' })).reason, 'porter_sms_off');
  await smsBookingPassenger(db, { id: 'b', contact: '0241234567' }, { eventKey: 'k2', build: () => 'hi' });
  assertEquals(db.sent.length, 1);
  assertEquals(db.sent[0].to_phone, '233241234567');
  clearConfigCache();
  const on = fakeDb({ porters: [{ id: 'p1', full_name: 'Kofi', phone_number: '0241111111', active: true }] });
  await smsPorter(on, { porter_id: 'p1' }, { eventKey: 'k', build: () => 'x' }); // no Hubtel keys in this stand-in, so it fails, but it is attempted
  assertEquals([on.sent.length, on.sent[0].to_phone], [1, '233241111111']);
});
