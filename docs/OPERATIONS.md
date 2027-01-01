# Operations guide

## What you need
- Postgres 16 (managed or self-hosted) and a place to run one Node 22 container.
- An SMTP account for email (sign-up confirmation, password reset, invitations). Without `SMTP_URL`, emails are only written to `identity.outbox` and **nobody receives them**: fine for a demo, not for customers.
- A scheduler that can call one URL every minute and one daily.
- Optionally, a Stripe account for card payments; see "Payments" below.

## Configuration (environment)
| Variable | Required | Meaning |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection. The role must be able to `set role authenticated` (a superuser, or a member of that role). |
| `APP_URL` | yes | Public base URL, used in email links. |
| `CRON_SECRET` | yes | 16+ characters. Bearer token for `/api/cron/renewals`. |
| `SMTP_URL` | for email | e.g. `smtps://user:pass@smtp.example.com`. |
| `MAIL_FROM` | no | Sender shown on email. |
| `RETENTION_DAYS` | no | Days a closed company stays before deletion. Default 90, minimum 30. |
| `BILLING_INSTRUCTIONS` | no | Text shown with unpaid invoices (bank details). |
| `INVOICE_SELLER` | before billing | Your business name, address and tax number, printed on customers' invoices (`\n` starts a new line). Ask your accountant what your country requires. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | for cards | Both are needed for "Pay by card" to appear. |
| `STRIPE_API_BASE`, `DNS_SERVER` | **never in production** | Point payments and domain checks at test stand-ins. Leave unset. |
| `WEBHOOK_ALLOW_PRIVATE` | **never in production** | Set to `1` only in automated tests, to let webhooks reach `http://127.0.0.1`. Leaving it on lets customers point webhooks at your internal network. |

## Deploy
```bash
docker compose up -d --build        # db + migrations + app on :3000  (needs POSTGRES_PASSWORD, CRON_SECRET in .env)
```
Or build the image and run it anywhere with the variables above. Put it behind HTTPS (the session cookie is `Secure` in production). Run `bash scripts/migrate.sh` (with `DATABASE_URL`) on every release **before** starting the new version; it applies each migration once, in one transaction.

### Roles on a managed Postgres
Migrations create `anon` and `authenticated` roles if missing. If your host doesn't allow `CREATE ROLE`, create them first and grant `authenticated` to the app's login role: `grant authenticated to app_user;`.

## First platform admin
Sign up in the app, confirm the email, then:
```bash
DATABASE_URL=... bash scripts/make-staff.sh you@yourcompany.com super_admin
```
`/platform` then appears. Roles: `super_admin` (everything), `billing` (invoices, suspend/reactivate), `support` (read-only), `technical`.

## Scheduled jobs
Two calls, both with `Authorization: Bearer $CRON_SECRET`:
- **Every minute:** `POST /api/cron/webhooks`, which sends due webhook deliveries, retries failures, writes the repeating tasks that are due where each branch is, plans repeating inspections, and tries failed emails again (six times in a day). Needed even if nobody uses webhooks.
- **Daily:** `POST /api/cron/renewals` (below).

## Daily job
```bash
curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" "$APP_URL/api/cron/renewals"
```
It is safe to run repeatedly. It: invoices subscriptions whose period ended; applies scheduled plan changes; marks unpaid companies past-due, then read-only after 7 days; escalates late tickets and tasks; releases lapsed territory reservations, activates and expires agreements and sends renewal reminders; reminds people about equipment services and skills that need checking again; gives each role the training it needs and reminds people of dates; emails new invoices, late notices and receipts to each company's billing contacts (the owners, if none are set); emails due scheduled reports; delivers webhooks; deletes companies past their retention period. If it stops running, nobody is invoiced and nobody is suspended.

Both calls answer **500 if any job failed**. The others have still run. `/platform/health` shows each job's last run and its error, and turns a job red when it has been quiet for too long.

## Payments
Invoices are issued automatically at the plan's price. Without Stripe keys, customers pay by bank transfer and a billing admin presses **Mark paid** in `/platform/invoices`, which reactivates the company.

**Turning on cards (Stripe):**
1. Set `STRIPE_SECRET_KEY` (start with a `sk_test_` key).
2. In Stripe, add a webhook to `$APP_URL/api/webhooks/stripe` for `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `checkout.session.expired`. Put its signing secret in `STRIPE_WEBHOOK_SECRET` and restart.
3. Pay one invoice with a Stripe test card. It should turn to Paid by itself. Then switch to live keys and the live webhook's own secret.

Card details never reach this app: customers pay on Stripe's page. An invoice is marked paid only by a signed message from Stripe whose amount and currency match. Currencies without cents (such as JPY) can't be paid by card.

**Check these by hand.** The log line `[billing] checkout ...: mismatch` means the amount didn't match the invoice; `duplicate` means an invoice that was already paid was paid again. In both cases Stripe holds money that the app didn't apply, so refund it in Stripe. Make refunds from `/platform/invoices/[id]`: that sends them to Stripe and records a credit note. Refunds and disputes made directly in Stripe are not written back to the invoice.

Franchise royalties are a different ledger (`statements`, `partner_payments`). The platform never collects them; partners' payments are recorded by the brand.

## Single sign-on
A customer sets this up under **People → Single sign-on**; you have nothing to configure except a correct `APP_URL`.
1. They create a web application (OpenID Connect) in their provider with the redirect address shown on the page, then enter the issuer address, client ID and client secret.
2. They add their email domain, publish the DNS TXT record shown, and press Check. Until a domain is proved, nobody can sign in this way.
3. They choose Allowed or Required, and whether new people are added with a role or refused unless invited.

When it's required, company owners can still use a password, so a broken provider can't lock everyone out. 

OpenID Connect and SAML 2.0 both work. For SAML the customer pastes their provider's metadata, or its address, and gives their provider ours: `APP_URL/api/auth/saml/metadata`. Changing `APP_URL` changes that address, so every SAML customer would have to update their provider. Answers must be signed with SHA-256; encrypted answers, signed requests and single logout aren't supported. Signing certificates expire: the settings page shows the date, and saving the provider's new metadata replaces the old one. A refused answer is logged as `[saml]` with the reason, never with its contents.

## Offline inspections
Inspectors open `/offline` once while connected and save their inspections. The page then opens without a connection (it needs HTTPS). Answers and photos stay in that browser until they sync, so clearing its data before syncing loses them. If someone else finished the same inspection first, theirs stands and the device says so.

## Devices
Create an API key with **Send device data** under Integrations. Send `Authorization: Bearer <key>`; the limit is 120 requests a minute per key.
```bash
curl -X POST -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" "$APP_URL/api/v1/devices/punches" \
  -d '{"punches":[{"id":"t1-000123","branch":"HB1","staff":"1042","at":"2026-03-01T09:00:00Z","direction":"in"}]}'
```
```bash
curl -X POST -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" "$APP_URL/api/v1/devices/printers" \
  -d '{"branch":"HB1","name":"Front desk","status":"warning","toner":12,"paper":40}'
```
`direction` can be `in`, `out` or `toggle`. Each punch `id` counts once, so a terminal can safely resend. Printers must first be added in the app. Never send fingerprints, faces or templates made from them.

## Payroll
Pay runs stop at **gross** pay: hours, overtime, paid leave, salary and adjustments. No tax, contributions or payslips. The person who prepares a run can't approve it, and time in an approved run is locked. Check the overtime rule in the pay settings against local law. The CSV on an approved run is what your payroll provider needs.

## Languages
English and Spanish. People choose under the sign-in form or in the sidebar, and emails follow their choice. The text lives in `lib/i18n-es*.ts`; `npm test` fails if any screen text or message has no Spanish. Pages that people outside the company see, such as the franchise enquiry form, have the same switch.

## Backups and recovery
```bash
DATABASE_URL=... BACKUP_DIR=/var/backups/nm KEEP_DAYS=30 bash scripts/backup.sh     # nightly; copy off the server
DATABASE_URL=...new-empty-db bash scripts/restore.sh /var/backups/nm/nm-....dump
```
Uploaded files live in the database, so a database backup covers them. **Test a restore into a scratch database before you rely on it**, and after every migration that changes tables. For point-in-time recovery use your provider's WAL archiving.

## Monitoring
- `GET /api/health` returns 200 when the app can reach the database, 503 otherwise. Point an uptime monitor at it.
- `/platform/health` (platform staff) lists background jobs, email that failed (with a button to send it again) and webhooks.
- Logs go to stdout. Database errors that aren't user mistakes are logged as `[db]`; failed mail as `[mail]`.
- Watch: `[billing]` lines (a payment that needs you), failed cron runs, `identity.outbox` rows with `sent_at is null` for more than a few minutes, and open invoices past due.

## Public pages and ready-made forms
Terms, privacy and about texts are written in `/platform/pages`, in English and Spanish. Ready-made checklists and inspection forms for each industry are kept in `/platform/forms`; a company that uses one gets its own copy, so later changes don't affect it.

## Data lifecycle
- **Close**: an owner presses *Start closure* (Plan & billing). The workspace stays readable and exportable (one JSON file with every table and the uploaded files as base64, plus CSV reports). Keys, webhook secrets, join codes and people's private screen settings are not in it.
- **Delete**: after `RETENTION_DAYS` the daily job deletes the company's data, in every table. SaaS invoices are copied to `retained_invoices` first; the audit log (field names only) is kept.
- **Export on request**: the owner can download everything at any time, including while suspended.
- Individual people's accounts (`identity.users`) are separate from companies; deleting a person on request is a manual operator task: remove their memberships, anonymise their profile, delete the user row.

## Incident checklist
1. Is `/api/health` failing? Check the database first (connections, disk).
2. Users can't sign in: check `identity.users.locked_until` (5 failed attempts lock for 15 minutes) and the outbox for mail problems.
3. A customer is wrongly read-only: look at `companies.status` and open `platform_invoices`; pay or reactivate from `/platform`.
4. After any data fix, note it: platform actions are audited with the operator's id; direct SQL is not, so prefer the admin screens.

## Security notes for operators
- Customer isolation is enforced by Postgres row-level security, not just app code. The app connects as one role and `set role authenticated` per request; never run the app as a role that bypasses RLS and then remove that step.
- Rotate `CRON_SECRET` and database credentials like any other secret. There is no service key inside the browser bundle.
- Uploads are limited to 5 MB and an allowlist of types, checked by extension and file signature, and always downloaded as attachments.
- Passwords use scrypt; sessions are random tokens stored hashed; two-factor uses standard TOTP with single-use recovery codes.
