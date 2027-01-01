# Release plan

## Release 1: built in this repository
Accounts and security (email confirmation, lockout, two-factor, reset, sessions), invitations, workspaces, onboarding and trial; branches with lifecycle and closure review; organisation; people, custom roles and branch scope; tasks; checklists with review; approvals with multi-step rules; purchasing through partial receipt; inspections with scoring, findings and independently verified corrective actions; SOPs with acknowledgements; training with quizzes and expiry; tickets; assets and licences; sales, royalty rules, statements and payment allocation; reports and CSV export; audit log; attachments; plans, invoices, renewals, suspension, company export, closure and scheduled deletion; platform admin; Docker deployment, CI, backup and restore.

## Needed before taking paying customers (not code in this repo)
- Outbound email provider (`SMTP_URL`).
- Payment collection: your Stripe keys and one test-mode payment, or run on invoices and bank transfer.
- One sign-in with a real identity provider before offering single sign-on to a customer.
- A native speaker's review of the Spanish, if you sell to Spanish-speaking customers.
- Hosting, a domain with HTTPS, monitoring on `/api/health`, and the daily scheduler job.
- Privacy policy, terms and a data-processing agreement reviewed by a lawyer; these are not provided.
- A restore drill and an external security review before sensitive data goes in.

## Built since the first release
Franchise applicant pipeline, territories, agreements, fees, renewals and ownership transfer, with a public enquiry form; opening projects with industry templates and a launch gate; stock ledger; region and brand scoping across every record; ticket SLAs and escalation; API keys, a read API and signed webhooks with a delivery log; saved table views and density; scheduled reports and export history; rosters and leave; form input preserved after an error, and a warning before leaving unsaved edits; the configuration studio (custom fields on branches, tasks and tickets, renamable terminology); a custom report builder with saved reports, CSV download and scheduled email; supplier, contractor and auditor portals; company-defined record types with status flows; Spanish for menus, the shell, sign-in and the command centre.

## Built since then
Card payment through Stripe; single sign-on (OpenID Connect); offline inspections; studio sections, conditional fields, status automation and record links; reports over eleven areas and your own record types, with grouping and charts; supplier invoices, delivery dates, quotes and files in the portal; campaigns; industry tools (food safety, print jobs, printers, returns, product notices, training batches, service jobs); time clock and payroll up to gross pay; Spanish on every screen, message and email.

## Not built
What the brief asks for and isn't built yet is in the README under "In the brief, not built yet"; what is left out on purpose is under "What isn't built, and why". In short: payroll tax and payslips, biometrics, SAML, and the separate products below.

## Separately priced extensions
E-signature and legal-document generation; statutory payroll per country and recruitment; video hosting and proctored exams; advertising and social publishing; a full customer CRM.

## Not planned (distinct products)
Restaurant POS, school ERP, print-production software, retail billing, marketplace payouts, stored-value wallets, automated royalty collection.
