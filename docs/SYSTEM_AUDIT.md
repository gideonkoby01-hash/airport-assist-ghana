# System audit and clean-up (30 December 2026)

Auditor's stance: independent review of the whole system as it stands today (website, database and its security rules, Edge Functions, build and test set-up, documents). It builds on `docs/PLATFORM_AUDIT.md` (how the business should operate) and `docs/SECURITY_AUDIT.md` (secrets, access, headers, dependencies) and does not repeat them.

**What this is and is not.** A static review plus everything that could be run in a build container: lint, types, 193 website tests, 150 Edge Function tests, the SQL tests, a production build, a catalogue scan of the database security rules, an automated accessibility scan of the sign-in and password pages, and a search for unused code. Nothing was run against your live Supabase, Cloudflare or Hubtel accounts, so anything about backups, plan limits, real data volume or provider settings is marked **check**.

## 1. What was cleaned up

| Area | Before | After |
|---|---|---|
| Source files nothing used | 44 (template components such as accordion, carousel, sidebar, chart, calendar, resizable; two hooks; a Google icon; an old sign-in helper) plus 8 orphan type stubs | removed |
| Edge Functions nobody calls | 6 (`inviteStaff`, `submitStaffRequest`, `processStaffRequest`, `notifyManagementBooking`, `notifyShiftReport`, `setSupervisorCommission`) and the `invitePlan` module only they used | removed |
| Dead helper code | an old reference generator (`AAG-YYMMDD-XXXX`), a second porter-commission formula and shift-hours helper in `packages.js`, ten unused constants and functions in the website code | removed; about twenty exports that were public only by habit made private |
| Packages | 52 runtime + 23 dev | 26 runtime + 20 dev (26 unused UI packages, `nitro`, an unused ESLint plugin and a duplicate type package gone) |
| Lines | | **5,432 deleted, 186 added** |

`AUDIT.md` (written for the earlier Base44 version, naming functions and paths that no longer exist) was deleted; its points were either fixed since or are carried into section 3 below.

## 2. Errors found and fixed

| # | Finding | Fix |
|---|---|---|
| E1 | **Known-vulnerable mail library in the server.** The SMTP sender used `nodemailer` 6.9.16, which has four advisories (mail routed to an unintended domain, header and SMTP command injection). | Upgraded to 11.4.1; the 9 SMTP tests (real send to a local mail server, verify, TLS, bad login) and all 150 function tests pass. `smtp-server` (test only) upgraded too. |
| E2 | **A porter's commission was shown from a hard-coded GHS 30** in the shift report header and as the fallback total on the Admin and Management dashboards, so it would be wrong the day the rate in Settings changes. | The header now just says "Commission"; the fallback adds up the commission stored on each job. The constant is gone. |
| E3 | **14 database helper functions could be called by anyone holding the public key** (who is this person, is this month closed, what shift is this moment in, may I open this file, and six trigger functions). None leaks money, but they are free probing tools. | Closed to visitors (`20261230000001_audit_hardening.sql`). A new SQL test fails the build if any security-definer function other than `get_public_settings` and `app_role` is open to visitors again. |
| E4 | No index on a booking's flight date or status, or on payments by time, which the daily screens filter on. | Three indexes added in the same file. Harmless now, matters as history grows. |

Checked and **clean**: ESLint with warnings on, types, no `console.log` or `debugger` in the website, no hard-coded secrets, no `eval`; `Math.random` only names a realtime channel; the single `dangerouslySetInnerHTML` (roster sheet) goes through an HTML-escaping helper; every table has row-level security; every security-definer function fixes its `search_path`; the "disabled account" rule is restrictive on all 21 tables it covers; production dependencies report **0** vulnerabilities; all 37 remaining Edge Functions type-check; the sign-in and password-reset pages pass an automated WCAG 2.1 AA scan on phone and desktop.

## 3. Findings that still need a decision, in priority order

**High**

1. **Admins can edit or delete money records directly.** The rule `payments_admin_write` (and the same for bookings) lets any admin change or remove a payment through the API. Triggers and the audit log record it, and the new System logs screen shows it, but nothing prevents it. *Suggest:* make `payments` append-only for everyone (corrections only through refund or write-off entries, which already exist), and send booking edits through functions only. This is the single biggest fraud and error control still missing.
2. **Backups and recovery (check).** Nothing in the project proves a backup exists or has been restored. The Supabase free plan has none and pauses after a week idle. *Suggest:* Pro plan with point-in-time recovery, one rehearsed restore into a second project, and a weekly export of bookings, payments and payouts to a place you control.
3. **The six deleted functions are still deployed.** Removing a file from the project does not remove the function already running in Supabase. *Do this:* Supabase > Edge Functions > delete `inviteStaff`, `submitStaffRequest`, `processStaffRequest`, `notifyManagementBooking`, `notifyShiftReport`, `setSupervisorCommission`. All six required sign-in, so this is tidiness more than an emergency, but an endpoint nobody uses is attack surface for nothing.
4. **Nobody is watching the system (check).** The `health` function exists, but no uptime monitor calls it and there is no error tracker. A failed payment webhook or a stuck email queue would go unnoticed until a person complains. *Suggest:* a free uptime monitor on `/health`, an error tracker for the website and functions, and a daily check that emails and texts are not piling up in "failed".

**Medium**

5. **Dates and times of flights are stored as text** and bookings link to payments by a text reference with no foreign keys. A typo cannot be caught by the database, and a deleted booking can leave orphan payments (the integrity check finds them, nothing prevents them). *Suggest:* real `date` and `time` columns and foreign keys, done as one careful migration.
6. **Money rules live in three places** (SQL, Edge Functions, website). This session alone changed the commission rule in the database, a function and four screens. *Suggest:* the database is the only place that calculates; screens show what the server returns.
7. **No automated test of the screens.** The 193 website tests cover logic, not pages; the SQL and function tests are strong. *Suggest:* a small browser test run in CI for the four paths that matter (staff sign-in, desk sale, mark porter paid, shift report).
8. **Leftovers from passenger accounts:** the `cancelMyBooking` and `submitBookingRating` functions and their screens (passengers cannot sign in any more), the `/pending` page and `account_requests` table, and the `set_supervisor_commission` database function (only tests call it). *Suggest:* remove in one tidy migration after you confirm none is wanted back. I did not drop database objects without your word.
9. **Two very large screens** (`BookingForm` 821 lines, `AdminSettings` 673) are hard to change safely. Split when next touched.
10. **Build-tool advisories.** `npm audit` shows 56 findings, all in the email-template builder (`mjml`) and test tooling. None is shipped to browsers or servers. Re-check when a fixed `mjml` is released.

**Low**

11. Authenticated screens were not scanned for accessibility (the scan needs a signed-in session). Run one per role.
12. All time logic assumes Ghana time equals UTC, which is true and stable; keep it in mind if a second country is ever added.
13. `MIGRATION.md` has grown to a long mix of set-up, release notes and one-off steps. Split it into a set-up guide and a dated change log.
14. The sign-in token is stored in the browser, as Supabase does by default; the enforced Content-Security-Policy is the protection. Keep the policy strict when adding scripts.

## 4. Controls worth adding for a cash business

- **Two people for payouts.** Porter pay and supervisor commission payments are recorded by one person; require a second person to approve above a limit, or review a weekly summary.
- **Daily close.** One screen that shows, per supervisor, expected cash, cash counted and the variance, with a flag on any variance over a set amount (the data exists in the shift reports).
- **Alerts on exceptions.** Notify an admin when a payment is refunded or written off, a discount over a set size is used, a month is reopened, or a booking is completed with a zero balance by someone other than the assigned supervisor.
- **A second super admin and a rehearsed handover** (now possible), so one lost phone cannot lock the business out.
- **Monthly integrity run.** Run the integrity check on the first of the month and file the result with the month pack.

## 5. What was not covered

Live provider settings (Supabase auth rules, Cloudflare headers as deployed, Hubtel and Paystack accounts), real data, performance under load (volume is about 50 bookings a day, which this design handles comfortably), and the owner-only items listed at the end of `docs/SECURITY_AUDIT.md`.
