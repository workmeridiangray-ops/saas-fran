# Network Manager

A multi-company SaaS for running franchise and multi-branch networks: branches, tasks and checklists, approvals, purchasing, inspections with corrective actions, SOPs, training, tickets, assets, royalties, plans and billing. Each company gets its own isolated workspace; the platform operator gets an admin area.

Scope and design direction: [`docs/project-brief.md`](docs/project-brief.md) · Screens: [`docs/screen-register.md`](docs/screen-register.md) · Release plan: [`docs/release-plan.md`](docs/release-plan.md) · Running it: [`docs/OPERATIONS.md`](docs/OPERATIONS.md)

## Status: ready for a closed pilot; three things need your accounts
**Working and tested end to end** against a real database:

- **Accounts:** sign-up with email confirmation, lockout, two-factor (TOTP + recovery codes), password reset, sessions, invitations, single sign-on (OpenID Connect) with verified domains and an optional "required" mode.
- **Company set-up:** workspaces, onboarding with a 14-day trial, branches with opening hours, contacts, sales targets and a closure review, organisation, your own logo and colour, announcements, a branch map, spreadsheet import (branches, people, suppliers, items, stock counts, past sales), a sample workspace to explore, people, custom roles, access by region, brand and branch.
- **Daily work:** tasks (one-off, repeating, or waiting for another task) as a list, board or calendar; checklists with review; shift handover notes; approvals with multi-step routing and cover while someone is away; tickets with SLAs and escalation, SOPs with acknowledgements, assets and licences, saved table views.
- **Equipment:** service schedules that open their own job a week ahead, repairs with contractor and cost, time out of use, manuals and receipts.
- **Training:** courses with quizzes and expiry, learning paths that give the next course when one is passed, sessions with attendance, printable certificates.
- **Inspections:** weighted scoring, findings, corrective actions, independent verification, and an offline mode that stores inspections and photos on the device and syncs them once.
- **Purchasing and stock:** requisition → approval → order → partial receipt, supplier invoices, requests for quotes, a stock ledger, returns to suppliers, supplier performance.
- **Franchise:** applicant pipeline, territories, agreements, fees, renewals, transfer, a public enquiry form, royalties and statements with ageing, credit notes, disputes and month end, opening projects with industry templates.
- **Outside people:** portals for suppliers (orders, delivery dates, invoices, quotes, files), contractors (tasks, quotes) and auditors (inspections).
- **People and pay:** staff records (job, emergency contact, private details and documents, each seen only by those who should), joining and leaving checklists, rosters, leave, a time clock (in the app or from a terminal by staff number), pay rates, and pay runs up to gross pay with a second person approving and a CSV for your payroll provider.
- **Campaigns:** a central brief with deadlines and assets, each branch's opt-in, local changes with approval, budget and results.
- **Customer feedback:** surveys with a link and a QR poster for each branch, results by branch, and low scores sent to the branch manager to deal with.
- **Industry tools:** food safety, print jobs, printers, returns, product notices, training batches and service jobs.
- **Your own set-up:** custom fields (with sections and "show only if" rules), renamed terms, your own record types with a status flow, links between records and actions when a status changes.
- **Reports:** a builder over eleven areas plus your own record types, grouping with a chart, saved and scheduled reports, CSV exports with a log.
- **Integrations:** API keys, a read API, endpoints for printers and time clocks, signed webhooks with a delivery log.
- **Public website:** home, a page for each feature and industry, pricing, help, demonstration requests, product updates and a service status page.
- **Support:** customers ask for help inside the app. Your staff can look at a workspace only after the customer allows it: read only, for 1 to 72 hours, with pay and private staff details hidden, and the customer can end it.
- **Your business:** plans with limits, add-ons, discount codes, itemised invoices, renewals, card payment through Stripe, company export, closure and deletion, platform admin, audit log.
- **Printing:** statements, orders, invoices and certificates on one clean page; the browser's print window saves them as PDF.
- **Languages:** English and Spanish on every screen, message, notification and email.

**You must supply these before taking real customers.** The code is there and tested against stand-ins, but it has never talked to the real services:
1. **Email.** Set `SMTP_URL`. Without it nobody receives confirmation, reset or invitation emails.
2. **Card payments.** Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`, then make one test-mode payment. Without them, invoices are paid by bank transfer and marked paid by your staff.
3. **Single sign-on, per customer.** Each customer enters their own provider's details under People → Single sign-on. Try it once with a real Okta, Entra or Google account before promising it.

You also need hosting, legal documents and an outside security review; see [`docs/release-plan.md`](docs/release-plan.md).

**Still to build from the brief:** see [In the brief, not built yet](#in-the-brief-not-built-yet). **Left out on purpose:** see [What isn't built, and why](#what-isnt-built-and-why).

Screens: [dashboard](docs/screens/dashboard.png) · [approvals](docs/screens/approvals.png) · [orders](docs/screens/purchasing-order.png) · [billing](docs/screens/billing.png) · [roles](docs/screens/roles.png) · [phone](docs/screens/dashboard-phone.png)

## Run it
```bash
cp .env.example .env            # set POSTGRES_PASSWORD and CRON_SECRET
docker compose up -d --build    # http://localhost:3000
```
Development: Node 22 and Postgres 16.
```bash
createdb nm && export DATABASE_URL=postgres:///nm
npm install && npm run db:migrate && npm run dev
```

## Tests
```bash
npm run typecheck && npm test        # unit tests: rules, auth primitives, design contrast
npm run db:test                      # SQL: tenant isolation, workflows, billing, retention (needs Postgres access)
npm run build && npm start &         # then:
npm run e2e                          # browser flows against the real app and database
```
The end-to-end suite covers each acceptance flow (registration → first branch → invite; inspection → verification; purchase → partial receipt; royalty → payment; plan change → limits → invoice; branch closure), security (cross-company access, reset, lockout, two-factor, sessions), and accessibility (axe on every main screen at desktop and phone width). Stripe, the identity provider and DNS are stand-ins from `tests/e2e/fakes`.

## How it is built
- Next.js 15 (App Router, server actions), TypeScript, Tailwind. Postgres is the only datastore.
- **Isolation is in the database.** Every tenant table carries `company_id`; children reference parents by `(id, company_id)` so a row can't point into another company. Row-level security checks the person's role grants and branch/region/brand scope on every statement. The app connects as one role and switches to `authenticated` with the signed-in user's id per request.
- **Integrity is in the database too:** approvers can't decide their own requests, above their limit, or out of step; receipts can't exceed orders; issued statements and invoices are immutable; a verifier can't be the person who did the work; status changes that belong to a workflow can't be set by hand.
- Business rules (permissions, approval routing, plan limits, royalties, scoring, closure) are small pure modules in `lib/rules` with their own tests.
- Money is integer minor units everywhere. SaaS invoices and franchise royalties are separate ledgers that can't be combined.
- Authentication is built in (`identity` schema, never visible to row-level-security roles). Mail goes through `identity.outbox`.

## In the brief, not built yet
The brief lists several hundred screens. The core workflows above are complete, but these parts of the brief have no screen yet. They need no outside account or decision; they simply haven't been built.

| Area | Not built |
|---|---|
| Screen by screen | The brief's screen list is being checked line by line against the app. Until that is finished, don't assume every screen in the brief exists. |

## What isn't built, and why
None of these is half-wired: there is no screen or setting for them.

| Not built | Why | What to do instead |
|---|---|---|
| Tax, social contributions and payslips | They differ by country, change every year and carry legal liability. | Approve the pay run and give its CSV to your payroll provider or accountant. |
| Fingerprint or face recognition for the time clock | Privacy law treats biometric data as sensitive, and it can't be reissued if it leaks. The app never accepts or stores it. | Use a terminal that sends a staff number. If it matches fingerprints, that must stay inside the terminal. |
| SAML sign-in | OpenID Connect is supported by the same major providers and is simpler to secure. | Create an OpenID Connect app in the provider. A customer whose provider only speaks SAML needs this added. |
| Buying adverts, posting to social media, a customer CRM | The brief lists them as separately priced products. | Use the campaign's brief, assets and results here; publish with your existing tools. |
| A full till (POS), school ERP, print-production or retail billing system | The brief rules them out as separate products. | Bring their figures in as sales reports; the industry tools cover the branch's daily work around them. |
| A designer for free-form page layouts | Sections and conditional fields cover ordering and showing fields without a layout that can break on a phone. | Group fields into sections in the studio. |
| Approval steps on your own record types | Approvals carry money limits and segregation-of-duties rules that a free-form record doesn't have. | Have a status change create a task or tell a role. |

## Known limitations
- Single region, single database. No read replicas or sharding.
- Search is substring matching over a few record types, adequate for thousands of records per company, not millions.
- **Spanish was written with the software and has not been reviewed by a native speaker.** Have billing, legal and error wording checked before Spanish-speaking customers use it. Column headings in CSV files stay in English so that spreadsheets and imports keep working. Starter checklists are written in the language the company was created in.
- Offline mode covers inspections only, and was tested in Chromium. Try it on the phones and tablets your inspectors use.
- Industry tools, campaigns and payroll follow the brief; no customer in those industries has used them yet.
- The branch map shows country outlines without streets, and positions are typed in, imported or read from the device. Nothing looks up an address.
- Files are stored in Postgres (5 MB limit each). For heavy media use, move them to object storage.
- Realtime updates aren't implemented; pages show fresh data on load or after an action.
- Access can be limited by **region** (including the regions beneath it), **brand** and **branch**. A person must match every group you tick. Records that don't belong to a branch (company-wide tasks, for example) are invisible to anyone scoped below the whole company.
