-- The language a person chose, so emails to them use it and a new device starts in it. Empty = never chosen.
alter table public.profiles add column locale text check (locale in ('en','es'));
