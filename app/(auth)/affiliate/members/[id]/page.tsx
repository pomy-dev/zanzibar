'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { ArrowLeft, ArrowRightLeft, CalendarDays, CreditCard, Loader2, Save, ShieldCheck, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/lib/auth-context'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'
import { printMemberCard } from '@/lib/constants'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

type MemberRecord = Record<string, any>
type AffiliateOption = { id: string; official_name: string; acronym: string; active: boolean }
type SubscriptionRecord = { id: string; amount: number; transaction_date: string; description: string; source: string }

const fieldClass = 'space-y-1.5'

export default function AffiliateMemberPage() {
  const { user } = useAuth()
  const router = useRouter()
  const params = useParams<{ id: string }>()
  const memberId = params.id
  const role = user?.role.toLowerCase().replaceAll('_', ' ').trim()
  const canManage = role === 'affiliate secretary'
  const canView = canManage || ['secretary general', 'branch admin', 'branch administrator', 'branch secretary'].includes(role ?? '')
  const [member, setMember] = useState<MemberRecord | null>(null)
  const [draft, setDraft] = useState<MemberRecord | null>(null)
  const [affiliate, setAffiliate] = useState<AffiliateOption | null>(null)
  const [affiliates, setAffiliates] = useState<AffiliateOption[]>([])
  const [history, setHistory] = useState<SubscriptionRecord[]>([])
  const [transferTarget, setTransferTarget] = useState('')
  const [transferReason, setTransferReason] = useState('')
  const [hasPendingTransfer, setHasPendingTransfer] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    if (!user || !memberId) return
    if (!canView) { setIsLoading(false); return }
    let cancelled = false
    const load = async () => {
      setIsLoading(true)
      try {
        const supabase = getSupabaseBrowserClient()
        if (!supabase) throw new Error('Supabase is not configured.')
        const [memberResult, affiliateResult, historyResult, requestResult] = await Promise.all([
          supabase.from('members').select('*').eq('id', memberId).single(),
          canManage || role === 'secretary general'
            ? supabase.from('affiliates').select('id, official_name, acronym, active').order('official_name')
            : Promise.resolve({ data: [], error: null }),
          supabase.from('financial_records').select('id, amount, transaction_date, description, source').eq('member_id', memberId).eq('source', 'subscription').order('transaction_date', { ascending: false }),
          canManage
            ? supabase.from('member_transfer_requests').select('id').eq('member_id', memberId).eq('status', 'Pending')
            : Promise.resolve({ data: [], error: null }),
        ])
        if (memberResult.error) throw memberResult.error
        if (affiliateResult.error) throw affiliateResult.error
        if (historyResult.error) throw historyResult.error
        if (requestResult.error) throw requestResult.error
        const loadedMember = memberResult.data as MemberRecord
        if (canManage && loadedMember.affiliate_id !== user.affiliateId) {
          throw new Error('You can only view members registered with your affiliate.')
        }
        const currentAffiliate = (affiliateResult.data ?? []).find((item: AffiliateOption) => item.id === loadedMember.affiliate_id) ?? null
        if (cancelled) return
        setMember(loadedMember)
        setDraft(loadedMember)
        setAffiliates((affiliateResult.data ?? []) as AffiliateOption[])
        setAffiliate(currentAffiliate)
        setHistory((historyResult.data ?? []) as SubscriptionRecord[])
        setHasPendingTransfer((requestResult.data ?? []).length > 0)
      } catch (error) {
        if (!cancelled) toast.error(error instanceof Error ? error.message : 'Unable to load member details.')
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }
    void load()
    return () => { cancelled = true }
  }, [user, memberId, canManage, canView, role])

  const latestSubscription = useMemo(() => history[0]?.transaction_date ?? '', [history])

  const saveDetails = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canManage || !draft || !member) return
    setIsSaving(true)
    try {
      const supabase = getSupabaseBrowserClient()
      if (!supabase) throw new Error('Supabase is not configured.')
      const updates = {
        member_id: draft.member_id,
        name: draft.name.trim(),
        email: draft.email.trim(),
        phone: draft.phone.trim(),
        address: draft.address.trim(),
        date_of_birth: draft.date_of_birth || null,
        join_date: draft.join_date || null,
        workplace: draft.workplace.trim(),
        job_category: draft.job_category?.trim() || null,
        gender: draft.gender,
        next_of_kin: draft.next_of_kin.trim(),
        next_of_kin_phone: draft.next_of_kin_phone.trim(),
        subscription_status: draft.subscription_status || null,
        photo_url: draft.photo_url?.trim() || null,
        updated_at: new Date().toISOString(),
      }
      const { data, error } = await supabase.from('members').update(updates).eq('id', member.id).select('*').single()
      if (error) throw error
      setMember(data)
      setDraft(data)
      toast.success('Member details saved.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to save member details.')
    } finally {
      setIsSaving(false)
    }
  }

  const markMemberStatus = async (status: 'Resigned' | 'Deceased') => {
    if (!canManage || !member) return
    if (!window.confirm(`Mark ${member.name} as ${status.toLowerCase()}?`)) return
    const supabase = getSupabaseBrowserClient()
    if (!supabase) { toast.error('Supabase is not configured.'); return }
    setIsSaving(true)
    try {
      const { data, error } = await supabase.from('members').update({ tucoswa_status: status, updated_at: new Date().toISOString() }).eq('id', member.id).select('*').single()
      if (error) throw error
      setMember(data)
      setDraft(data)
      toast.success(`Member marked as ${status.toLowerCase()}.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `Unable to mark member as ${status.toLowerCase()}.`)
    } finally {
      setIsSaving(false)
    }
  }

  const submitTransferRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canManage || !member || !transferTarget || !transferReason.trim()) return
    setIsSaving(true)
    try {
      const supabase = getSupabaseBrowserClient()
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error } = await supabase.from('member_transfer_requests').insert({
        member_id: member.id,
        from_branch_id: member.branch_id ?? null,
        from_affiliate_id: member.affiliate_id ?? null,
        to_affiliate_id: transferTarget,
        reason: transferReason.trim(),
        requested_by: user?.name ?? user?.email ?? 'Affiliate Secretary',
        status: 'Pending',
      })
      if (error) throw error
      setHasPendingTransfer(true)
      setTransferTarget('')
      setTransferReason('')
      toast.success('Transfer request sent to the Secretary General for review.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to submit transfer request.')
    } finally {
      setIsSaving(false)
    }
  }

  if (!canView) return <div className="p-6"><Card><CardContent className="pt-6">You do not have access to member records.</CardContent></Card></div>
  if (isLoading) return <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading member record…</div>
  if (!member || !draft) return <div className="p-6"><Card><CardContent className="pt-6">Member record not found or unavailable.</CardContent></Card></div>

  const setField = (field: string, value: string) => setDraft(previous => previous ? { ...previous, [field]: value } : previous)
  const cardMember = { ...member, dob: member.date_of_birth ?? '', join_date: member.join_date } as any
  const remainingAffiliates = affiliates.filter(item => item.active && item.id !== member.affiliate_id)

  return (
    <div className="min-h-screen bg-muted/20 p-4 md:p-7">
      <div className="mx-auto max-w-7xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button type="button" variant="ghost" onClick={() => router.push(canManage ? '/affiliate' : '/members')}><ArrowLeft className="mr-2 h-4 w-4" />Back</Button>
          <Badge variant="secondary" className="gap-1"><ShieldCheck className="h-3.5 w-3.5" />{member.tucoswa_status || 'Active'}</Badge>
        </div>
        <header>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Member profile</h1>
          <p className="mt-1 text-sm text-muted-foreground">{member.name} · Member ID {member.member_id}</p>
        </header>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(280px,1fr)]">
          <div className="space-y-5">
            <Card className="overflow-hidden rounded-2xl">
              <CardHeader className="border-b bg-gradient-to-r from-slate-950 to-emerald-950 text-white">
                <CardTitle className="flex items-center gap-2"><UserRound className="h-5 w-5" />Member details</CardTitle>
                <CardDescription className="text-white/70">Personal, contact, and membership information.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-5 p-5">
                <form onSubmit={saveDetails} className="space-y-5">
                  <fieldset disabled={!canManage || isSaving} className="grid gap-4 sm:grid-cols-2">
                    <div className={fieldClass}><Label htmlFor="member-name">Full name</Label><Input id="member-name" value={draft.name ?? ''} onChange={event => setField('name', event.target.value)} required /></div>
                    <div className={fieldClass}><Label htmlFor="member-number">Member ID</Label><Input id="member-number" value={draft.member_id ?? ''} onChange={event => setField('member_id', event.target.value)} required /></div>
                    <div className={fieldClass}><Label htmlFor="member-email">Email</Label><Input id="member-email" type="email" value={draft.email ?? ''} onChange={event => setField('email', event.target.value)} /></div>
                    <div className={fieldClass}><Label htmlFor="member-phone">Phone</Label><Input id="member-phone" value={draft.phone ?? ''} onChange={event => setField('phone', event.target.value)} /></div>
                    <div className={fieldClass}><Label htmlFor="member-dob">Date of birth</Label><Input id="member-dob" type="date" value={String(draft.date_of_birth ?? '').slice(0, 10)} onChange={event => setField('date_of_birth', event.target.value)} /></div>
                    <div className={fieldClass}><Label htmlFor="member-join-date">Joining date</Label><Input id="member-join-date" type="date" value={String(draft.join_date ?? '').slice(0, 10)} onChange={event => setField('join_date', event.target.value)} /></div>
                    <div className={fieldClass}><Label htmlFor="member-workplace">Workplace / employer</Label><Input id="member-workplace" value={draft.workplace ?? ''} onChange={event => setField('workplace', event.target.value)} /></div>
                    <div className={fieldClass}><Label htmlFor="member-job">Job category / grade</Label><Input id="member-job" value={draft.job_category ?? ''} onChange={event => setField('job_category', event.target.value)} /></div>
                    <div className={fieldClass}><Label htmlFor="member-gender">Gender</Label><select id="member-gender" value={draft.gender ?? 'Other'} onChange={event => setField('gender', event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option>Female</option><option>Male</option><option>Other</option></select></div>
                    <div className={fieldClass}><Label htmlFor="member-subscription">Subscription status</Label><select id="member-subscription" value={draft.subscription_status ?? 'Pending'} onChange={event => setField('subscription_status', event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option>Paid</option><option>Pending</option><option>In arrears</option></select></div>
                    <div className={fieldClass}><Label htmlFor="member-address">Address</Label><Input id="member-address" value={draft.address ?? ''} onChange={event => setField('address', event.target.value)} /></div>
                    <div className={fieldClass}><Label htmlFor="member-photo">Photo URL</Label><Input id="member-photo" type="url" value={draft.photo_url ?? ''} onChange={event => setField('photo_url', event.target.value)} /></div>
                    <div className={fieldClass}><Label htmlFor="member-next-of-kin">Next of kin</Label><Input id="member-next-of-kin" value={draft.next_of_kin ?? ''} onChange={event => setField('next_of_kin', event.target.value)} /></div>
                    <div className={fieldClass}><Label htmlFor="member-next-of-kin-phone">Next of kin phone</Label><Input id="member-next-of-kin-phone" value={draft.next_of_kin_phone ?? ''} onChange={event => setField('next_of_kin_phone', event.target.value)} /></div>
                  </fieldset>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg bg-muted/50 p-3 text-sm"><span className="text-muted-foreground">Affiliate</span><p className="mt-1 font-medium">{affiliate?.acronym || affiliate?.official_name || 'Not linked'}</p></div>
                    <div className="rounded-lg bg-muted/50 p-3 text-sm"><span className="text-muted-foreground">Branch</span><p className="mt-1 font-medium">{member.branch_id || 'Not assigned'}</p></div>
                  </div>
                  {canManage && <div className="flex flex-wrap justify-between gap-3 border-t pt-4">
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="outline" disabled={isSaving} onClick={() => void markMemberStatus('Resigned')}>Mark resigned</Button>
                      <Button type="button" variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/5" disabled={isSaving} onClick={() => void markMemberStatus('Deceased')}>Mark deceased</Button>
                    </div>
                    <Button type="submit" disabled={isSaving}>{isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Save changes</Button>
                  </div>}
                </form>
              </CardContent>
            </Card>

            <Card className="rounded-2xl">
              <CardHeader><CardTitle className="flex items-center gap-2"><CreditCard className="h-5 w-5" />Membership card</CardTitle><CardDescription>Card preview and print-ready version.</CardDescription></CardHeader>
              <CardContent className="space-y-4">
                <div className="relative aspect-[1.586] max-w-lg overflow-hidden rounded-xl bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-800 p-5 text-white shadow-lg">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-200">ZATUC · {affiliate?.acronym || 'Member'}</div>
                  <div className="mt-8 truncate text-xl font-bold">{member.name}</div>
                  <div className="font-mono text-sm tracking-wider text-emerald-100">{member.member_id}</div>
                  <div className="absolute inset-x-5 bottom-5 flex justify-between gap-2 text-xs"><span className="truncate">Member since {member.join_date ? new Date(member.join_date).toLocaleDateString() : '—'}</span><span className="rounded-full border border-white/30 px-2 py-1 uppercase">{member.tucoswa_status || 'Active'}</span></div>
                </div>
                <Button type="button" variant="outline" onClick={() => printMemberCard(cardMember, { name: affiliate?.official_name, acronym: affiliate?.acronym })}>Print / save card</Button>
              </CardContent>
            </Card>

            {canManage && <Card className="rounded-2xl">
              <CardHeader><CardTitle className="flex items-center gap-2"><ArrowRightLeft className="h-5 w-5" />Transfer to another affiliate</CardTitle><CardDescription>Requests require Secretary General review before the member register is changed.</CardDescription></CardHeader>
              <CardContent>
                {hasPendingTransfer ? <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">A transfer request for this member is pending review.</p> : (
                  <form onSubmit={submitTransferRequest} className="space-y-3">
                    <div className={fieldClass}><Label htmlFor="transfer-affiliate">Destination affiliate</Label><select id="transfer-affiliate" required value={transferTarget} onChange={event => setTransferTarget(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Select an affiliate</option>{remainingAffiliates.map(item => <option key={item.id} value={item.id}>{item.acronym} — {item.official_name}</option>)}</select></div>
                    <div className={fieldClass}><Label htmlFor="transfer-reason">Reason for transfer</Label><Textarea id="transfer-reason" required value={transferReason} onChange={event => setTransferReason(event.target.value)} placeholder="Explain why the member is requesting a transfer." /></div>
                    <div className="flex justify-end"><Button type="submit" disabled={isSaving || !transferTarget || !transferReason.trim()}>{isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ArrowRightLeft className="mr-2 h-4 w-4" />}Request approval</Button></div>
                  </form>
                )}
              </CardContent>
            </Card>}
          </div>

          <aside className="space-y-5 lg:sticky lg:top-5">
            <Card className="rounded-2xl">
              <CardHeader><CardTitle className="flex items-center gap-2"><CalendarDays className="h-5 w-5" />Subscription history</CardTitle><CardDescription>Member-linked subscription entries, newest first.</CardDescription></CardHeader>
              <CardContent>
                <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-2">
                  {history.length ? history.map(record => <div key={record.id} className="rounded-xl border bg-card p-3">
                    <div className="flex items-start justify-between gap-2"><p className="text-sm font-semibold">{record.transaction_date ? new Date(`${record.transaction_date}T00:00:00`).toLocaleDateString() : 'Date not recorded'}</p><Badge variant="secondary">Subscription</Badge></div>
                    <p className="mt-2 text-sm">Amount: <span className="font-semibold">{Number(record.amount || 0).toLocaleString()}</span></p>
                    {record.description && <p className="mt-1 text-xs text-muted-foreground">{record.description}</p>}
                  </div>) : <div className="rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground">No member-linked subscription entries recorded yet.</div>}
                </div>
                <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">Latest subscription date: {latestSubscription ? new Date(`${latestSubscription}T00:00:00`).toLocaleDateString() : 'Not recorded'}</p>
              </CardContent>
            </Card>
          </aside>
        </div>
      </div>
    </div>
  )
}