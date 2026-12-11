import { createClient } from 'npm:@supabase/supabase-js@2';
import { adminClient, clientIp } from '../_shared/auth.ts';
import { HttpError, json, readBody, serve } from '../_shared/http.ts';
import { spendTheSameTime } from '../_shared/password.ts';
import { normalizePhone } from '../_shared/phone.ts';
import { findStaffByPhone } from '../_shared/staffPhone.ts';

// A staff member signs in with their phone number and password instead of their email. The number is matched to exactly one account, and the
// password is then checked by the sign-in service itself, so every rule that applies to an email sign-in (two-step verification included)
// still applies. The email is never sent back. Every way of failing gives the same answer, and attempts are limited per network address and
// per phone number.
const WRONG = 'That phone number or password is not right.';
const WINDOW_SECONDS = 600;

serve('staffPhoneLogin', async (req) => {
  const admin = adminClient();
  const body = await readBody(req);
  const phone = normalizePhone(body.phone);
  const password = String(body.password ?? '');

  const byIp = await admin.rpc('hit_rate_limit', { p_key: `staff_phone_login_ip:${clientIp(req)}`, p_window_seconds: WINDOW_SECONDS });
  if (byIp.error) throw byIp.error;
  const byPhone = phone ? await admin.rpc('hit_rate_limit', { p_key: `staff_phone_login_phone:${phone}`, p_window_seconds: WINDOW_SECONDS }) : { data: 0, error: null };
  if (byPhone.error) throw byPhone.error;
  if (byIp.data > 30 || byPhone.data > 8) throw new HttpError(429, 'Too many attempts. Please wait ten minutes and try again.');

  if (!phone || !password || password.length > 200) {
    await spendTheSameTime(password.slice(0, 200));
    throw new HttpError(401, WRONG);
  }
  const match = await findStaffByPhone(admin, phone);
  if (match.status !== 'one') {
    if (match.status === 'many') console.warn('staffPhoneLogin: a phone number is on more than one active account, so it signs nobody in');
    await spendTheSameTime(password);
    throw new HttpError(401, WRONG);
  }

  const anon = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await anon.auth.signInWithPassword({ email: match.email, password });
  if (error || !data.session) throw new HttpError(401, WRONG);
  return json({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
});
