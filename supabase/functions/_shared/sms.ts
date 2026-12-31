import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { getSecret, loadSettings } from './config.ts';
import { normalizePhone } from './phone.ts';

// Text messages to passengers through Hubtel. Mirrors the email sender: every message is claimed in sms_deliveries first (so the
// same event is never texted twice), a failure is reported and never thrown (so the booking that triggered it still succeeds), and the
// phone number and text are erased from the log once Hubtel accepts the message.

export type SmsResult = { status: 'sent' | 'duplicate' | 'skipped' | 'failed'; sent: boolean; reason?: string; message?: string; messageId?: string };

// Hubtel's documented SMS address (developers.hubtel.com/docs/api/v1/sms). Sending is a POST with Basic authentication; the
// result of a message is read back with GET /v1/messages/{messageId}.
const HUBTEL_BASE = 'https://sms.hubtel.com/v1/messages';
const HUBTEL_URL = `${HUBTEL_BASE}/send`;

/** A phone number as Hubtel wants it: digits with the country code and no plus (233241234567), or null. */
export function smsNumber(text: unknown): string | null {
  const e164 = normalizePhone(text);
  return e164 ? e164.slice(1) : null;
}

export const senderProblem = (sender: string): string | null =>
  !sender ? 'Enter the sender name first (Admin > Settings > Text messages).' : /^[A-Za-z0-9]{1,11}$/.test(sender) ? null : 'The sender name must be up to 11 letters or numbers, with no spaces.';

export interface HubtelReply { ok: boolean; messageId?: string; message: string }

/** Reads Hubtel's answer to a send. Field names are matched without regard to capital letters, because the replies are not consistent. */
export function parseHubtelReply(httpStatus: number, bodyText: string): HubtelReply {
  let body: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(bodyText);
    if (parsed && typeof parsed === 'object') body = Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k.toLowerCase(), v]));
  } catch { /* not JSON */ }
  const said = String(body.message ?? body.description ?? '').trim() || bodyText.trim().slice(0, 160);
  if (httpStatus === 401 || httpStatus === 403) return { ok: false, message: 'Hubtel did not accept the client ID and secret. Check them in Admin > Settings > Text messages.' };
  if (httpStatus === 402 || /insufficient|balance|credit/i.test(said)) return { ok: false, message: 'Hubtel says the account has too little credit. Top it up and try again.' };
  const code = body.status;
  const accepted = httpStatus >= 200 && httpStatus < 300 && (code === undefined || code === 0 || code === '0');
  if (accepted) return { ok: true, message: 'Accepted by Hubtel', messageId: body.messageid ? String(body.messageid) : undefined };
  return { ok: false, message: `Hubtel did not send the text (${httpStatus}${code !== undefined ? `, status ${code}` : ''})${said ? `: ${said}` : '.'}`.slice(0, 300) };
}

/** One send through Hubtel: a POST with the three documented fields (From, To, Content) and Basic authentication. The keys never go in the address. */
export async function sendViaHubtel(
  creds: { clientId: string; clientSecret: string; from: string },
  msg: { to: string; content: string; reference?: string },
  fetchFn: typeof fetch = fetch,
): Promise<HubtelReply> {
  const res = await fetchFn(HUBTEL_URL, {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${creds.clientId}:${creds.clientSecret}`)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ From: creds.from, To: msg.to, Content: msg.content }),
  });
  return parseHubtelReply(res.status, await res.text());
}

export interface HubtelMessageStatus { ok: boolean; httpStatus: number; delivery?: string; message: string; raw: unknown }

/** Reads one message's result back from Hubtel (delivered, undelivered, rejected or expired) by the messageId Hubtel gave when it accepted it. */
export async function getHubtelMessage(
  creds: { clientId: string; clientSecret: string },
  messageId: string,
  fetchFn: typeof fetch = fetch,
): Promise<HubtelMessageStatus> {
  if (!/^[A-Za-z0-9-]{8,64}$/.test(messageId)) return { ok: false, httpStatus: 0, message: 'That does not look like a Hubtel message id.', raw: null };
  const res = await fetchFn(`${HUBTEL_BASE}/${encodeURIComponent(messageId)}`, {
    headers: { Authorization: `Basic ${btoa(`${creds.clientId}:${creds.clientSecret}`)}` },
  });
  const text = await res.text();
  let raw: unknown = text.slice(0, 500);
  try { raw = JSON.parse(text); } catch { /* keep the text */ }
  if (res.status === 401 || res.status === 403) return { ok: false, httpStatus: res.status, message: 'Hubtel did not accept the client ID and secret.', raw };
  if (res.status === 404) return { ok: false, httpStatus: 404, message: 'Hubtel has no message with that id.', raw };
  const delivery = raw && typeof raw === 'object' ? String((raw as Record<string, unknown>).status ?? '') : '';
  if (res.status >= 200 && res.status < 300 && delivery) return { ok: true, httpStatus: res.status, delivery, message: `Hubtel says: ${delivery}.`, raw };
  return { ok: false, httpStatus: res.status, message: `Hubtel answered ${res.status} without a delivery status.`, raw };
}

/**
 * Sends one text. `to` is whatever was typed on the booking. Does nothing (and logs nothing) while text messages are switched off,
 * unless `test` is set (the Settings page's test button). Never throws.
 */
export async function sendSms(
  admin: SupabaseClient,
  opts: { eventKey: string; to: unknown; text: string; relatedEntityId?: string; test?: boolean; fetchFn?: typeof fetch },
): Promise<SmsResult> {
  try {
    const settings = await loadSettings(admin);
    if (!opts.test && !settings.bool('sms_enabled')) return { status: 'skipped', sent: false, reason: 'sms_off' };
    const related = opts.relatedEntityId ?? '';
    const number = smsNumber(opts.to);
    if (!number) {
      await admin.from('sms_deliveries').insert({ event_key: opts.eventKey, status: 'skipped', details: 'No valid phone number', related_entity_id: related });
      return { status: 'skipped', sent: false, reason: 'no_valid_phone', message: 'That is not a valid phone number.' };
    }

    const { data: claim, error: claimError } = await admin.from('sms_deliveries')
      .insert({ event_key: opts.eventKey, status: 'queued', details: 'Send attempt starting', related_entity_id: related, to_phone: number, body: opts.text })
      .select('id').single();
    if (claimError) {
      if (claimError.code === '23505') return { status: 'duplicate', sent: false };
      console.error(`sms: could not claim ${opts.eventKey}: ${claimError.message}`);
      return { status: 'failed', sent: false, reason: 'error', message: claimError.message };
    }
    const settle = (patch: Record<string, unknown>) => admin.from('sms_deliveries').update({ ...patch, last_attempt_at: new Date().toISOString() }).eq('id', claim.id);

    const fail = async (message: string, reason: string): Promise<SmsResult> => {
      await settle({ status: 'failed', details: message.slice(0, 500) });
      return { status: 'failed', sent: false, reason, message };
    };
    const clientId = await getSecret(admin, 'HUBTEL_CLIENT_ID');
    const clientSecret = await getSecret(admin, 'HUBTEL_CLIENT_SECRET');
    if (!clientId || !clientSecret) return await fail('Text messages are not set up: save the Hubtel client ID and secret in Admin > Settings.', 'not_configured');
    const from = settings.str('sms_sender_id');
    const problem = senderProblem(from);
    if (problem) return await fail(problem, 'not_configured');

    let reply: HubtelReply;
    try {
      reply = await sendViaHubtel({ clientId, clientSecret, from }, { to: number, content: opts.text, reference: claim.id }, opts.fetchFn);
    } catch (e) {
      return await fail(`Could not reach Hubtel: ${e instanceof Error ? e.message : String(e)}`, 'network');
    }
    if (!reply.ok) return await fail(reply.message, 'provider_rejected');
    await settle({ status: 'sent', details: reply.message, provider_id: reply.messageId ?? null, to_phone: null, body: null });
    return { status: 'sent', sent: true, messageId: reply.messageId };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error(`sms: ${opts.eventKey} failed: ${message}`);
    return { status: 'failed', sent: false, reason: 'error', message };
  }
}

/** Texts a booking's passenger on the phone number given on the booking. `build` makes the text from the business name. */
export async function smsBookingPassenger(
  admin: SupabaseClient, booking: Record<string, any>,
  opts: { eventKey: string; build: (company: string) => string },
): Promise<SmsResult> {
  const settings = await loadSettings(admin);
  if (!settings.bool('sms_enabled')) return { status: 'skipped', sent: false, reason: 'sms_off' };
  // A customer may have given only an email address: then there is nobody to text, and nothing to log.
  if (!String(booking.contact ?? '').trim()) return { status: 'skipped', sent: false, reason: 'no_phone' };
  return await sendSms(admin, { eventKey: opts.eventKey, to: booking.contact, text: opts.build(settings.str('company_name') || 'Airport Assist Ghana'), relatedEntityId: booking.id });
}

/**
 * Texts a porter on the phone number in the porter register (only a text: porters are not emailed), unless the admin has switched porter texts off. Porters on older bookings may be
 * recorded by name only, so a name that matches exactly one active porter is used when there is no porter id.
 */
export async function smsPorter(
  admin: SupabaseClient, entry: { porter_id?: string; porter_name?: string },
  opts: { eventKey: string; relatedEntityId?: string; build: (company: string) => string },
): Promise<SmsResult> {
  const settings = await loadSettings(admin);
  if (!settings.bool('sms_enabled')) return { status: 'skipped', sent: false, reason: 'sms_off' };
  // Admin > Settings > Text messages > "Text porters their commission" switches every porter text on or off.
  if (!settings.bool('sms_porter_commission')) return { status: 'skipped', sent: false, reason: 'porter_sms_off' };
  let phone: string | null = null;
  if (entry.porter_id) {
    const { data } = await admin.from('porters').select('phone_number').eq('id', entry.porter_id).maybeSingle();
    phone = data?.phone_number ?? null;
  } else if (entry.porter_name) {
    const { data } = await admin.from('porters').select('phone_number,full_name').eq('active', true).ilike('full_name', String(entry.porter_name).trim());
    if (data?.length === 1) phone = data[0].phone_number;
  }
  if (!phone) return { status: 'skipped', sent: false, reason: 'no_phone' };
  return await sendSms(admin, { eventKey: opts.eventKey, to: phone, text: opts.build(settings.str('company_name') || 'Airport Assist Ghana'), relatedEntityId: opts.relatedEntityId });
}

// ---- The texts. Plain letters only (no accents or symbols), so each stays one standard SMS where it can. ----

const clean = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
const flightWords = (b: Record<string, any>) => {
  const flight = [b.airline, b.flight_number].map(clean).filter(Boolean).join(' ');
  const when = [b.flight_date, b.scheduled_flight_time].map(clean).filter(Boolean).join(' ');
  return [flight, when && `on ${when}`].filter(Boolean).join(' ');
};

export function smsConfirmed(b: Record<string, any>, company: string, payUrl?: string): string {
  const owes = Number(b.outstanding_balance) > 0;
  const pay = !owes ? '' : payUrl ? ` Pay online: ${payUrl}` : ' Pay at the airport.';
  const service = clean(b.package_name);
  return `${company}: ${service ? `${service} confirmed` : 'booking confirmed'}. Ref ${clean(b.reference)}${flightWords(b) ? `, ${flightWords(b)}` : ''}.${pay}`;
}

export function smsSupervisorAssigned(b: Record<string, any>, company: string, supervisorName: string, supervisorPhone: string): string {
  const name = clean(supervisorName) || 'Your supervisor';
  const phone = clean(supervisorPhone);
  return `${company}: ${name} will meet you for booking ${clean(b.reference)}${phone ? `. Call ${phone}` : ''}.`;
}

const STATUS_TEXT: Record<string, (ref: string, company: string) => string> = {
  in_progress: (ref, c) => `${c}: your service for ${ref} has started. Your supervisor is with you.`,
  completed: (ref, c) => `${c}: your service for ${ref} is complete. Thank you for travelling with us.`,
  cancelled: (ref, c) => `${c}: booking ${ref} has been cancelled. If you did not expect this, please contact our desk.`,
  no_show: (ref, c) => `${c}: we missed you for booking ${ref}, so it is now closed. Contact our desk if this is a mistake.`,
};
/** The text for a status change, or null for statuses the passenger is not told about. */
export function smsStatus(status: string, b: Record<string, any>, company: string): string | null {
  const make = STATUS_TEXT[status];
  return make ? make(clean(b.reference), company) : null;
}

const ghs = (n: unknown) => `GHS ${(Number(n) || 0).toFixed(2)}`;
const METHODS: Record<string, string> = { cash: 'cash', mobile_money: 'mobile money', card: 'card', corporate_account: 'corporate account', online: 'online booking' };

/** "GHS 100" for a whole amount, "GHS 100.50" otherwise (the payment text is kept short and plain). */
const ghsShort = (n: unknown) => {
  const v = Number(n) || 0;
  return `GHS ${Number.isInteger(v) ? v : v.toFixed(2)}`;
};
const METHOD_WORDS: Record<string, string> = { cash: 'Cash', mobile_money: 'Mobile money', card: 'Card', corporate_account: 'Corporate account', online: 'Online booking' };
/** dd/mm/yy in Ghana time (Africa/Accra is GMT), for example 13/12/26. */
export const smsDate = (when: unknown): string => {
  const d = when ? new Date(String(when)) : new Date();
  const ok = Number.isNaN(d.getTime()) ? new Date() : d;
  return ok.toLocaleDateString('en-GB', { timeZone: 'Africa/Accra', day: '2-digit', month: '2-digit', year: '2-digit' });
};
/** The company name as a registered company: "Airport Assist Ghana" becomes "Airport Assist Ghana Ltd". */
export const companyLtd = (company: string): string => {
  const name = clean(company) || 'Airport Assist Ghana';
  return /\b(ltd|limited)\.?$/i.test(name) ? name : `${name} Ltd`;
};

/**
 * The text receipt for a payment, in this order:
 * "[Payment method] payment of [Amount] received by [Company] Ltd. Your booking [Reference] was made on [dd/mm/yy], for [Service].
 *  Thank you for using our services."
 */
export function smsPaymentReceipt(b: Record<string, any>, company: string, amount: number, method: string): string {
  const service = clean(b.package_name) || 'your service';
  const kind = METHOD_WORDS[method] ? `${METHOD_WORDS[method]} payment` : 'Payment';
  return `${kind} of ${ghsShort(amount)} received by ${companyLtd(company)}. Your booking ${clean(b.reference)} was made on ${smsDate(b.created_date)}, for ${service}. Thank you for using our services.`;
}

/** What a porter is told the moment a job is done: it is complete, and what it earned them. */
export function smsPorterJobDone(b: Record<string, any>, company: string, entry: Record<string, any>): string {
  const n = Number(entry.passengers_handled) || 0;
  const pay = Number(entry.commission) || 0;
  return `${company}: job ${clean(b.reference)} is done.${n ? ` You handled ${n} passenger${n === 1 ? '' : 's'}.` : ''}${pay > 0 ? ` You earned ${ghs(pay)}.` : ''} Thank you.`;
}
