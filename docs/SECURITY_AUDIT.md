# Security audit (December 2026)

A full pass over the five areas below. What was checked, what was found, what was changed, and what only the owner can do.

## 1. Secrets and environment

- No secret is in the code or in the git history (searched every commit for Paystack, Resend and Supabase service keys, JWTs, private keys and `.env` files).
- `.env` files are ignored. `.env.example` holds placeholders only and is now tracked so a new setup can copy it.
- The only key in the browser is the Supabase anon key, which is public by design; row-level security protects the data.
- Provider keys (Resend, Paystack, Hubtel, SMTP password) are saved through Admin > Settings, stored encrypted in the database, and never sent back to the browser.

## 2. Authentication and access

- Every table has row-level security (the finance tables enable it in a loop, which a quick search misses). Anonymous access to private data is revoked. The photo bucket is private and files open only through a signed link checked by a database rule.
- Every function either checks the caller's role or permission, or is a public booking/payment function limited by the public-site switch and per-address rate limits. The scheduled functions need the shared `CRON_SECRET` (compared in constant time); the Resend and Paystack webhooks verify their signatures.
- Roles: passenger bookings are created only by the server; staff roles come from `profiles.role`, which no browser can write. Settings, keys and the theme are super-admin only.
- Porter passwords use PBKDF2-SHA256 with a random salt and 210,000 rounds. Staff passwords are handled by Supabase Auth. Porter and phone sign-in are rate limited per network address and per phone number and give the same reply for every failure.

## 3. Input and API protection

- User text reaches HTML only through React (escaped) or through the print and email builders, which escape every value (tests cover a `<script>` in a package name). The only `dangerouslySetInnerHTML` outside the charting library renders the roster sheet, built by the same escaping helper.
- Functions cap the request size, validate every field, hide internal errors behind a request id, and rate limit by address or account.

## 4. Configuration and headers

- CORS allows only the website address (`APP_URL`) and `ALLOWED_ORIGINS`.
- `public/_headers` now **enforces** the Content-Security-Policy (it was report-only) and adds `Strict-Transport-Security`. Together with no-framing, no-sniffing, a strict referrer policy and a locked permissions policy. The policy was tested against the sign-in page, the dashboards, Admin > Settings, the public site and the booking page with no violations.
- No debug mode or source maps in the production build; the service worker never caches data from the API.

## 5. Database and dependencies

- Removed 17 packages that nothing used: a Stripe pair, a form resolver, and libraries left over from the original template (dates, maps, 3D, animation, editors, PDF). Three of them carried known problems (`zod`, `jspdf` with `dompurify`, `react-quill-new` with `quill`).
- Upgraded `react-router-dom` 6 to 7 to close four advisories (two open redirects, a ReDoS, a hydration issue). `npm audit --omit=dev` now reports **0 vulnerabilities**. The remaining findings are in build and test tooling only; none of it ships to the browser.

## Only the owner can do these (Supabase and Cloudflare dashboards)

- Supabase > Authentication: set a minimum password length of 10 or more, and switch on leaked-password protection if the plan offers it.
- Supabase > Authentication > Attack protection: turn on CAPTCHA for sign-in if bots appear.
- Keep `SETTINGS_ENCRYPTION_KEY` and `CRON_SECRET` backed up outside the project, and rotate any key that has been pasted into a chat or email.
- Turn on two-factor sign-in for the GitHub, Supabase, Cloudflare, Resend and Namecheap accounts.
