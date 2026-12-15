-- Allow affiliate secretaries to select the active affiliate directory so a
-- member transfer request can select its destination without granting writes.
drop policy if exists "Affiliate Secretaries can read active affiliate directory" on public.affiliates;
create policy "Affiliate Secretaries can read active affiliate directory" on public.affiliates
  for select to authenticated using (
    active = true
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and lower(replace(coalesce(p.role, ''), '_', ' ')) = 'affiliate secretary'
    )
  );

-- A secretary can file a transfer only for a member currently assigned to the
-- secretary's own affiliate, and the request must have the same source.
drop policy if exists "Affiliate Secretaries can request own member transfers" on public.member_transfer_requests;
create policy "Affiliate Secretaries can request own member transfers" on public.member_transfer_requests
  for insert to authenticated with check (
    status = 'Pending'
    and from_affiliate_id = (select p.affiliate_id from public.profiles p where p.id = auth.uid())
    and exists (
      select 1 from public.profiles p
      join public.members m on m.affiliate_id = p.affiliate_id
      where p.id = auth.uid()
        and lower(replace(coalesce(p.role, ''), '_', ' ')) = 'affiliate secretary'
        and m.id = public.member_transfer_requests.member_id
        and m.affiliate_id = public.member_transfer_requests.from_affiliate_id
    )
    and public.member_transfer_requests.to_affiliate_id is not null
    and public.member_transfer_requests.to_affiliate_id <> public.member_transfer_requests.from_affiliate_id
  );

-- Only the Secretary General can view and decide transfer requests globally.
-- The scoped affiliate read policy and insert policy above remain available to
-- the originating affiliate secretary.
drop policy if exists "Internal users can manage member_transfer_requests" on public.member_transfer_requests;
create policy "Secretary General can manage member transfer requests" on public.member_transfer_requests
  for all to authenticated using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.affiliate_id is null and p.role = 'sg'
    )
  ) with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.affiliate_id is null and p.role = 'sg'
    )
  );

-- Permit an affiliate secretary to read subscription ledger rows attached to
-- members in that secretary's own affiliate, including rows without affiliate_id.
drop policy if exists "Affiliate can read own member subscription records" on public.financial_records;
create policy "Affiliate can read own member subscription records" on public.financial_records
  for select to authenticated using (
    source = 'subscription'
    and exists (
      select 1 from public.members m
      where m.id = public.financial_records.member_id
        and m.affiliate_id = (select p.affiliate_id from public.profiles p where p.id = auth.uid())
    )
  );

notify pgrst, 'reload schema';