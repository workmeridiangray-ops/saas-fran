-- Card payments: settled once, for the exact amount, and never readable by customers.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''99999999-0000-0000-0000-000000000001'''
select t.as_user(:own);
select create_company('Pay Co', 'pay-test-co') as cid \gset
select t.as_user(null);
select id as sub from subscriptions where company_id = :'cid' \gset
insert into platform_invoices(id, company_id, subscription_id, number, plan_id, plan_version, amount_minor, currency, period_start, period_end, due_at)
  values ('99999999-1111-0000-0000-000000000001', :'cid', :'sub', 'PAY-1', 'growth', 1, 29900, 'USD', now(), now() + interval '1 month', now());
insert into payment_attempts(invoice_id, provider, session_id, checkout_url, amount_minor, currency) values
  ('99999999-1111-0000-0000-000000000001', 'stripe', 'cs_1', 'https://x', 29900, 'USD'), ('99999999-1111-0000-0000-000000000001', 'stripe', 'cs_2', 'https://x', 29900, 'USD'), ('99999999-1111-0000-0000-000000000001', 'stripe', 'cs_3', 'https://x', 29900, 'USD');
select t.check('an unknown checkout does nothing', app.settle_checkout('cs_nope', 29900, 'usd') = 'unknown');
select t.check('a short payment is not accepted', app.settle_checkout('cs_3', 100, 'usd') = 'mismatch');
select t.check('...and the invoice stays open', (select status from platform_invoices where number = 'PAY-1') = 'open');
select t.check('the exact amount settles it', app.settle_checkout('cs_1', 29900, 'usd') = 'paid');
select t.check('...and the invoice and company are paid up', (select status from platform_invoices where number = 'PAY-1') = 'paid' and (select status from companies where id = :'cid') = 'active');
select t.check('the same checkout twice is harmless', app.settle_checkout('cs_1', 29900, 'usd') = 'paid');
select t.check('a second payment for a paid invoice is flagged for refund', app.settle_checkout('cs_2', 29900, 'usd') = 'duplicate');
select t.check('...with a note saying so', (select detail like '%refund%' from payment_attempts where session_id = 'cs_2'));
select t.as_user(:own);
select t.denied('customers cannot read payment attempts', 'select * from payment_attempts');
select t.denied('...or settle their own invoice', $$select app.settle_checkout('cs_2', 29900, 'usd')$$);
select t.as_user(null);
select 'payment tests passed' as result;
