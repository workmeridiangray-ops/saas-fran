-- Card payments for SaaS invoices through a hosted checkout (Stripe). Written only by the service connection.
create table public.payment_attempts (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.platform_invoices(id) on delete cascade,
  provider text not null, session_id text not null unique, checkout_url text not null,
  amount_minor bigint not null, currency text not null, livemode boolean not null default false,
  status text not null default 'created' check (status in ('created','paid','mismatch','duplicate','expired')),
  detail text, created_at timestamptz not null default now(), settled_at timestamptz
);
create index payment_attempts_invoice on public.payment_attempts(invoice_id, created_at desc);
alter table public.payment_attempts enable row level security;       -- no policies: customers never read this table
create table public.payment_events (event_id text primary key, type text not null, received_at timestamptz not null default now());
alter table public.payment_events enable row level security;

-- Settle one checkout. Returns what happened. Money is only accepted for the exact amount and currency invoiced.
create or replace function app.settle_checkout(p_session text, p_amount bigint, p_currency text) returns text
language plpgsql security definer set search_path = public as $$
declare a payment_attempts; i platform_invoices; r text;
begin
  select * into a from payment_attempts where session_id = p_session for update;
  if a.id is null then return 'unknown'; end if;
  if a.status in ('paid','duplicate') then return a.status; end if;
  select * into i from platform_invoices where id = a.invoice_id for update;
  if p_amount is distinct from i.amount_minor or upper(p_currency) is distinct from upper(i.currency) then
    update payment_attempts set status = 'mismatch', settled_at = now(), detail = format('received %s %s, expected %s %s', p_amount, upper(p_currency), i.amount_minor, i.currency) where id = a.id;
    return 'mismatch';
  end if;
  if i.status <> 'open' then r := 'duplicate'; else r := 'paid'; perform app.mark_invoice_paid(i.id); end if;
  update payment_attempts set status = r, settled_at = now(), detail = case when r = 'duplicate' then format('invoice was already %s: refund this payment', i.status) end where id = a.id;
  return r;
end $$;
revoke execute on function app.settle_checkout(text, bigint, text) from public, authenticated;
