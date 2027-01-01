# Release plan

## Release 1: built in this repository
Accounts and security (email confirmation, lockout, two-factor, reset, sessions), invitations, workspaces, onboarding and trial; branches with lifecycle and closure review; organisation; people, custom roles and branch scope; tasks; checklists with review; approvals with multi-step rules; purchasing through partial receipt; inspections with scoring, findings and independently verified corrective actions; SOPs with acknowledgements; training with quizzes and expiry; tickets; assets and licences; sales, royalty rules, statements and payment allocation; reports and CSV export; audit log; attachments; plans, invoices, renewals, suspension, company export, closure and scheduled deletion; platform admin; Docker deployment, CI, backup and restore.

## Needed before taking paying customers (not code in this repo)
- Outbound email provider (`SMTP_URL`).
- Payment collection: your Stripe keys, one test-mode payment and one refund, or run on invoices and bank transfer.
- One sign-in with a real identity provider before offering single sign-on to a customer.
- A native speaker's review of the Spanish, if you sell to Spanish-speaking customers.
- Hosting, a domain with HTTPS, monitoring on `/api/health`, and both scheduler jobs (every minute and daily).
- Privacy policy, terms and a data-processing agreement reviewed by a lawyer. The texts are not provided; paste yours into `/platform/pages`.
- A restore drill and an external security review before sensitive data goes in.

## Built since the first release
Franchise applicant pipeline, territories, agreements, fees, renewals and ownership transfer, with a public enquiry form; opening projects with industry templates and a launch gate; stock ledger; region and brand scoping across every record; ticket SLAs and escalation; API keys, a read API and signed webhooks with a delivery log; saved table views and density; scheduled reports and export history; rosters and leave; form input preserved after an error, and a warning before leaving unsaved edits; the configuration studio (custom fields on branches, tasks and tickets, renamable terminology); a custom report builder with saved reports, CSV download and scheduled email; supplier, contractor and auditor portals; company-defined record types with status flows; Spanish for menus, the shell, sign-in and the command centre.

## Built since then
Card payment through Stripe; single sign-on (OpenID Connect); offline inspections; studio sections, conditional fields, status automation and record links; reports over eleven areas and your own record types, with grouping and charts; supplier invoices, delivery dates, quotes and files in the portal; campaigns; industry tools (food safety, print jobs, printers, returns, product notices, training batches, service jobs); time clock and payroll up to gross pay; Spanish on every screen, message and email.

After that, from checking the brief line by line: public website with an editor; spreadsheet import; repeating tasks, board, calendar and handover; approval cover; credit notes, disputes and month end; equipment upkeep; learning paths, sessions and certificates; staff records and a skills register; help requests and support access with consent; customer surveys; branch map; sample workspace; checklist and inspection form builders with a ready-made library; joining with a company code; changing several records at once, previews, paging, column choices and edit conflicts; major incidents; daily sales, accounting export and comparisons; refunds and platform health; departments across work and approval rules; ticket categories; stock transfers with a receipt; follow-up inspections; training by role; billing contacts and invoice emails; a page for each part of the organisation; a company export that holds every table and file.

## Not built
The README's "What isn't built, and why" lists what was left out on purpose, with the reason and what to do instead. In short: payroll tax and payslips, biometrics, SAML, a free-form page designer, several approval steps in a row on your own record types, and the separate products below.

## Separately priced extensions
E-signature and legal-document generation; statutory payroll per country and recruitment; video hosting and proctored exams; advertising and social publishing; a full customer CRM.

## Not planned (distinct products)
Restaurant POS, school ERP, print-production software, retail billing, marketplace payouts, stored-value wallets, automated royalty collection.
