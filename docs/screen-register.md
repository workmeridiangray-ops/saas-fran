# Screen register

Each screen with its route, who can use it, the workflow it belongs to, the permission it needs, the tables behind it and what "done" means. **Status** is what exists in this repository and is covered by the end-to-end suite unless stated.
Permissions are `resource:action` from `lib/rules/permissions.ts`. A role is a bundle of these; people can also be scoped to branches.

## Built

| Area | Screens (route) | Permission | Data | Acceptance (summary) |
|---|---|---|---|---|
| Account | Sign up `/signup`, confirm email `/verify`, sign in `/signin`, two-factor `/2fa`, forgot/reset `/forgot` `/reset`, accept invitation `/invite/[token]`, profile/security/sessions `/account`, workspaces `/workspaces`, create company `/onboarding` | none (own account) | `identity.*`, `profiles`, `memberships` | Same response whether or not an address is registered; 5 failed attempts lock 15 min; reset links are single-use and sign out other devices; recovery codes work once |
| Command centre | `/` | any member | many | Leads with overdue work, approvals, expiries; every item links to its records; first-use checklist when empty |
| Branches | List `/branches`, add `/branches/new`, record `/branches/[id]`, close `/branches/[id]/close` | `branches:*` | `branches`, `branch_history` | Search/filter/sort in the URL; plan limit explained with upgrade link; closing is blocked until orders, dues, assets and tasks are resolved, access removed last |
| Organisation | `/organisation` | `organisation:*`, `franchise:*` | brands, regions, legal entities, departments, partners | Everything optional; archive, never delete |
| Part of the organisation | `/organisation/[kind]/[id]` (brands, regions, entities, departments, partners) | `organisation:view`; partners `franchise:view` | the same, with branches, work, score, sales; agreements and royalties owed for a partner | Each figure appears only to someone who may see that area; renaming needs the edit permission |
| Company profile, settings, history | `/organisation/profile`, `/studio/settings`, `/studio/history` | `organisation:configure`, `studio:configure` | company, modules, numbering, audit log | A module that is off leaves the menus and keeps its data; numbers never repeat; every set-up change is listed with who made it |
| Joining with a code | `/join`; answered on `/people` | any signed-in person; `users:create` to answer | join codes, join requests | Nobody gets in before a yes; the role and branches are chosen by whoever answers |
| People & access | `/people`, roles `/people/roles` | `users:*` | `memberships`, `roles`, `invitations` | Invite by email with a role and a limit to regions, brands, branches or departments; custom roles from a permission grid; can't edit or suspend your own access |
| Tasks | `/tasks`, `/tasks/new`, `/tasks/[id]` | `tasks:*` | `tasks`, `task_comments` | Deadlines entered in the branch's time zone; proof required when flagged |
| Checklists | `/checklists`, `/checklists/[branch]/[template]` | `tasks:*` | `checklist_templates`, `checklist_runs` | Forms are written at `/checklists/forms/[id]` and changed as new versions; `?tab=missed` lists days nobody sent; one run per branch/template/day (branch's own date); required items block submit; sent back with a reason, resubmit |
| Approvals | `/approvals` (inbox, mine, decided), `?tab=rules` | `approvals:*` | `approval_rules`, `approval_requests`, `approval_decisions` | Request, lines, evidence and history on one screen; no self-approval, no over-limit, steps in order; rejection needs a reason; a rule can be for some branches or departments, and the most specific one wins |
| Purchasing | `/purchasing` (requisitions, orders, suppliers & items), `/purchasing/new`, `/purchasing/[id]`, `/purchasing/orders/[id]` | `purchasing:*` | suppliers, catalogue, requisitions, POs, receipts | Exact integer totals; partial receipts; over-receipt refused; rejected goods need a reason |
| Inspections | `/inspections` (inspections, findings, actions, templates), `/inspections/new`, `/inspections/[id]`, `/inspections/findings/[id]` | `inspections:*`, `actions:*` | templates, inspections, findings, corrective actions | Weighted score, critical failure caps at 70%; failed items need comments; fixes need proof and independent verification; rejection reopens; a follow-up asks the same questions and compares the scores; a disputed result is decided by someone else |
| Inspection forms and repeating visits | `/inspections/forms/[id]`, `/inspections?tab=repeating` | `inspections:configure`, `inspections:create` | templates, schedules | A changed form is a new version; planned and past inspections keep their questions |
| Knowledge | `/knowledge`, `/knowledge/new`, `/knowledge/[id]` | `documents:*` | documents, versions, acknowledgements | Edits create drafts; publishing notifies everyone and replaces the live version; acknowledgement tracker for managers |
| Training | `/training`, `/training/new`, `/training/[id]` | `training:*` | courses, enrolments | Answer key never sent to learners; attempts limited; expiry; reassign restarts attempts; a practical check is signed off by someone else |
| Training by role | `/training/rules` | `training:assign` | course rules, enrolments | Everyone with the role, now or later, gets the course with a date; they are reminded three days before; given again when a certificate runs out |
| Tickets | `/tickets`, `/tickets/new`, `/tickets/[id]` | `tickets:*` | tickets, comments | Internal, customer complaint and incident kept as separate types; resolution required to close |
| Ticket categories | `/tickets/categories` | `tickets:configure` | ticket categories | A category fills in the department and person unless someone was chosen; that person, or the department's people, are told |
| Major incidents | `/tickets/incidents`, `/tickets/incidents/[id]` | `tickets:*` | major incidents, updates | The people who cover the affected branches are told at each update |
| Several at once | `/tasks/bulk`, `/tickets/bulk` | `tasks:edit`, `tickets:edit` | tasks, tickets | Each record goes through the rules of its own page; the ones that couldn't change are listed with why |
| Assets & licences | `/assets` (assets, licences) | `assets:*` | assets, licences | Expiry flags at 30 days; disposal needs approval permission |
| Sales & royalties | `/royalties` (statements, sales, payments, rules), `/royalties/[id]` | `royalties:*`, `sales:*` | rules, sales reports, statements, partner payments, allocations | Dated rule versions can't overlap; preparer can't approve; issued statements are immutable; payments apply oldest-first and never beyond what's owed |
| Reports | `/reports`, `/api/export/[kind]` | `reports:*`, `<area>:export` | views over the above | CSV with formula-injection guard; permission-aware; full company JSON export for owners, with every table and file |
| Audit log | `/audit` | `organisation:configure` | `audit_log` | Append-only, field names only |
| Notifications, search | `/notifications`, `/search` | any member | notifications + record tables | Search only returns what you can see |
| Plan & billing | `/billing` | `billing:*` | plans, subscriptions, invoices | Over-limit explained, nothing deleted; modules with unresolved work stay usable; scheduled to renewal; issued invoices immutable; up to five billing contacts get each invoice, late notice and receipt once; closure and export |
| Franchise | Pipeline, territories, agreements, renewals `/franchise`, add `/franchise/new`, applicant `/franchise/[id]`, agreement `/franchise/agreements/[id]`, public enquiry `/apply/[company]` | `franchise:*` | applicants, checks, territories, agreements, fees | Stages move one step at a time; a territory is held by one applicant or partner; approval needs every check verified and creates an *approved* (not active) partner; signing activates; signed terms are immutable; renewals are new versions; reminders; transfer and termination keep history |
| Opening projects | `/projects`, `/projects/new`, `/projects/[id]` | `projects:*` | projects, project items | Starts from an industry template (restaurant, print, retail, education, service); evidence where required; blockers stop launch; launch needs approval authority and opens the branch; a launched checklist is a record |
| Stock | `/stock` (levels, transfers, movements) | `inventory:*` | stock movements (append-only), transfers, reorder points | Goods received feed the ledger; the level is the sum and can't go below zero; use, wastage, transfers and counts need reasons where they change the book figure; a transfer leaves one branch at once and joins the other when it says what arrived; a shortage needs a reason and the sender is told |
| Roster & leave | `/roster` (week, my leave, leave to decide, availability, staffing) | `people:*` | shifts, leave requests | No overlapping shifts, none during approved leave, leave can't be approved over a shift; employees see only their own |
| Integrations | `/integrations`, `/api/v1/*`, `/api/cron/webhooks` | `integrations:*` | API keys (hashed), webhooks, deliveries | Secrets shown once and never readable again; signed webhooks with timestamps; retries with backoff and a log; private-network targets refused; read-only API with scopes and a rate limit |
| Reports (extended) | schedules, export history on `/reports` | `reports:*` | schedules, runs | Scheduled CSV runs as the person who set it up and stops if they lose access; every export is logged |
| Configuration studio | `/studio` | `studio:*` (members can read definitions) | custom fields, terminology | Fields are typed and validated in the database; a field's key and type never change, options can only be added; archiving hides a field but keeps its values; renamed terms apply to menus and page titles |
| Report builder | `/reports/builder`, `/api/export/custom/[id]` | `reports:*` plus export on the dataset | custom reports | SQL is built only from a whitelist of columns and filters; runs as the person, so row scope applies; custom fields appear as columns |
| Language | switch on sign-in and in the sidebar | any | `profiles.locale` and a cookie | English and Spanish on every screen, result, refusal, notification and email; a new device starts in the person's language |
| Portal | `/portal` (orders, quotes, invoices); invite from `/people` | outside members only | memberships (external kind, supplier link), quotes, supplier invoices | A supplier sees only its own orders, quotes and invoices, through functions; contractors see only tasks and quotes given to them; auditors run inspections |
| Records | `/records/[type]`, `/records/[type]/new`, `/records/[type]/[id]`; types are made in `/studio` | `records:*` (read the types: any member) | record types, records | A record starts at the first status; moves follow the type's flow (one step or free); statuses can be added, never renamed; fields are validated per type; archived types take no new records |
| Table views | saved views on branches, tasks, tickets, inspections and the command centre; sorting and hidden columns on branches, tasks and tickets; a preview beside tasks and tickets; pages on long lists; comfortable/compact rows | any member | saved views | Private to you; the address holds the whole view, so it can be shared |
| Single sign-on | `/people/sso`, `/sso`, `/api/auth/sso/callback` | `users:configure` | `identity.sso_*` | OpenID Connect with PKCE; a domain must be proved by DNS before anyone can use it; can be required; owners keep password access |
| Offline inspections | `/offline`, `/api/offline/*` | own inspections | inspections, findings, attachments | Opens without a connection; each inspection and photo is counted once; if someone else finished it first, theirs stands |
| Campaigns | `/campaigns`, `/campaigns/new`, `/campaigns/[id]`, `/campaigns/[id]/branch/[branch]` | `marketing:*` | campaigns, campaign branches | Approved by someone else; branches opt in or decline; local changes need approval; results per branch |
| Industry tools | `/industry` and `food`, `jobs`, `printers`, `returns`, `notices`, `batches` | `industry:*` | temperature checks, jobs, printers, returns, notices, batches | A reading outside its range needs an action and raises a task; recalls track every branch's answer; print needs approved artwork |
| Time clock | `/time` (mine, team, staff numbers, my pay), `/api/v1/devices/punches` | any member; `people:approve` for the team | time entries, staff numbers | One open entry at a time; nobody approves their own time; terminal punches count once |
| Payroll | `/payroll`, `/payroll/[id]` | `people:sensitive` | pay rates, pay runs, lines, adjustments | Stops at gross pay; the preparer can't approve; a day is never paid twice; paid time is locked |
| Quotes and supplier invoices | `/purchasing/quotes/new`, `/purchasing/quotes/[id]`, `/purchasing?tab=invoices` | `purchasing:*` | quotes, supplier invoices | Suppliers never see each other's prices; an invoice is checked against what was ordered |
| Public pages | `/welcome`, `/pricing`, `/help` | anyone | plans on sale | Prices come from the live plans; a first visit to `/` lands here |
| Import | `/import?kind=branches\|people\|suppliers\|items\|counts\|sales\|daily` | `create` on each area (`users`, `branches`, `purchasing`, `inventory`, `sales`) | branches, invitations, suppliers, catalogue, stock counts, sales | People are invited by email and count towards the plan; checked before anything is saved; all rows or none; English or Spanish column names; the same file twice adds nothing |
| Repeating tasks | `/tasks/repeating` | `tasks:*` | task schedules | One task per day it's due, in the branch's time zone; after an outage only the latest; a closed branch stops its schedule |
| Board and calendar | `/tasks?view=board`, `/calendar` | `tasks:view` | tasks and everything with a date | Cards move with buttons; each item on its day at the branch |
| Task order | on `/tasks/[id]` | `tasks:edit` | task needs | A waiting task can't be finished first; no circles; the next person is told |
| Handover | `/handover` | anyone who works at the branch | handover notes, reads | Shows who has read each note; can't be edited afterwards |
| Approval cover | `/approvals/cover` | `approvals:approve` | approval cover, decisions | The absent person's step, limit and branches apply; never their own request; the decision names both people |
| Announcements | `/announcements` | send: `organisation:edit` | announcements | Whole company or chosen branches; outside people never see them |
| Logo and colour | `/organisation/branding` | `organisation:configure` | company branding | A colour that can't be read is refused |
| Notification settings, favourites | `/notifications/settings`, star in the top bar | any member | mutes, favourites | Private to you |
| Get help | `/support`, `/support/[id]` | any member; access decisions need `users:configure` | help requests, messages, access requests and grants | Asks the platform team; the owner allows, declines or ends support's read-only access and sees when it was used |
| Platform support | `/platform/support`, `/platform/support/[id]` | platform staff | the same | Queue by longest wait; asking for access needs a reason; opening a workspace is logged |
| Add-ons & codes | `/platform/offers`; bought on `/billing` | platform super admin (codes: billing too); `billing:configure` | add-ons, company add-ons, codes | Limits rise at once; the days left in a month are charged once; the next invoice is previewed from the same calculation |
| Demo requests, updates, status | `/platform/demos`, `/platform/news` | platform staff | demo requests, product updates, service notices | Updates can be written in both languages |
| Public pages | `/features/[slug]`, `/industries/[slug]`, `/works-with`, `/demo`, `/updates`, `/status` | anyone | published content only | The status page still answers when the database is down |
| Customer feedback | `/surveys`, `/surveys/new`, `/surveys/[id]`, poster `/print/feedback/[id]`, public `/feedback/[link]` | `marketing:*` by branch; customers need no account | surveys, links, answers | Questions are fixed once open; a low score tells that branch's manager at once; contact details can be deleted when it's dealt with |
| Branch map | `/branches/map` | `branches:view` | branch positions | Drawn on our own server from country outlines; neighbours share a pin until you zoom in; the same branches are in a list |
| Sample workspace | button on `/onboarding` | any signed-in person | a full company of made-up data | One each; nobody can be invited; never invoiced; deleted on request or after the trial |
| Equipment | `/assets/[id]` | `assets:*` | service schedules, jobs, time out of use | A job opens by itself a week before a service; a finished job can't change; disposing closes its jobs; on the calendar |
| Learning paths, sessions | `/training/paths`, `/training/paths/[id]`, `/training/sessions`, `/training/sessions/new`, `/training/sessions/[id]` | `training:assign`; invited people see their own sessions | paths, people on them, sessions, attendance | Passing a course gives the next; attending can complete a course; attendance only once it has started |
| Certificate | `/print/certificate/[id]` | the person, or `training:edit` over them | enrolment | Landscape page; says when it has expired |
| Staff records | `/staff`, `/staff/[id]`, `/staff/lists` | `people:view` over the person, or yourself; contacts `people:edit`; private details and documents `people:sensitive` | job, contacts, private details, joining and leaving steps | Nobody ticks their own steps; warns when someone has left but can still sign in |
| Credit notes, disputes, month end | on `/royalties/[id]`, `/royalties?tab=close` | `royalties:*` | credit notes, disputes, month closes | A credit note needs a second person and can't exceed what is owed; a closed month's sales, statements and payments can't change; reopening needs a reason and stays on record |
| Daily sales | `/royalties?tab=daily` | `sales:*` | daily sales | Cash and cards must match the till, or a note says why; a month's report is added up from its days |
| Accounting export, comparisons | `/royalties/accounting`, `/reports/compare` | `royalties:export`; `reports:view` | sales, statements, credit notes, supplier invoices | Every entry balances; your own account codes; branches, regions, brands or partners against the period before |
| Skills register | `/staff/skills` | `people:*` | staff skills | A skill about to run out reminds the person and whoever checked it, 30 days before |
| Supplier returns and performance | on `/purchasing/orders/[id]`, `/purchasing?tab=performance` | `purchasing:*` | supplier returns, stock movements | Returned goods leave stock and can't be paid for unless replaced |
| Printable documents | `/print/statement/[id]`, `/print/order/[id]`, `/print/invoice/[id]` | as the record | as the record | One clean page; the browser's print window saves it as a PDF |
| Platform admin | `/platform`, `/platform/companies`, `/platform/companies/[id]`, `/platform/invoices`, `/platform/plans` | platform staff | all (service access) | Suspend/reactivate with a recorded reason; versioned plans; mark invoices paid; every action audited under the operator's id |
| Refunds, health, public pages, form library | `/platform/invoices/[id]`, `/platform/health`, `/platform/pages`, `/platform/forms` | platform staff | credit notes, job runs, outbox, pages, ready-made forms | A refund can't exceed what was paid; failed email can be sent again; a job that stopped is shown in red |

## Not built
See "What isn't built, and why" in the README.

## Design acceptance flows
| # | Flow | Covered by |
|---|---|---|
| 1 | Registration → setup → first branch → staff invitation | `tests/e2e/01-start.mjs`, `02-purchasing.mjs` (invite) |
| 2 | Inspection → finding → corrective action → verification | `tests/e2e/03-inspection.mjs`, `tests/db/workflows.sql` |
| 3 | Purchase request → approval → order → partial receipt | `tests/e2e/02-purchasing.mjs` |
| 4 | Royalty calculation → review → statement → payment allocation | `tests/e2e/04-royalties.mjs` |
| 5 | Subscription change → limit validation → billing confirmation | `tests/e2e/05-billing.mjs` |
| 7 | Franchise enquiry → pipeline → approval → agreement → active partner | `tests/e2e/09-franchise.mjs` |
| 6 | Branch closure → outstanding-work review → access removal | `tests/e2e/08-closure.mjs` |
| 8 | Card payment, single sign-on, offline inspection | `tests/e2e/18-card-payments.mjs`, `19-single-sign-on.mjs`, `21-offline.mjs` |
| 9 | Portal trade, campaigns, industry tools | `tests/e2e/24-portal-trade.mjs`, `25-campaigns.mjs`, `26-industry.mjs` |
| 10 | Time clock → approval → pay run → export | `tests/e2e/27-payroll.mjs` |
| 11 | Checklist → review → sent back → approved | `tests/e2e/28-checklists.mjs` |
| 13 | Correcting a form after an error on a slow device | `tests/e2e/29-retyping.mjs` |
| 14 | Public pages, import, repeating tasks, announcements | `tests/e2e/30-public-import-repeat.mjs` |
| 15 | Task order, board, calendar, handover, approval cover, branch details, branding, notification choices, favourites | `tests/e2e/31-daily-work.mjs` |
| 16 | Ageing, credit notes, disputes, month end, printable documents, supplier returns and performance | `tests/e2e/32-month-end-returns.mjs` |
| 17 | People limited to one branch: training, documents, checklists, buying, leave and approvals at their branch only | `tests/e2e/33-branch-limited.mjs`, `tests/db/limited_staff.sql` |
| 18 | Equipment upkeep, learning paths, certificates, sessions, staff records, joining and leaving | `tests/e2e/34-upkeep-training-staff.mjs`, `tests/db/maintenance_paths_staff.sql` |
| 19 | Public pages, add-ons and codes, help requests, support access with consent | `tests/e2e/35-operator-tools.mjs`, `tests/db/operator_tools.sql` |
| 20 | Customer feedback, branch map, sample workspace, importing people, counts and sales | `tests/e2e/36-feedback-map-sample.mjs`, `tests/db/feedback_sample.sql` |
| 21 | Documents for some people, practical checks, equipment moves, branch services, availability, major incidents | `tests/e2e/37-audience-incidents.mjs`, `tests/db/audience_incidents.sql` |
| 22 | Company settings, daily sales, accounting, comparisons, refunds, platform health, public pages | `tests/e2e/38-setup-sales-platform.mjs`, `tests/db/setup_sales_platform.sql` |
| 23 | Checklist and inspection builders, joining with a code, skills, several at once, previews, edit conflicts | `tests/e2e/39-forms-joining-bulk.mjs`, `tests/db/builders_joining_skills.sql` |
| 24 | Departments, ticket categories, transfers with a receipt, follow-up inspections, training by role, invoice emails, the full export | `tests/e2e/40-departments-transfers.mjs`, `tests/db/departments_transfers_rules.sql` |
| 12 | Every screen in Spanish | `tests/e2e/15-language.mjs`, `lib/i18n.test.ts` |
