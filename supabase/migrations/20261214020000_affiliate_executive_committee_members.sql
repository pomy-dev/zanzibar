-- Persist the selected member roster for each affiliate executive committee.
alter table public.affiliates
  add column if not exists executive_committee_member_ids jsonb not null default '[]'::jsonb;
