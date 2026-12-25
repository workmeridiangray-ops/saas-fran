-- Custom reports can now be about inspections and purchase requests too.
alter table public.custom_reports drop constraint custom_reports_dataset_check;
alter table public.custom_reports add constraint custom_reports_dataset_check check (dataset in ('branches','tasks','tickets','inspections','requisitions'));
