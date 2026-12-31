-- Reports about more things (including a company's own record types), and totals by group.
alter table public.custom_reports drop constraint custom_reports_dataset_check;
alter table public.custom_reports add constraint custom_reports_dataset_check check (dataset in ('branches','tasks','tickets','inspections','findings','requisitions','orders','training','statements','sales','shifts') or dataset ~ '^record:[a-z][a-z0-9-]{1,30}$');
alter table public.custom_reports add column grouping jsonb check (grouping is null or (jsonb_typeof(grouping) = 'object' and grouping ? 'by' and grouping ? 'measure'));
