# Go-live guide: Supabase + Cloudflare + Resend

This takes the app from this repository to a running production site. The app starts **empty** (no data is copied from Base44), so the old site can keep running until the new one is checked.

Work through it in order. Each section ends with how to confirm it worked. Nothing here has been run against real accounts yet, so treat the first pass as a rehearsal on a staging project.

## 0. What you need

- A **Supabase** account (the Free plan is fine to start; see the note on email limits in step 4)
- A **Resend** account, and a domain you control for sending email (for example `airportassistops.com`)
- A **Cloudflare** account with that domain's DNS on Cloudflare
- A **Google Cloud** project for "Continue with Google" (optional but the app offers it)
- On your computer: Node 22, the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started), Git

## 1. Create the Supabase project

1. supabase.com > New project. Pick the region closest to your users (Europe or South Africa is closest to Ghana), set a strong database password and keep it somewhere safe.
2. From the project's **Settings > API** note the **Project URL**, the **anon public key** and the **service_role key**. The service role key bypasses all security: it never goes in the frontend, in Git, or in a chat.
3. In a terminal in this repository:

```bash
supabase login
supabase link --project-ref <your-project-ref>      # the ref is the part of the URL before .supabase.co
supabase db push                                    # applies supabase/migrations
```

4. Add the starting data (the four service packages): Supabase **SQL editor**, paste the contents of `supabase/seed.sql`, run. **Check the prices first**; they are the ones in `src/lib/packages.js`, not necessarily your live price list.

Check: Table editor shows `service_packages` with 4 rows, and `bookings`, `payments`, `profiles` and the other tables exist with a lock icon (row-level security on).

## 2. Resend (email)

1. Resend > Domains > Add domain. Use a sending subdomain such as `mail.airportassistops.com` if you want to keep it apart from everyday company email.
2. Resend shows DNS records (SPF, DKIM, and a return-path record). Add each in Cloudflare DNS exactly as shown, set to **DNS only (grey cloud)**, not proxied. Click **Verify** in Resend; it can take from minutes to a few hours.
3. Resend > API Keys > create a key with "Sending access" for that domain. Copy it once.
4. Store the function secrets in Supabase (replace the values):

```bash
supabase secrets set RESEND_API_KEY=re_xxxxxxxx
supabase secrets set EMAIL_FROM="Airport Assist Ghana <noreply@mail.airportassistops.com>"
supabase secrets set APP_URL=https://airportassistops.com        # your final site address, no trailing slash
```

`APP_URL` is used for the links inside emails and for invitation redirects, so set it to the real production address. It is also the only website the functions will talk to (add preview sites to `ALLOWED_ORIGINS`, comma separated, if you test on them).

Optional settings, with the values used if you do not set them:

```bash
supabase secrets set MIN_LEAD_HOURS=2              # online bookings need this many hours' notice
supabase secrets set UNASSIGNED_ALERT_MINUTES=15   # alert management when a booking has no supervisor after this long
supabase secrets set PHOTO_RETENTION_DAYS=30       # see 3b
```

### 2a. Admin Settings page (API keys and code-level settings)

Most of the settings in this guide can be changed later from **Admin > Settings** instead of the terminal: how emails are sent (Resend, or **any SMTP mail server**: server, port, security, username, password), the Resend API key and webhook secret, the sender address, business contact details, booking rules, shift hours, escalation time, porter commission, and the photo retention period. Each field says what it does and whether its current value was saved there, comes from a server setting, or is the built-in default. Saved values win over server settings, which win over defaults, and a change reaches every function within seconds. Every change is recorded in the audit log (API keys by name and last four characters only, never the value).

One thing must be set in the terminal first, because the page stores API keys **encrypted** and needs a key that lives outside the database:

```bash
supabase secrets set SETTINGS_ENCRYPTION_KEY=$(openssl rand -base64 32)
supabase functions deploy adminSettings
```

Keep a safe copy of that value (a password manager). If it is lost or changed, saved API keys become unreadable and must be entered again (nothing else is affected). Until it is set, the page shows a notice and the "Save key" buttons stay off; the `supabase secrets set RESEND_API_KEY=...` commands below keep working either way.

**SMTP instead of Resend.** Under Email, choose "An SMTP mail server", pick your provider from the list (Gmail, Microsoft 365, Zoho, Resend, SendGrid) or type the details, save the SMTP password with **Save key**, then use **Check connection** (signs in without sending) and **Send me a test email**. Things to know:
- Use **port 465 with SSL/TLS** if you can. As far as I know Supabase blocks outbound SMTP on ports 25 and 587 from Edge Functions; check its current documentation, and if the connection check times out, that is the likely reason.
- Gmail and Microsoft 365 need an **app password** (your normal password is refused). The message tells you if the server refuses the login.
- Certificates are always checked; a server with a self-signed certificate will be refused.
- The server must be a public mail host. Private and local addresses are rejected.
- SMTP gives no delivery reports, so **Admin > Email** shows a problem only when the server refuses the message, not when it bounces later. The Resend webhook (step 2b) is not used with SMTP.
- Booking confirmations, alerts and invitations use whichever way is chosen here. **Sign-up codes and password-reset emails are sent by Supabase's own sign-in service** and are configured in the Supabase dashboard (Authentication > Emails > SMTP Settings); the page shows the values to copy there.

Not editable on the page, on purpose: the website address (`APP_URL`, `ALLOWED_ORIGINS`: a wrong value would lock everyone out of the page itself), the scheduler secret, the Supabase service key, Google sign-in and the sign-up email SMTP password (the sign-in service needs those itself). The page lists where each of these lives.

### 2b. Resend webhook (delivered, bounced, spam)

So the Admin > Email screen can show emails that bounced:

1. After step 3 (the functions must be deployed first), in Resend > Webhooks > Add endpoint: URL `https://<project-ref>.supabase.co/functions/v1/resendWebhook`, events `email.delivered`, `email.bounced`, `email.complained`.
2. Copy the endpoint's **signing secret** (starts `whsec_`) and store it: `supabase secrets set RESEND_WEBHOOK_SECRET=whsec_xxxxxxxx`, then `supabase functions deploy resendWebhook`.
3. Check: send a test booking email; a few seconds later its row in `email_deliveries` changes from `sent` to `delivered`. (The signature check follows Resend's documented scheme but has only been tested against its own implementation, so confirm this once.)

### 2c. Paystack: online card and mobile money payment (optional)

Passengers can pay a booking by card or mobile money. It is **optional for them**: a booking is confirmed as before, and they can pay at the airport instead. When it is on, the confirmation screen shows "Pay now with card or mobile money", and the confirmation email carries a **Pay now** button. Paystack takes the money; this system never sees card or mobile money details.

1. Run the database change `supabase/migrations/20261126000001_paystack.sql` (it is in the usual folder, and is pasted to you when asked). Deploy the functions (step 3 does it): `paystackInitialize`, `paystackVerify` and `paystackWebhook`.
2. Create a Paystack account (paystack.com) for the business. Paystack asks for business and bank details before it lets you go live; you can use the **Test** mode before that.
3. In **Admin > Settings > General > Online payments**: paste the Paystack **secret key** (Paystack dashboard > Settings > API Keys & Webhooks; start with the **Test** secret key, `sk_test_...`) and press **Save key**, then **Test the key**. It says whether the key is a test or a live key.
4. On the same Paystack page set the **Test Webhook URL** to the address shown on the Settings screen (`https://<project-ref>.supabase.co/functions/v1/paystackWebhook`). The signature on each message, made with your secret key, is the proof it came from Paystack; the function refuses anything else.
5. Switch on **Let passengers pay online**, save, and make a test booking on `/book`. Choose **Pay now**, and pay with a Paystack test card or the test mobile money number from Paystack's documentation. You should land on a "Payment received" page, get a receipt email, and see the payment in **Accounts > Payments** as recorded by "Paystack (online)", with the booking marked paid.
6. To go live: replace the key with the **Live** secret key (`sk_live_...`) and set the **Live Webhook URL** to the same address. Make one small real payment yourself first.

How it behaves:

- The amount is always what is still owed on the booking in the database; the passenger cannot change it. Charged in Ghana cedis. A US dollar price shown on the website is a display price only.
- A payment is recorded **once** however many times Paystack reports it. The webhook records it; the page the passenger returns to also asks Paystack, so a delayed webhook does not leave a paid booking looking unpaid.
- A payment that cannot be put on its booking (the booking was paid at the airport meanwhile, was cancelled, or the amount differs) is **not** added. Management and admin get an alert, and it appears in a yellow box at the top of **Accounts > Payments**. The money is with Paystack: refund it in the Paystack dashboard if it should not stand, then press **Mark as dealt with** and say what was done. Refunds are not made from this system; record a refund of a payment that does stand in the usual way.
- In the books, online payments sit in account 1020 "Card and online takings to be settled", whatever the passenger paid with. Paystack's fee (from its report of each payment) is an expense, 6095 "Payment gateway fees", taken off the same account. When Paystack pays out to the bank, record the amount that arrives in **Accounts > Banking > Move money > Card and online takings settled into the bank**. Account 1020 should then come to nil; a leftover means a settlement not yet recorded.
- The supervisor commission still applies. If the passenger pays before a supervisor is assigned, the commission is added when one is assigned.
- Fees are paid by the business (the passenger is charged exactly the booking total). To pass fees on to passengers instead, ask for a change; it affects prices.
- It was built against Paystack's documented behaviour and tested with a stand-in for Paystack (the signature check is verified against a published HMAC-SHA512 test vector). Run the test-mode payment in step 5 before relying on it; that is the one thing no automated test can cover.

### 2d. Text messages to passengers through Hubtel (optional)

**Who gets what.** An online customer gives an **email address, a phone number, or both** (neither is compulsory, but at least one is needed). The receipt goes by each one given:
- **Email** (if given): the booking confirmation and receipt, the supervisor details, status updates and the payment receipt.
- **Text message** (if a phone number is given, and texts are switched on): the booking confirmation, the supervisor's name and number, status updates (started, completed, cancelled, missed) and a **payment receipt** whenever a payment is recorded.
- Card payment online needs an email address, so the "Pay now" button is hidden when none was given (they pay at the airport).
- **Porters** get a text, and only a text, **the moment a job is done**: when the supervisor marks the booking completed, each porter on it is told it is done, how many passengers they handled and what they earned. It goes to the phone number in the porter register.
- Walk-in bookings at the desk (phone number always taken) are not emailed, and get no booking or status texts. Staff other than porters are not texted. It is **off** until you switch it on.

1. Hubtel account: SMS switched on, with credit. Copy the SMS **client ID and client secret**.
2. Ask Hubtel to approve a **sender name** (up to 11 letters or numbers, no spaces).
3. Admin > Settings > **Text messages**: save the client ID and secret, type the sender name and save.
4. Type your own number next to **Send test text** and press it. When the text arrives, switch on "Send text messages" and save.

What to know:
- Each text costs Hubtel credit. If credit runs out the text fails (the booking is never affected) and the reason is kept in the `sms_deliveries` table.
- The same event is never texted twice. The phone number and the text are erased from the log once Hubtel accepts the message.
- The database change is `supabase/migrations/20261205000001_sms_deliveries.sql`.
- **Receipts for a recorded sale (desk sales).** **Porter Service Only**: the customer is sent a confirmation receipt by **text message only** (never an email). **Every other service**: a proper **invoice by email**, laid out for phones, numbered with the booking reference (for example **AAG-001**) with date, billed to, service, passengers, price, discount, total, paid, method, balance) when an email address was typed at the desk, plus a **confirmation receipt by text** when a phone number was typed. The Sales screen shows an email box for services other than Porter Service Only, and tells the supervisor what was sent. Each is sent once; a failure never affects the sale.
- **Payment receipt text (every payment: desk sale, payment at the airport, online payment).** Always worded the same way: `Cash payment of GHS 100 received by Airport Assist Ghana Ltd. Your booking AAG-003 was made on 13/12/26, for Porter Service. Thank you for using our services.` The method is Cash, Mobile money, Card or Corporate account; the amount shows pence only when there are some (`GHS 850.50`); the date is when the booking was made (day/month/year, Ghana time); "Ltd" is added to the business name from Admin > Settings if it is not already there.
- **Booking references, which are also the invoice numbers,** now count up with no date in them: `AAG-001`, `AAG-002`, `AAG-003`, ... (the date is already on the receipt). The count keeps going day after day and never starts again. Run `supabase/migrations/20261212000001_booking_references.sql` once; until then new bookings keep a random reference (like `AAG-K7M2P9`) and nothing breaks. References already issued (like `AAG-261211-4WZB`) are not changed. A reference alone never gives access to a booking (payment also needs the booking's private id), so counting up is safe.
- **Porters are paid once a day, the shifts added together.** Admin and management open Porter pay, choose the day, and see what each porter earned across the morning and night shifts combined; **Mark paid** settles the whole day. (A night shift that runs past midnight belongs to the day it started; a desk sale counts by when it was sold, a website booking by its flight date and time, using the shift times in Settings.) A job completed later adds only the difference to that day. Run `supabase/migrations/20261222000001_porter_pay_per_shift.sql` and then `supabase/migrations/20261229000001_porter_pay_daily.sql` once. Until the second is run, Mark paid asks for the update. Earlier payments made per shift still count toward their day. The porter's own dashboard follows the same days.
- **Porter phone numbers on Porter pay.** Each porter's phone number from the porters register shows under their name (tap it to call) and is in the exported file. Everyone who can use Porter pay sees it, managers included. Run `supabase/migrations/20261224000001_porter_pay_phone.sql` once; until then the numbers are simply not shown.
- **Supervisor commission is per passenger.** The meet and assist commission (Admin > Settings > Supervisor commission, GHS 50 by default) is now paid for **every passenger** on the booking: 3 passengers earn GHS 150. It is added automatically when the payment is recorded (or when a supervisor is assigned to an online booking that is already paid), shows in the desk-sale screens, and follows the passenger count if it is corrected before the shift report is filed. Run `supabase/migrations/20261225000001_supervisor_commission_per_passenger.sql` once. Commissions already recorded are not changed.
- **System logs (admin only).** **Admin > System logs** shows who did what and when, from the record the database keeps itself (bookings, payments, staff accounts, services, porters, settings, saved keys, closed months, and a note when the data was cleared). Choose the dates, the area (booking, payment, staff account...) and what happened (added, changed, removed), search the list, open an entry to see exactly what changed (before and after), and export what is shown. Nobody can edit or delete the record. No SQL is needed.
- **Erase all accounts records (one-off, cannot be undone).** `supabase/one-off/clear_accounts_records.sql` deletes every payment, expense, bank transfer, manual ledger entry, closed month and porter and supervisor payout, whatever its date, and sets every booking back to unpaid (the commission a payment earned is removed unless an admin locked it). Bookings, passengers, shift reports, user accounts and set-up are kept.
- **Clear data before a date (one-off, cannot be undone).** `supabase/one-off/preview_clear_before_date.sql` shows what would be deleted and kept; `supabase/one-off/clear_data_before_date.sql` deletes everything created before the cut-off on its first lines (29 Dec 2026 as shipped) and keeps what was created on or after it. User accounts, staff roles, rosters, porters, supervisors, settings, services, lounges, discount codes and the chart of accounts are never touched. Booking numbers are not restarted. Passenger ID photos in storage are not removed by it (the 30-day purge handles them). Take a backup or export first.
- **System audit and clean-up.** See `docs/SYSTEM_AUDIT.md` for the findings and suggested improvements. Run `supabase/migrations/20261230000001_audit_hardening.sql` once (closes helper functions to visitors and adds three indexes). Then, in the Supabase dashboard under **Edge Functions**, delete the six functions that were removed from the project but are still deployed: `inviteStaff`, `submitStaffRequest`, `processStaffRequest`, `notifyManagementBooking`, `notifyShiftReport`, `setSupervisorCommission`.
- **Sales tracking, customers by date and time, shift format.** Run `supabase/migrations/20261231000001_sales_report.sql` once. It adds the Sales screen's report (admin and management; filter by date and time of day, seller, service, channel and payment), lets the Customers list be narrowed to people who bought in a date and time window, and gives every sale a customer record (a sale with no phone now gets one by name or email, or "Walk-in customer"). Sales and customers are already written to the protected audit log. Shift reports now read as 12-hour shifts: morning 06:00 to 18:00, night 18:00 to 06:00 the next morning (the night shift belongs to the day it starts), and the report form opens on the shift running now. The hours come from the `shift_morning_start` and `shift_night_start` settings; check they are still `06:00` and `18:00`.
- **"Online booking" payment method.** Run `supabase/migrations/20261231000002_online_payment_method.sql` once (after the sales one). It adds *Online booking* to the "Paid by" choices (record a payment, quick sale, refunds). Online payments are shown on their own line in the money-received figures, are not counted as cash in shift reports, and sit with the bank account in the books. Payments that Paystack records automatically are still saved as Card or Mobile Money.
- **Customers for old sales (one-off).** `supabase/one-off/backfill_customers_for_sales.sql` gives every sale made before the update a customer record (same phone or email joins the same customer; otherwise a new customer under the passenger's name, or "Walk-in customer"). Only the link on the sale changes. Run it once in the SQL Editor after `20261231000001_sales_report.sql`; safe to run again.
- **Shift report lists every sale.** Run `supabase/migrations/20261231000003_shift_report_all_sales.sql` once. The shift report a supervisor files at the end of a shift now carries every sale made in the shift (time of sale, reference, passenger and phone, service, total, discount, paid in the shift, balance owed, method, status, porter), plus the number and value of sales, what is still owed on them, discounts given, refunds paid back (cash refunds are taken off the expected cash), cancelled or no-show sales and lounge passengers. Management's alert includes the sales count and value. Reports filed before this update keep their old content.
- **Sales per supervisor by day, week and month.** Run `supabase/migrations/20261231000004_sales_by_period.sql` once. The Sales tab (admin and management) gets *By day / By week / By month* views: a table with a row per period and a column per supervisor (and Online), with totals and CSV export. Same filters as the sales list (period, time of day, seller, service, desk or online, payment). Weeks run Monday to Sunday.
- **Supervisor performance panel.** Supervisors have a **My performance** tab (in the side menu, and in the phone's bottom bar): passengers they sold to, meet and assist services they served, and the commission they earned, for **today, this week (Monday to Sunday) and this month**, with a 14-day chart. A supervisor sees only their own figures. "Sold" means they recorded the booking's first payment; "served" means a meet and assist (not Porter Service Only) assigned to them and in progress or completed, counted on its flight date; commission counts on the day it was marked. Run `supabase/migrations/20261216000001_supervisor_my_stats.sql` once; until then the panel says the update is still to be applied and nothing else is affected.
- **Porter commission texts.** Each porter on a recorded desk sale (and on a job marked done) is texted how many passengers they handled and the commission they earned. **Admin > Settings > Text messages > "Text porters their commission"** switches these porter texts on or off (on by default; "Send text messages" must also be on). Passenger texts are not affected.
- **Not yet verified against the live service.** The sender follows Hubtel's documented SMS API (`POST https://sms.hubtel.com/v1/messages/send` with `From`, `To` and `Content`, Basic auth with the client ID and secret; a message's result is read back with `GET /v1/messages/{messageId}` from the **Check status** box in Admin > Settings > Text messages), but it could not be tried here without a Hubtel account. The test text is the check: if it fails, the message on the page says why (wrong keys, no credit, sender name not approved), and the send code is in `supabase/functions/_shared/sms.ts`.

## 3. Deploy the Edge Functions

```bash
supabase functions deploy
```

This deploys every folder in `supabase/functions` (booking, payment, discount, shift report, staff, notification, email and scheduler functions). Check: Supabase > Edge Functions lists every function folder (40 at the time of writing, including the three Paystack ones). `supabase/config.toml` turns off sign-in checking for the six that are called by a scheduler, by Resend, by Paystack or by an uptime monitor (`purgeIdPhotos`, `retryFailedEmails`, `escalateUnassigned`, `resendWebhook`, `paystackWebhook`, `health`); each of those protects itself with a secret or reveals nothing.

### 3b. ID photo retention (30 days)

Passenger ID photos are deleted 30 days after the flight date by the `purgeIdPhotos` function, which a daily database job calls. Set it up once:

1. Generate a long random secret (for example `openssl rand -hex 32`) and store it for the function and for the job:

```bash
supabase secrets set CRON_SECRET=<the secret>
supabase secrets set PHOTO_RETENTION_DAYS=30
```

2. Redeploy so the function picks them up: `supabase functions deploy purgeIdPhotos`.
3. **Try it without deleting anything first** (replace the project ref and secret):

```bash
curl -s -X POST "https://<project-ref>.supabase.co/functions/v1/purgeIdPhotos" \
  -H "x-cron-secret: <the secret>" -H "Content-Type: application/json" -d '{"dry_run": true}'
```

It returns how many files it would delete and why. On a new system this is `0`.
4. Schedule it. Supabase dashboard > Database > Extensions: enable `pg_cron` and `pg_net`. Then in the SQL editor (this stores the secret in Supabase Vault and runs the job every day at 03:15, which is 03:15 in Ghana because Ghana uses GMT all year):

```sql
select vault.create_secret('<the secret>', 'cron_secret');

select cron.schedule(
  'purge-id-photos', '15 3 * * *',
  $$ select net.http_post(
       url := 'https://<project-ref>.supabase.co/functions/v1/purgeIdPhotos',
       headers := jsonb_build_object(
         'Content-Type', 'application/json',
         'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
       body := '{}'::jsonb) $$);
```

5. Check the next day: Edge Functions > purgeIdPhotos > Logs shows a line starting `purgeIdPhotos:` with the counts, and `select * from cron.job_run_details order by start_time desc limit 5;` shows `succeeded`.

The privacy notice must tell passengers that ID photos are kept for 30 days after the flight date. Backups may hold older photos until the backup itself expires.

### 3c. Scheduled jobs

Three small jobs keep the system tidy. They use the same `CRON_SECRET` as 3b (the Vault secret named `cron_secret` is already stored). With `pg_cron` and `pg_net` enabled, run once in the SQL editor (replace the project ref):

```sql
-- every 15 minutes: send again any email that failed (up to 3 tries in all)
select cron.schedule('retry-failed-emails', '*/15 * * * *', $$ select net.http_post(
  url := 'https://<project-ref>.supabase.co/functions/v1/retryFailedEmails',
  headers := jsonb_build_object('Content-Type', 'application/json',
    'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
  body := '{}'::jsonb) $$);

-- every 5 minutes: alert management about a booking still without a supervisor after 15 minutes (once per booking)
select cron.schedule('escalate-unassigned', '*/5 * * * *', $$ select net.http_post(
  url := 'https://<project-ref>.supabase.co/functions/v1/escalateUnassigned',
  headers := jsonb_build_object('Content-Type', 'application/json',
    'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
  body := '{}'::jsonb) $$);
```

Check after an hour: `select jobname, status, start_time from cron.job_run_details order by start_time desc limit 10;` shows `succeeded`.

**Shift hours.** Shift reports cover the morning shift 06:00 to 18:00 and the night shift 18:00 to 06:00 the next morning (Ghana time). If your shifts differ, change them before anyone files a report:

```sql
update public.app_settings set value = '07:00' where key = 'shift_morning_start';
update public.app_settings set value = '19:00' where key = 'shift_night_start';
```

## 4. Supabase Auth settings

In Supabase > **Authentication**:

- **URL Configuration**: Site URL = `https://airportassistops.com` (your production address). Redirect URLs: add `https://airportassistops.com/**`, and for Cloudflare preview deployments `https://*.pages.dev/**` if you want to test them.
  - **Invitation links depend on this.** The staff invitation email sends people to `<your site>/reset-password`. Supabase only honours that address if it is in the Redirect URLs list; otherwise it silently sends them to the Site URL (the homepage). Add the exact address people really use (for example `https://airport-assist-ghana.pages.dev/**` until your own domain is live) and set the function secret `APP_URL` to the same address.
- **Authentication > Sign In / Providers > Email**: set *Email OTP expiration* to 86400 seconds (24 hours) so an invitation sent in the evening still works the next day.
- **Sign In / Providers > Email**: "Confirm email" **on**; minimum password length **10**.
- **Emails > Templates > Confirm signup**: replace the body with the contents of `supabase/templates/confirmation.html` and set the subject to `Your Airport Assist Ghana verification code`. The registration screen asks for the 6-digit code, which only appears if the template contains `{{ .Token }}`.
- **Emails > SMTP Settings**: turn on custom SMTP so sign-up codes and password-reset emails go through Resend instead of Supabase's very limited built-in sender (it allows only a few emails per hour and will block real sign-ups). Host `smtp.resend.com`, port `465`, username `resend`, password = your Resend API key, sender = the same address as `EMAIL_FROM`. (If you chose SMTP on the Settings page, enter that mail server instead; the page shows the values.)
- **Multi-Factor**: TOTP (authenticator app) enabled. SMS codes are not supported by this app. The app **requires** it for admin and management accounts.
- **Providers > Google**: see step 5.

## 5. Google sign-in (optional)

1. Google Cloud console > APIs & Services > Credentials > Create credentials > OAuth client ID > Web application.
2. Authorised redirect URI: `https://<your-project-ref>.supabase.co/auth/v1/callback`. Authorised JavaScript origin: your site address.
3. Supabase > Authentication > Providers > Google: paste the client ID and secret, enable.

## 6. Cloudflare Pages (the website)

1. Cloudflare > Workers & Pages > Create > Pages > Connect to Git, choose this repository and the branch to deploy (normally `main`).
2. Build settings: framework preset **Vite**, build command `npm run build`, output directory `dist`.
3. Environment variables (Production, and Preview if you use it):
   - `VITE_SUPABASE_URL` = the Project URL
   - `VITE_SUPABASE_ANON_KEY` = the anon public key
   - `NODE_VERSION` = `22`
4. Deploy. `public/_redirects` makes every route load the app, and `public/_headers` adds basic security headers and caching.
5. Pages project > Custom domains > add `airportassistops.com` (and `www`). Because DNS is on Cloudflare the records are created for you.

These `VITE_` values are public by design; the data is protected by the database rules, not by hiding them. Changing them needs a new deploy.

## 7. Create the first admin

1. Open the live site, register with your own email, enter the 6-digit code.
2. In Supabase SQL editor run (with your email):

```sql
update public.profiles set role = 'admin' where email = 'you@example.com';
```

3. Sign out and in again. Admin and management accounts must use two-step verification, so you are first asked to set up an authenticator app (scan the QR code, enter the 6-digit code), then to sign in once more with a code. After that you land on the Admin dashboard. From there, **Staff Accounts** can **create** a supervisor or management account directly (no email needed: you are shown a one-time temporary password to hand over, and they must choose their own at first sign-in), or invite supervisors and management by email (the invite email opens a page where they choose their own password, then they sign in normally; **Resend access email** sends a fresh invitation to someone who has not accepted, or a password reset link to someone already active); people who register themselves and ask for staff access appear under **Staff Requests** for approval.

**Make a second admin straight away**: have a trusted person register normally, then change their role to Admin in the **User Accounts** list (the invite form cannot create admins). The system refuses to demote, disable or delete the last active admin, and a lost phone with no second admin means working in the Supabase SQL editor.

**If an admin is locked out** (lost phone): another admin removes their authenticator in the Supabase dashboard (Authentication > Users > the person > remove factors). If nobody can get in, as a last resort run `update public.app_settings set value = 'false' where key = 'require_staff_mfa';` in the SQL editor, sign in, then set it back to `'true'`.

**Who left?** Admin > Staff Accounts > **Disable** removes their access at once (history is kept). Use **Erase** only to delete someone's personal data on request (see `docs/DATA_REQUESTS.md`).

## 8. Check everything before switching over

Use a private window and a second email address for the passenger.

- [ ] Register as a passenger: the code email arrives (from your Resend domain), sign-in works, Google sign-in works
- [ ] Forgot password: the reset email arrives and the link lets you set a new password
- [ ] Book an arrival package with a photo: confirmation email arrives; the booking appears; management/admin get an alert
- [ ] Create a discount code (Admin), apply it as the right email: price drops; a different email is refused
- [ ] Assign a supervisor; as that supervisor change the status and record a part payment, then the rest: the balance reaches 0 and a second payment is refused
- [ ] A passenger cannot see another passenger's booking or open `/admin`
- [ ] Rate a completed booking as the passenger
- [ ] As a supervisor: record a **Quick sale** (cash), then open Shift Report for today: the sale is in it, the cash check expects that amount, and after you submit the report cannot be edited
- [ ] A cancelled booking refuses payments; completing a booking with money owing is refused with a clear message; management can record a refund or a write-off with a reason, and it shows in the booking History
- [ ] A passenger can cancel their own unpaid booking, and print a receipt for a paid one
- [ ] Two-step verification: admin and management are made to set it up and sign in with the code
- [ ] The privacy notice opens from the home page footer and the booking form needs the consent box ticked
- [ ] Admin > Email shows no problems; Admin > Summary > Export downloads a payments CSV that opens correctly in Excel
- [ ] Supabase > Edge Functions > Logs show no unexpected errors; Resend > Emails shows the sends as delivered

## 9. Switch over

1. Keep the Base44 site running until step 8 is fully ticked.
2. Move the public address to Cloudflare Pages (step 6.5). If the address currently points to Base44, change that record and allow a few minutes.
3. Tell staff: everyone must **register again** on the new site (passwords cannot be copied from Base44), then an admin re-approves staff roles. Old bookings stay in Base44; export anything you still need from there before you cancel it.
4. After a week of normal use, cancel Base44.

**Rollback:** point the domain back at Base44. Nothing on the new side is shared with it.

## 10. After go-live: monitoring, backups, security headers

- **Uptime**: point a monitor (UptimeRobot, Better Stack, or similar) at `https://<project-ref>.supabase.co/functions/v1/health` and at your site, alerting a phone, not only email. `health` answers 200 only when the functions and the database both work.
- **Errors**: this guide does not set up an error tracker (Sentry or similar) because that needs your account. Until then, Edge Functions > Logs is the place to look; every failure shows a short reference code that the person saw on screen.
- **Backups**: use a paid Supabase plan with point-in-time recovery. Rehearse a restore into a second (staging) project once before launch and again every three months. Write down how much data loss you can accept (suggested: one hour) and how fast you must be back (suggested: four hours).
- **Content-Security-Policy**: `public/_headers` enforces it (together with HSTS, no-framing, no-sniffing and a locked-down permissions policy). If a future feature needs another host (a payment widget, a map), add it to the matching directive in that file.
- **CI**: `.github/workflows/ci.yml` runs lint, types, tests, the build, the function checks and the database tests on every pull request. It has not yet run on GitHub; open a pull request and look at the Actions tab.
- **Integrity check**: once a month an admin can call the `integrityCheck` function (or run `select * from data_integrity_check();`); every count should be 0.

## Automatic function deployment (no terminal)

The Edge Functions deploy themselves from GitHub: whenever anything under `supabase/functions/` changes on `main`, the **Deploy functions** workflow type-checks them and publishes them to Supabase. You set it up once:

1. **Create a Supabase access token.** In Supabase, click your profile picture (bottom left), **Account preferences**, **Access Tokens**, **Generate new token**. Name it "GitHub deploy" and copy it now (it is shown once).
2. **Add two secrets in GitHub.** In your repository: **Settings**, **Secrets and variables**, **Actions**, **New repository secret**.
   - `SUPABASE_ACCESS_TOKEN`: the token from step 1.
   - `SUPABASE_PROJECT_REF`: the part of your Supabase address before `.supabase.co` (for `https://abcd1234.supabase.co` it is `abcd1234`).
3. **Run it the first time.** In the repository open the **Actions** tab, choose **Deploy functions** on the left, **Run workflow**, **Run workflow**. When it shows a green tick, every function is live. From then on it runs by itself.

Function secrets such as `APP_URL` are not part of this. Set them in Supabase under **Edge Functions**, **Secrets**.
Database changes are not deployed from here either: run new files from `supabase/migrations` in the SQL Editor as described below.

## Updating a live system with a new database change

Some updates include a new file in `supabase/migrations/`. The site itself updates by itself when `main` changes, but database changes do not. Without a terminal: open the Supabase dashboard, **SQL Editor**, **New query**, paste the whole contents of the new migration file, and press **Run**. Run new files in date order, once each. Run new files in date order. `20261115000002_profile_self_service.sql` adds the phone number and the self-service "My profile" save; `20261115000003_customer_crm.sql` adds the Customers area (and links every existing booking to a customer); `20261115000004_staff_account_creation.sql` adds the forced password change for admin-created accounts; `20261116000001_porter_pay_and_quick_sale_flight.sql` adds flight details to Quick sale and the Porter pay screen (daily earnings and payouts); `20261116000002_shift_net_of_porter_commission.sql` makes shift reports show sales minus porter commission and stops a shift being closed while a service sold at the desk has no porter. `20261117000001_extra_porters.sql` and `20261117000002_remove_extra_porter_adding.sql` go together: extra porters were added and then withdrawn, so after both only the removal of an already recorded extra porter remains. `20261118000001_supervisor_commission.sql` adds the supervisor commission (GHS 50 by default, set under Settings, Operations): the tick box on a booking and in Sales, the line in the shift report, and the Commissions section for admin and management. `20261119000001_accounts_and_analytics.sql` adds the Accounts section (ledger, receivables, cash book, expenses, profit and loss, payables) and the dashboard analytics for admin and management. `20261120000001_accounts_role.sql` adds the Accounts staff role (for the person who keeps the books): they see only the analytics dashboard and the Accounts section, and must use two-step verification. Until the matching file is applied, those screens show an error.

New or changed Edge Functions (`supabase/functions/...`) must also be deployed before the feature works. `createStaffAccount` is new.

## The super admin (owner account)

One admin account can be the **super admin** (`20261203000001_super_admin.sql`). It is the owner of the system:

- It **cannot be disabled, erased, demoted or given another role by anyone**, other admins included, and it cannot be deleted (this is enforced in the database, so it holds for every screen and function). Its name can be changed. In Staff accounts it shows a "Super admin" badge with no Disable or Erase buttons.
- **Only the super admin can make someone an admin or take admin away from an admin.** Other admins keep everything else, including the roles of every non-admin, Settings, accounts and rosters.
- There can be **several** super admins (`20261223000001_more_super_admins.sql`): a super admin opens **Admin > Staff** and presses **Make super admin** beside any active admin. They keep their own role, and every super admin has the same protection and the same powers, including making more of them. Only a super admin can do this, never an ordinary admin. Until the SQL is run, the button reports that the database update is needed. Until a super admin is set, nothing is different for anyone.

Setting it, or handing it to another admin, is done in the Supabase **SQL Editor** (so whoever owns the database can always recover the account), or by the current super admin from the same editor:

```sql
select public.transfer_super_admin('the-admin@example.com');
```

The person must be an active admin. Run from the SQL Editor it makes that person the **only** super admin (the others become ordinary admins: the way to recover or reset). To add one without touching the others, use `select public.grant_super_admin('the-admin@example.com');`. A signed-in super admin who hands it over steps down; the other super admins are not touched.

## Signing in: email or phone number, and staying signed in

- **Email or phone number.** The Staff portal sign-in takes either. A **phone number** is tried first as a porter's login, then as a staff member's number. Supervisors (and any staff member) can sign in with the phone number saved on their account: it is the one on **My profile** (or on their supervisor directory entry), and an admin can enter it when creating the account (Admin > Staff accounts > Phone). The number is matched to exactly one active account; if two accounts share a number it signs nobody in, so give each person their own. The password is checked by the same sign-in service as an email sign-in, so two-step verification still applies. Function: `staffPhoneLogin` (deployed with the others).
- **Stay signed in on this device** (ticked by default). Ticked: the sign-in is kept on that device (staff stay signed in until they sign out; a porter's session lasts 30 days instead of 12 hours) and the email or phone number is filled in next time. Unticked, for a shared computer: the sign-in ends when the browser is closed, and nothing is remembered. A password reset or switching a porter's login off still ends their sessions at once.
- **Saving the password.** The site never stores a password. After a successful sign-in it asks the browser's own password manager to offer saving it (Chrome and Edge do; other browsers offer on their own), and the box has a **Show / Hide** button to check what was typed.

## Live address: airportassistops.com

The system's address is **https://airportassistops.com** (the domain is registered at Namecheap). The site stays hosted on Cloudflare Pages; the address is wired up like this, once:

1. **Move the domain's DNS to Cloudflare (free).** Cloudflare dashboard > **Add a domain** > `airportassistops.com` > Free plan. Cloudflare shows two nameservers. At Namecheap: Domain List > **Manage** > **Nameservers** > **Custom DNS** > paste those two > save. Wait until Cloudflare shows the domain as **Active** (minutes to a few hours). Do this first if the domain has any email set up, because DNS records must be copied across.
2. **Cloudflare Pages** > `airport-assist-ghana` > **Custom domains** > add `airportassistops.com`, and `www.airportassistops.com`. Wait for **Active**.
3. **Supabase Edge Function secrets:** `APP_URL` = `https://airportassistops.com` and `ALLOWED_ORIGINS` = `https://www.airportassistops.com,https://airport-assist-ghana.pages.dev` (no trailing slashes). Set these before staff use the new address.
4. **Supabase Authentication > URL Configuration:** Site URL = `https://airportassistops.com`. Redirect URLs: `https://airportassistops.com/**`, `https://www.airportassistops.com/**`, and keep the `pages.dev` one while both work.
5. **Everyone signs in once more** at the new address (browsers keep sign-ins per address), and anyone with the site on their phone's home screen adds it again.
6. **Email from the new domain (optional):** add `mail.airportassistops.com` in Resend, paste its records into **Cloudflare DNS** (not Namecheap, once step 1 is done), then set the sender in Admin > Settings > Email to `Airport Assist Ghana <noreply@mail.airportassistops.com>`.

The public website is closed by default, so the bare address opens the Staff portal sign-in (or the dashboard when already signed in).

## Staff-only mode: closing the public website

The public website is **closed by default**: the address of the site (`/`) goes straight to the staff sign-in (or to the dashboard if already signed in). To open it, the **super admin** uses the same switch. For a client who only wants the operational dashboards, leave it closed. The switch is in **Admin > Settings > Public website** (with a confirmation). Anyone with Settings can see whether it is open, but only the super admin can change it (while no super admin has been set, any admin can).

**Theme colour.** **Admin > Settings > Theme colour** (super admin only) sets the colour of the staff dashboards, porter page and sign-in card: six ready-made colours (green, teal, blue, gold, plum, crimson) or any custom colour. Choosing previews it on that screen; **Save theme colour** makes it the colour everyone sees. It is stored as the public setting `theme_color` (a preset name or `#rrggbb`) and remembered in the browser so the page does not flash the old colour on load. The public website keeps its own gold and navy look. Charts keep their fixed green series.

When it is closed:
- The home page, booking, payment and privacy pages (`/`, `/book`, `/pay`, `/pay/return`, `/privacy`) send visitors to the staff sign-in. Sign-in, forgot password and reset password still work, and every staff dashboard is untouched.
- The booking, guest photo upload, discount check and online payment functions refuse requests from the public (staff at the desk can still make bookings). Bookings already made, and their payments, are not affected.
- The last answer is remembered in the visitor's browser, so a closed website never flashes open while the setting loads. If the setting cannot be loaded at all, the website stays closed.

No database update is needed for this.

## Porter logins and the porter dashboard

Porters sign in at the same page as staff (`/login`) with their **phone number and a password**, and land on their own page (`/porter`): today's shift and jobs, their shifts from the roster, all their jobs, their earnings, and a **Mark done** button on each job. They see only their own work, and no passenger phone number, email or ID photo.

Porters are not accounts of the sign-in service. Each has a row in `porter_logins` (salted password hash, never the password), and the three functions `porterLogin`, `porterApp` and `managePorterLogin` do the rest. The porter session is a signed token that lasts 12 hours and is signed with a key made from `SETTINGS_ENCRYPTION_KEY`, so that key must be set (it already is if the Admin Settings page works).

- **Giving a porter a login:** Admin > Porters > **Give login**. A temporary password is shown **once**, with a button that copies a ready message to send. The porter must choose their own password the first time they sign in. The number they sign in with is the one on the porter register.
- **Forgotten password:** Admin > Porters > **Reset password** makes a new temporary one. This also signs the porter out everywhere.
- **Switch login off / Remove login:** ends their access at once.
- **Marking a job done** stamps the porter's own entry on the booking (shown to the office as "Marked done 10:42"). It does not complete the booking and does not change what the porter is paid; the supervisor still completes the booking, and only completed bookings count towards earnings.
- **Limits:** 8 wrong attempts per phone number and 30 per network address in ten minutes, then a ten-minute pause.
- The database change is `supabase/migrations/20261204000001_porter_logins.sql` (run it in the SQL Editor if it is not applied automatically).

## Shift rosters (supervisors and porters)

Management menu > **Shift roster** (also under Admin, and read-only for supervisors). It makes the monthly roster in the same layout the team uses on paper: four shifts, each day Morning (M), Night (N) or Off (O), with the head supervisor (H. SUP) mark moving on every five days for supervisors. Saturday and Sunday rows are shaded (green for supervisors, blue for porters), only for looks. Run `supabase/migrations/20261127000001_shift_rosters.sql`, `20261128000001_roster_named_people.sql` and `20261128000002_roster_edit_people.sql` and `20261129000001_roster_member_order.sql`, `20261130000001_roster_clear_marks.sql`, `20261201000001_roster_link_account.sql` and `20261201000002_roster_pick_up_people.sql` first. `supabase/one-off/real_roster_names_nov_2026.sql` adds the real November 2026 names (and `roster_paper_name_order.sql` puts them in the paper order) (kept out of the migrations folder on purpose).

- **Who can make and change rosters:** the task "Make and change shift rosters" (`rosters.manage`). The General manager and the Operations manager have it; an admin can give it to any other role under Settings > Roles and tasks. Management without the task, and supervisors, can only read.
- **The first roster** asks which shift works the morning on the 1st (and, for supervisors, the first day of the H. SUP mark). Every later month carries on from the last: the same pattern, the same people in the same shifts, new supervisors and porters added to the smallest shift, people who have left dropped.
- **Reshuffling:** move anyone to another shift with the list beside their name, take them off, press **Reshuffle** to spread everyone evenly at random, or **Change who starts** to start the pattern with another shift. Changes to a month apply to the whole month. Past months are fixed.
- **The Supervisors directory** (and so who can be assigned to a booking) follows the supervisor accounts by itself (`20261202000001_supervisor_directory_follows_accounts.sql`): an active supervisor account always has an entry, their name and email follow the account, and a disabled account's entry becomes inactive. The migration also adds the entries for supervisors who were missing.
- **Who is on it:** supervisors are the active supervisor accounts; porters are the active people on the porter register (Admin > Porters). Supervisors who do not have a login yet can be on it by name.
- **Picked up automatically:** a supervisor account that is made (or a person made a supervisor), and a porter added to the porter register, are put on the roster of this month and every later month that exists, in the smallest shift (in the place of a name-only entry with their name, if there is one). A name that is changed in the porter register or on the account follows to the rosters. Past months are left alone, and nobody is taken off by this: people who leave are dropped when the next month is made.
- **Logins for supervisors on the roster by name:** an admin sees **Create logins for supervisors** under the supervisor roster. Type an email next to each person (the name can be corrected first) and press **Create logins**: each gets an account with a temporary password (shown once, with a **Copy all** and a **Print a slip for each**), and the name on the roster becomes the account, in the same shift. People with no email typed are left as they are. Only an admin can do this, because only an admin creates accounts.
- **Adding people as needed:** under "People and shifts", **Add a supervisor** (or **Add a porter**) takes a name and a shift. A name that matches a supervisor account or a porter on the register adds that account instead, so nobody is on a roster twice. The pencil corrects a name that was typed in. When a supervisor's account is made later, "Add people who are missing" puts the account in the place of the name, in the same shift. The Operations manager, the General manager and admin can all do this.
- **Admin corrections:** an admin can also correct who was on a past month (add, move, remove, correct a name). The pattern of a past month, reshuffling it, and deleting it stay locked for everyone.
- **Print:** On screen the sheet also colours the morning and night cells and marks today; the printed page stays plain like the paper roster. "Print or save as PDF" opens the sheet in its own tab as one A4 page in the paper roster's layout: the shaded weekend rows and the month bar (printed even when the print dialog's "background graphics" is off), bold H. SUP days, and the names in the order they were put on the roster. No margin is left for the browser to print its own date and address. "Download for Excel" gives a spreadsheet file.

## Known limits and follow-ups

See `docs/PLATFORM_AUDIT.md` section "Status after the fixes" for the finding-by-finding list. In short:

- **No data was migrated** by design. If you later need old bookings, export them from Base44 and import into `bookings` with a one-off script.
- **SMS verification codes are not available**, only authenticator apps. Adding SMS needs a phone provider (Twilio or similar) configured in Supabase.
- Four stock photos on the home page still load from Unsplash, and a fallback image from Wix; replace them if you want no third-party image hosts.
- Supabase's free plan pauses projects after a week of inactivity and has no automatic backups. For a live business, use the Pro plan and enable daily backups.
- **Not built, because they need an account, a provider or a decision from you:** SMS or WhatsApp alerts, refunds made from this system back to a card (a refund is made in the Paystack dashboard), a cancellation and refund policy for the website to apply automatically, passenger self-service changes to a booking, VAT/levy fields and tax-invoice numbering, and a monthly period close.
- The per-customer discount limit can still be exceeded by two simultaneous bookings from the same customer.
- Flight date and time are validated but still stored as text; foreign keys between tables are not enforced (the integrity check watches for broken links instead).

## Sign-up emails and Google sign-in (Supabase dashboard)

**Email look.** The emails people get when they sign up or reset a password come from Supabase's sign-in service, not from this website, so their design is set in the dashboard. Ready-made branded versions are in `supabase/templates/`. In **Authentication > Emails > Templates**, open each template, paste the matching file into **Message body**, set the **Subject**, and save:

| Supabase template | File | Subject |
|---|---|---|
| Confirm signup | `confirmation.html` | Confirm your email for Airport Assist Ghana |
| Reset password | `recovery.html` | Reset your Airport Assist Ghana password |
| Magic link | `magic_link.html` | Your Airport Assist Ghana sign-in link |
| Change email address | `email_change.html` | Confirm your new email address |
| Reauthentication | `reauthentication.html` | Your Airport Assist Ghana confirmation code |

The sign-up email has a **Confirm my email** button and also shows a 6-digit code, and the website accepts either. The sender still reads "Supabase Auth" until you set up your own SMTP sender under **Authentication > Emails > SMTP Settings** (Admin > Settings > Email shows the values to use).

**Google sign-in.** It only works once Google is switched on in Supabase, and until then the website hides the "Continue with Google" button. To turn it on:
1. In Google Cloud Console, create an OAuth client (type **Web application**). Under **Authorized redirect URIs** add `https://<your-project-ref>.supabase.co/auth/v1/callback` (Supabase shows the exact address on the Google provider page).
2. In Supabase, **Authentication > Sign In / Providers > Google**: switch it on and paste the **Client ID** and **Client Secret**. Save.
3. In **Authentication > URL Configuration**, make sure the website address is in the Redirect URLs, for example `https://airport-assist-ghana.pages.dev/**`.
The button appears on the sign-in and sign-up pages by itself within a minute of saving.

**One porter, one passenger (run once in the SQL Editor).** Run `supabase/migrations/20261120000002_one_porter_per_passenger.sql`. After it, a porter handles exactly one passenger and earns the porter commission (GHS 30) once for that job, on every service including meet and assist. A booking or desk sale with 3 passengers needs 3 different porters, and a shift report cannot be submitted while a desk sale has fewer porters than passengers. Only the supervisor gets the separate GHS 50 commission, and only on a meet and assist. Porters already recorded on older bookings are left as they were.

**Supervisor commission is automatic (run once in the SQL Editor).** Run `supabase/migrations/20261120000004_automatic_supervisor_commission.sql`. Every meet and assist now earns the supervisor GHS 50 (the Supervisor commission setting) automatically when its first payment is recorded, so nobody has to tick it. It is taken off the day's takings in the shift report, but supervisors still record the full amount of cash. Porter Service Only earns none, and a cancelled or no-show booking loses it unless it is already in a submitted shift report. It applies to bookings paid from now on.

**A meet and assist does not always need a porter (run once in the SQL Editor).** Run `supabase/migrations/20261120000003_meet_assist_no_porter.sql` after `20261120000002_one_porter_per_passenger.sql`. Staff can now mark passengers on a meet and assist as needing no porter: on a desk sale, choose "No porter needed" for that passenger; on a website booking, use "No porter needed" in the Porters & Commission panel. No porter commission is paid for those passengers and they do not hold up the shift report. Porter Service Only always needs a porter for each passenger.

**Booking page and package wording (run once in the SQL Editor).** Run `supabase/ensure_all_services.sql` (a one-off script, not a migration). It makes sure all four services exist and are switched on for the booking page (any that is missing is added at the standard price), updates what each includes (the wording passengers see) and removes the "not included" lists; the names and prices of services that already exist are not touched. Passengers now book on their own page, `/book`, with no dashboard around it: they pick a service, enter flight and traveller details, review, and only then sign in or create an account. Their answers are kept through signing in and a refresh, and the browser's Back button goes to the previous step. Passengers can view prices in GHS or US dollars: see the next note for how dollar prices are set. Payments and reports stay in cedis.

**Email confirmation at sign-up is off until a super admin switches it on.** The website works with either setting: while **Confirm email** is off in Supabase (Authentication > Sign In / Providers > Email), a new passenger is signed in as soon as they create their account. When the mail server works (Admin > Settings > Email, and the same details in Supabase > Authentication > Emails > SMTP Settings), turn **Confirm email** on and new accounts will be asked to confirm their email by link or 6-digit code. Accounts that are stuck waiting for a confirmation email can be confirmed by hand in the SQL Editor: `update auth.users set email_confirmed_at = now() where email_confirmed_at is null;`

**Passengers do not have accounts (run once in the SQL Editor).** Run `supabase/migrations/20261122000001_guest_booking_email.sql`. A passenger now books on the website with just their email address and phone number: there is no sign-in, no passenger dashboard and no registration. Everything about the booking is emailed to the address they gave: the confirmation, who their supervisor is (with a phone number), when the service starts, is completed or is cancelled, and a receipt for each payment or refund. Staff sign in at `/login` as before. While email is not yet working the emails are kept as failed deliveries (Admin > Email) and can be sent again once it is; the booking page tells the passenger the desk will phone them if no email arrives. Passenger ID photos are uploaded through a single-use link; photos that are never attached to a booking are deleted automatically after a few days. Ratings and reviews by passengers stop, because they needed an account.

**Actual dollar prices (run once in the SQL Editor).** Run `supabase/migrations/20261122000002_package_usd_price.sql`. Management then types a **Price in US dollars** for each service under Admin > Service Packages. The GHS | USD switch on the booking page and home page appears only once at least one service has a dollar price, and a service with none is shown in cedis. There is no exchange rate: the dollar figure is the service's own dollar price (3 passengers is 3 times it, and a discount takes the same share off). Bookings, payments, reports and receipts stay in cedis.

**Double-entry books for the accountant (run once in the SQL Editor).** Run `supabase/migrations/20261123000001_accounting_books.sql` (safe to run again). The Accounts section then opens on a home screen with the balances and a to-do list, and gains:

**Admin can add services (run once in the SQL Editor).** Run `supabase/migrations/20261124000001_admin_adds_services.sql` (safe to run again). It must be run **before** anyone adds a new service, because until then the database only accepts the four original service codes. After it, an admin opens **Admin > Service packages > Add a service** and fills in the name, whether it is a **meet and assist** or a **porter service**, arrival, departure or (porter services only) both, the price in cedis (and dollars if wanted), a one-line summary and what is included. The service appears on the booking page, the supervisor's Quick sale, the home page cards and the dashboard charts as soon as it is saved and switched on.

**Roles and tasks (run once in the SQL Editor).** Run `supabase/migrations/20261125000001_staff_roles_permissions.sql` (safe to run again). Until it is run the site works exactly as before. After it, an admin opens **Admin > Settings > Roles and tasks** to create roles and choose the tasks each may perform, and gives a role to a person there or under **Staff accounts** (new accounts are created with a role too).

**The back office as a phone app (nothing to run).** The website is now an installable app (a "progressive web app"), so staff can put the back office on their phone like a normal app, on both iPhone and Android, with no app store.

- **Android (Chrome):** open the site, sign in, and tap **Install the app** on the card at the top, or the browser's menu > Install app.
- **iPhone / iPad (Safari):** open the site, tap **Show me how** on the card and follow the three steps: Share > Add to Home Screen > Add. (iPhones have no install button, so this is the only way.)
- It opens full screen with the Airport Assist icon, starts faster, and still opens when the signal is poor (it shows the last saved screen after a few seconds). It tells people when they are offline and when a newer version is ready (tap **Refresh**). An installed iPhone app has no pull-to-refresh, so it gets a Refresh button in the top bar.
- Only the app's own files are kept on the phone. Bookings, payments and every other piece of business data always come live from the server and are never stored on the phone, so signing out or losing a phone does not expose data, and nothing saved offline can go missing.
- **Not included yet:** push notifications (a phone buzz when a booking arrives). Those need an extra service and keys, and on iPhone only work for an installed app. Booking alerts still show in the app and by email.

**Email to management about new website bookings (no setup beyond email itself).** When a passenger books on the website, everyone in management and admin gets the in-app "New Booking Created" alert as before, and now **an email too, only to people whose role includes "Assign supervisors to bookings"** (admin always; the General manager and Operations manager by default; choose per role under Admin > Settings > Roles and tasks). Desk sales by supervisors are not emailed, a disabled account is never emailed, and each person gets one email per booking. It needs email to be working (Admin > Settings > General > Email). Until the roles SQL update is run, only admins receive it.

- **Ready-made roles:** General manager (everything Management had), Operations manager (bookings, customers, porter pay, commissions, ratings, shift reports and the leaderboard, but no Accounts section and no revenue figures) and Accounts manager (the Accounts section and the dashboard analytics). Existing Management people become General managers and the Accounts login becomes an Accounts manager, so nobody's access changes until an admin changes it.
- **Tasks an admin can give:** look at the Accounts / record in the Accounts; revenue figures and dashboard charts; the Commissions list; shift reports; the leaderboard; ratings and reviews; assigning supervisors to bookings; refunds, write-offs and adjustments; the Customers area; Porter pay. Settings, Staff accounts, Service packages, Lounges, Discounts, Email and the porter register stay admin-only.
- **Enforced in the database,** not just hidden in the menus: a role without a task is refused by the system if someone types the address or calls it directly. Two-step verification still applies to every staff role. Admin can always do everything.
- A role can be deleted only when nobody holds it; the three ready-made roles can be edited but not deleted.

- **Meet and assist** works like Full Arrival, Full Departure and Departure Priority: a porter is optional and the supervisor earns the meet and assist commission automatically.
- **Porter service** works like Porter Service Only: a porter for every passenger and no supervisor commission.
- A service's **code** (made from its name) can never be changed, because bookings point at it. To retire a service, switch it off; existing bookings keep working.
- The home page keeps the photos and wording of the four original services, now with the price from this list; a new service gets a plain branded header instead of a photo.

- **Books:** the journal, a general ledger per account, the trial balance and the chart of accounts. Every payment, refund, expense, porter and supervisor commission, payout and transfer already recorded becomes a balanced entry by itself; nothing has to be re-entered. Manual entries (opening balances, the owner's money in or out, corrections) must balance before they post.
- **Statements:** the balance sheet next to the profit and loss.
- **Money:** Banking (cash banked, card and mobile money settlements, corporate customers paying, and a reconcile check against each statement), and shift report review (accept, or query with a note).
- **Payables:** supervisor commission owed per supervisor, and recording it as paid (choose cash for commission kept from takings).
- **Close month:** a checklist, a one-click month pack (a ZIP of CSV files for the outside accountant), and closing the month so nothing dated in it can be added, changed or cancelled. Only an admin can reopen a closed month, with a reason that is kept in the audit log.

The books are on a cash basis: revenue counts when money is received, so an unpaid booking or a write-off has no entry. To start from real balances, post one journal entry on the first day with the bank, cash and mobile money balances against Owner's capital.
