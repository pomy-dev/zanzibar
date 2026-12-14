-- Keep an affiliate in good standing when more than half of its members have
-- both an active membership and a paid subscription.
create or replace function public.sync_affiliate_standing_from_members()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  affected_affiliate_id text;
  affected_affiliate_ids text[];
  total_members bigint;
  active_paid_members bigint;
begin
  if tg_op = 'INSERT' then
    affected_affiliate_ids := array[new.affiliate_id];
  elsif tg_op = 'DELETE' then
    affected_affiliate_ids := array[old.affiliate_id];
  else
    affected_affiliate_ids := array[old.affiliate_id, new.affiliate_id];
  end if;

  foreach affected_affiliate_id in array affected_affiliate_ids loop
    if affected_affiliate_id is null then
      continue;
    end if;

    select
      count(*),
      count(*) filter (where tucoswa_status = 'Active' and subscription_status = 'Paid')
    into total_members, active_paid_members
    from public.members
    where affiliate_id = affected_affiliate_id;

    if total_members > 0 and active_paid_members::numeric / total_members > 0.5 then
      update public.affiliates
      set financial_standing = 'Good standing', updated_at = now()
      where id = affected_affiliate_id
        and financial_standing <> 'Good standing';
    end if;
  end loop;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.sync_affiliate_standing_from_members() from public, anon, authenticated;

drop trigger if exists sync_affiliate_standing_from_members on public.members;
create trigger sync_affiliate_standing_from_members
after insert or update of affiliate_id, tucoswa_status, subscription_status or delete
on public.members
for each row execute function public.sync_affiliate_standing_from_members();

-- Bring existing affiliate records into compliance when this migration is applied.
update public.affiliates a
set financial_standing = 'Good standing', updated_at = now()
where a.financial_standing <> 'Good standing'
  and (
    select count(*) filter (where m.tucoswa_status = 'Active' and m.subscription_status = 'Paid')::numeric
      / nullif(count(*), 0)
    from public.members m
    where m.affiliate_id = a.id
  ) > 0.5;
