-- Affiliate Secretaries may manage only member records belonging to their linked affiliate.
-- The affiliate_id check prevents moving or inserting records into another affiliate.
drop policy if exists "Affiliate Secretary can manage own members" on public.members;
create policy "Affiliate Secretary can manage own members" on public.members
for all to authenticated using (
  affiliate_id = (
    select p.affiliate_id
    from public.profiles p
    where p.id = auth.uid()
      and lower(replace(coalesce(p.role, ''), '_', ' ')) = 'affiliate secretary'
  )
) with check (
  affiliate_id = (
    select p.affiliate_id
    from public.profiles p
    where p.id = auth.uid()
      and lower(replace(coalesce(p.role, ''), '_', ' ')) = 'affiliate secretary'
  )
);

grant select, insert, update, delete on public.members to authenticated;
