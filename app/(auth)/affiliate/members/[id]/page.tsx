'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import {
  ArrowLeft,
  ArrowRightLeft,
  CalendarDays,
  CreditCard,
  Loader2,
  Save,
  ShieldCheck,
  UserRound,
  Building2,
  MapPin,
  Phone,
  Mail,
  IdCard,
  Heart,
  Briefcase,
  Pencil,
  X,
  User,
} from 'lucide-react'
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
import { cn } from '@/lib/utils'
import { FullScreenLoader } from '@/components/fullScreenLoader'

type MemberRecord = Record<string, any>
type AffiliateOption = { id: string; official_name: string; acronym: string; active: boolean }
type SubscriptionRecord = {
  id: string
  amount: number
  transaction_date: string
  description: string
  source: string
}

const fieldClass = 'space-y-1.5'

const statusStyles: Record<string, string> = {
  Active: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Paid: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Pending: 'bg-amber-100 text-amber-800 border-amber-200',
  'In arrears': 'bg-rose-100 text-rose-800 border-rose-200',
  Resigned: 'bg-slate-100 text-slate-700 border-slate-200',
  Deceased: 'bg-slate-200 text-slate-600 border-slate-300',
}

function getInitials(name?: string) {
  if (!name) return '?'
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase())
    .join('')
}

function formatDate(value?: string | null) {
  if (!value) return '—'
  try {
    return new Date(value).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    })
  } catch {
    return value
  }
}

export default function AffiliateMemberPage() {
  const { user } = useAuth()
  const router = useRouter()
  const params = useParams<{ id: string }>()
  const memberId = params.id
  const role = user?.role.toLowerCase().replaceAll('_', ' ').trim()
  const canManage = role === 'affiliate secretary'
  const canView =
    canManage ||
    ['secretary general', 'branch admin', 'branch administrator', 'branch secretary'].includes(
      role ?? ''
    )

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
  const [isMounted, setIsMounted] = useState(false)
  const [isEditing, setIsEditing] = useState(false)

  useEffect(() => {
    setIsMounted(true)
  }, [])

  useEffect(() => {
    if (!user || !memberId) return
    if (!canView) {
      setIsLoading(false)
      return
    }

    let cancelled = false

    const load = async () => {
      setIsLoading(true)
      try {
        const supabase = getSupabaseBrowserClient()
        if (!supabase) throw new Error('Supabase is not configured.')

        const [memberResult, affiliateResult, historyResult, requestResult] = await Promise.all([
          supabase.from('members').select('*').eq('id', memberId).single(),
          canManage || role === 'secretary general'
            ? supabase
              .from('affiliates')
              .select('id, official_name, acronym, active')
              .order('official_name')
            : Promise.resolve({ data: [], error: null }),
          supabase
            .from('financial_records')
            .select('id, amount, transaction_date, description, source')
            .eq('member_id', memberId)
            .eq('source', 'subscription')
            .order('transaction_date', { ascending: false }),
          canManage
            ? supabase
              .from('member_transfer_requests')
              .select('id')
              .eq('member_id', memberId)
              .eq('status', 'Pending')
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

        const currentAffiliate =
          (affiliateResult.data ?? []).find(
            (item: AffiliateOption) => item.id === loadedMember.affiliate_id
          ) ?? null

        if (cancelled) return

        setMember(loadedMember)
        setDraft(loadedMember)
        setAffiliates((affiliateResult.data ?? []) as AffiliateOption[])
        setAffiliate(currentAffiliate)
        setHistory((historyResult.data ?? []) as SubscriptionRecord[])
        setHasPendingTransfer((requestResult.data ?? []).length > 0)
      } catch (error) {
        if (!cancelled) {
          toast.error(error instanceof Error ? error.message : 'Unable to load member details.')
        }
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }

    void load()
    return () => {
      cancelled = true
    }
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

      const { data, error } = await supabase
        .from('members')
        .update(updates)
        .eq('id', member.id)
        .select('*')
        .single()

      if (error) throw error

      setMember(data)
      setDraft(data)
      setIsEditing(false)
      toast.success('Member details saved.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to save member details.')
    } finally {
      setIsSaving(false)
    }
  }

  const cancelEdit = () => {
    setDraft(member)
    setIsEditing(false)
  }

  const markMemberStatus = async (status: 'Resigned' | 'Deceased') => {
    if (!canManage || !member) return
    if (!window.confirm(`Mark ${member.name} as ${status.toLowerCase()}?`)) return

    const supabase = getSupabaseBrowserClient()
    if (!supabase) {
      toast.error('Supabase is not configured.')
      return
    }

    setIsSaving(true)
    try {
      const { data, error } = await supabase
        .from('members')
        .update({ tucoswa_status: status, updated_at: new Date().toISOString() })
        .eq('id', member.id)
        .select('*')
        .single()

      if (error) throw error

      setMember(data)
      setDraft(data)
      toast.success(`Member marked as ${status.toLowerCase()}.`)
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : `Unable to mark member as ${status.toLowerCase()}.`
      )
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

  if (!canView) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <Card className="w-full max-w-md border-dashed animate-in fade-in zoom-in-95 duration-300">
          <CardContent className="flex flex-col items-center gap-3 pt-8 pb-8 text-center">
            <ShieldCheck className="h-10 w-10 text-muted-foreground/60" />
            <p className="text-sm text-muted-foreground">You do not have access to member records.</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (isLoading) {
    return <FullScreenLoader isLoading />
  }

  if (!member || !draft) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <Card className="w-full max-w-md border-dashed animate-in fade-in zoom-in-95 duration-300">
          <CardContent className="flex flex-col items-center gap-3 pt-8 pb-8 text-center">
            <UserRound className="h-10 w-10 text-muted-foreground/60" />
            <p className="text-sm text-muted-foreground">Member record not found or unavailable.</p>
            <Button variant="outline" size="sm" onClick={() => router.back()}>
              Go back
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  const setField = (field: string, value: string) =>
    setDraft((previous) => (previous ? { ...previous, [field]: value } : previous))

  const cardMember = {
    ...member,
    dob: member.date_of_birth ?? '',
    join_date: member.join_date,
  } as any

  const remainingAffiliates = affiliates.filter(
    (item) => item.active && item.id !== member.affiliate_id
  )

  const status = member.tucoswa_status || 'Active'
  const statusClass = statusStyles[status] ?? statusStyles.Active
  const photoUrl = member.photo_url?.trim() || null
  const initials = getInitials(member.name)

  return (
    <div
      className={cn(
        'min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-50/80 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950',
        'transition-opacity duration-500',
        isMounted ? 'opacity-100' : 'opacity-0'
      )}
    >
      <div className="mx-auto max-w-7xl space-y-6 p-4 pb-16 md:p-8">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2 duration-400">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="group -ml-2 text-muted-foreground hover:text-foreground"
            onClick={() => router.push(canManage ? '/affiliate' : '/members')}
          >
            <ArrowLeft className="mr-2 h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
            Back
          </Button>

          <Badge
            variant="outline"
            className={cn(
              'gap-1.5 px-3 py-1 text-xs font-medium transition-all duration-300',
              statusClass
            )}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {status}
          </Badge>
        </div>

        {/* Header */}
        <header className="space-y-1 animate-in fade-in slide-in-from-bottom-2 duration-500">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white md:text-3xl">
            Member profile
          </h1>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{member.name}</span>
            <span className="hidden sm:inline">·</span>
            <span className="font-mono text-xs tracking-wide">ID {member.member_id}</span>
          </p>
        </header>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          {/* Main column */}
          <div className="space-y-6">
            {/* ========== FLIPPING MEMBER DETAILS CARD ========== */}
            <div
              className="[perspective:1200px] animate-in fade-in slide-in-from-bottom-3 duration-500"
            >
              <div
                className={cn(
                  'relative w-full transition-transform duration-700 ease-[cubic-bezier(0.4,0.2,0.2,1)] [transform-style:preserve-3d]',
                  isEditing && '[transform:rotateY(180deg)]'
                )}
              >
                {/* ---------- FRONT (VIEW) ---------- */}
                <Card
                  className={cn(
                    'overflow-hidden rounded-2xl border-slate-200/80 shadow-sm dark:border-slate-800',
                    '[backface-visibility:hidden]'
                  )}
                >
                  {/* Header bar */}
                  <div className="relative border-b bg-gradient-to-r from-slate-900 via-slate-900 to-emerald-950 px-6 py-5 text-white">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 backdrop-blur">
                          <UserRound className="h-4.5 w-4.5" />
                        </div>
                        <div>
                          <h2 className="text-lg font-semibold leading-tight">Member details</h2>
                          <p className="text-sm text-white/65">Profile overview</p>
                        </div>
                      </div>

                      {canManage && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="shrink-0 gap-1.5 bg-white/15 text-white hover:bg-white/25 border-0"
                          onClick={() => setIsEditing(true)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                      )}
                    </div>
                  </div>

                  <CardContent className="space-y-8 p-6">
                    {/* Avatar + primary identity */}
                    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
                      <div className="relative shrink-0">
                        {photoUrl ? (
                          <img
                            src={photoUrl}
                            alt={member.name}
                            className="h-28 w-28 rounded-2xl object-cover shadow-lg ring-4 ring-white dark:ring-slate-900"
                          />
                        ) : (
                          <div className="flex h-28 w-28 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-700 text-3xl font-bold text-white shadow-lg ring-4 ring-white dark:ring-slate-900">
                            {initials}
                          </div>
                        )}
                        <div
                          className={cn(
                            'absolute -bottom-1.5 -right-1.5 rounded-full border-2 border-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide dark:border-slate-900',
                            statusClass
                          )}
                        >
                          {status}
                        </div>
                      </div>

                      <div className="flex-1 space-y-3 text-center sm:text-left">
                        <div>
                          <h3 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                            {member.name || '—'}
                          </h3>
                          <p className="mt-1 font-mono text-sm tracking-wider text-muted-foreground">
                            {member.member_id || 'No member ID'}
                          </p>
                        </div>

                        <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 sm:justify-start">
                          {member.email && (
                            <a
                              href={`mailto:${member.email}`}
                              className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-emerald-700"
                            >
                              <Mail className="h-3.5 w-3.5" />
                              {member.email}
                            </a>
                          )}
                          {member.phone && (
                            <a
                              href={`tel:${member.phone}`}
                              className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-emerald-700"
                            >
                              <Phone className="h-3.5 w-3.5" />
                              {member.phone}
                            </a>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Detail sections */}
                    <div className="space-y-6">
                      {/* Personal */}
                      <section>
                        <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          <IdCard className="h-3.5 w-3.5 text-emerald-600" />
                          Personal
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <DetailItem label="Date of birth" value={formatDate(member.date_of_birth)} />
                          <DetailItem label="Gender" value={member.gender || '—'} />
                          <DetailItem label="Address" value={member.address || '—'} className="sm:col-span-2" />
                        </div>
                      </section>

                      {/* Employment & membership */}
                      <section>
                        <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          <Briefcase className="h-3.5 w-3.5 text-emerald-600" />
                          Employment & membership
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <DetailItem label="Workplace / employer" value={member.workplace || '—'} />
                          <DetailItem label="Job category / grade" value={member.job_category || '—'} />
                          <DetailItem label="Joining date" value={formatDate(member.join_date)} />
                          <DetailItem
                            label="Subscription status"
                            value={member.subscription_status || '—'}
                            badge
                          />
                        </div>
                      </section>

                      {/* Next of kin */}
                      <section>
                        <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          <Heart className="h-3.5 w-3.5 text-emerald-600" />
                          Next of kin
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <DetailItem label="Name" value={member.next_of_kin || '—'} />
                          <DetailItem label="Phone" value={member.next_of_kin_phone || '—'} />
                        </div>
                      </section>

                      {/* Organisation */}
                      <section>
                        <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          <Building2 className="h-3.5 w-3.5 text-emerald-600" />
                          Organisation
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <DetailItem
                            label="Affiliate"
                            value={affiliate?.acronym || affiliate?.official_name || 'Not linked'}
                          />
                          <DetailItem label="Branch" value={member.branch_id || 'Not assigned'} />
                        </div>
                      </section>
                    </div>

                    {/* Quick actions (only when can manage) */}
                    {canManage && (
                      <div className="flex flex-wrap gap-2 border-t pt-5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isSaving}
                          onClick={() => void markMemberStatus('Resigned')}
                        >
                          Mark resigned
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isSaving}
                          onClick={() => void markMemberStatus('Deceased')}
                          className="border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                        >
                          Mark deceased
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* ---------- BACK (EDIT FORM) ---------- */}
                <Card
                  className={cn(
                    'absolute inset-0 overflow-hidden rounded-2xl border-slate-200/80 shadow-sm dark:border-slate-800',
                    '[backface-visibility:hidden] [transform:rotateY(180deg)]'
                  )}
                >
                  <div className="relative border-b bg-gradient-to-r from-slate-900 via-slate-900 to-emerald-950 px-6 py-5 text-white">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 backdrop-blur">
                          <Pencil className="h-4.5 w-4.5" />
                        </div>
                        <div>
                          <h2 className="text-lg font-semibold leading-tight">Edit member</h2>
                          <p className="text-sm text-white/65">Update personal & membership details</p>
                        </div>
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="shrink-0 gap-1.5 bg-white/15 text-white hover:bg-white/25 border-0"
                        onClick={cancelEdit}
                        disabled={isSaving}
                      >
                        <X className="h-3.5 w-3.5" />
                        Cancel
                      </Button>
                    </div>
                  </div>

                  <CardContent className="max-h-[70vh] overflow-y-auto p-6">
                    <form onSubmit={saveDetails} className="space-y-7">
                      <fieldset disabled={isSaving} className="space-y-7">
                        {/* Identity */}
                        <section className="space-y-4">
                          <div className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                            <IdCard className="h-4 w-4 text-emerald-600" />
                            Identity
                          </div>
                          <div className="grid gap-4 sm:grid-cols-2">
                            <div className={fieldClass}>
                              <Label htmlFor="member-name">Full name</Label>
                              <Input
                                id="member-name"
                                value={draft.name ?? ''}
                                onChange={(e) => setField('name', e.target.value)}
                                required
                                className="transition-shadow focus-visible:ring-emerald-500/30"
                              />
                            </div>
                            <div className={fieldClass}>
                              <Label htmlFor="member-number">Member ID</Label>
                              <Input
                                id="member-number"
                                value={draft.member_id ?? ''}
                                onChange={(e) => setField('member_id', e.target.value)}
                                required
                                className="font-mono transition-shadow focus-visible:ring-emerald-500/30"
                              />
                            </div>
                            <div className={fieldClass}>
                              <Label htmlFor="member-dob">Date of birth</Label>
                              <Input
                                id="member-dob"
                                type="date"
                                value={String(draft.date_of_birth ?? '').slice(0, 10)}
                                onChange={(e) => setField('date_of_birth', e.target.value)}
                                className="transition-shadow focus-visible:ring-emerald-500/30"
                              />
                            </div>
                            <div className={fieldClass}>
                              <Label htmlFor="member-gender">Gender</Label>
                              <select
                                id="member-gender"
                                value={draft.gender ?? 'Other'}
                                onChange={(e) => setField('gender', e.target.value)}
                                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/30"
                              >
                                <option>Female</option>
                                <option>Male</option>
                                <option>Other</option>
                              </select>
                            </div>
                          </div>
                        </section>

                        {/* Contact */}
                        <section className="space-y-4">
                          <div className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                            <Phone className="h-4 w-4 text-emerald-600" />
                            Contact
                          </div>
                          <div className="grid gap-4 sm:grid-cols-2">
                            <div className={fieldClass}>
                              <Label htmlFor="member-email">Email</Label>
                              <div className="relative">
                                <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/60" />
                                <Input
                                  id="member-email"
                                  type="email"
                                  value={draft.email ?? ''}
                                  onChange={(e) => setField('email', e.target.value)}
                                  className="pl-9 transition-shadow focus-visible:ring-emerald-500/30"
                                />
                              </div>
                            </div>
                            <div className={fieldClass}>
                              <Label htmlFor="member-phone">Phone</Label>
                              <div className="relative">
                                <Phone className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/60" />
                                <Input
                                  id="member-phone"
                                  value={draft.phone ?? ''}
                                  onChange={(e) => setField('phone', e.target.value)}
                                  className="pl-9 transition-shadow focus-visible:ring-emerald-500/30"
                                />
                              </div>
                            </div>
                            <div className={cn(fieldClass, 'sm:col-span-2')}>
                              <Label htmlFor="member-address">Address</Label>
                              <div className="relative">
                                <MapPin className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/60" />
                                <Input
                                  id="member-address"
                                  value={draft.address ?? ''}
                                  onChange={(e) => setField('address', e.target.value)}
                                  className="pl-9 transition-shadow focus-visible:ring-emerald-500/30"
                                />
                              </div>
                            </div>
                          </div>
                        </section>

                        {/* Employment & membership */}
                        <section className="space-y-4">
                          <div className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                            <Briefcase className="h-4 w-4 text-emerald-600" />
                            Employment & membership
                          </div>
                          <div className="grid gap-4 sm:grid-cols-2">
                            <div className={fieldClass}>
                              <Label htmlFor="member-workplace">Workplace / employer</Label>
                              <Input
                                id="member-workplace"
                                value={draft.workplace ?? ''}
                                onChange={(e) => setField('workplace', e.target.value)}
                                className="transition-shadow focus-visible:ring-emerald-500/30"
                              />
                            </div>
                            <div className={fieldClass}>
                              <Label htmlFor="member-job">Job category / grade</Label>
                              <Input
                                id="member-job"
                                value={draft.job_category ?? ''}
                                onChange={(e) => setField('job_category', e.target.value)}
                                className="transition-shadow focus-visible:ring-emerald-500/30"
                              />
                            </div>
                            <div className={fieldClass}>
                              <Label htmlFor="member-join-date">Joining date</Label>
                              <Input
                                id="member-join-date"
                                type="date"
                                value={String(draft.join_date ?? '').slice(0, 10)}
                                onChange={(e) => setField('join_date', e.target.value)}
                                className="transition-shadow focus-visible:ring-emerald-500/30"
                              />
                            </div>
                            <div className={fieldClass}>
                              <Label htmlFor="member-subscription">Subscription status</Label>
                              <select
                                id="member-subscription"
                                value={draft.subscription_status ?? 'Pending'}
                                onChange={(e) => setField('subscription_status', e.target.value)}
                                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/30"
                              >
                                <option>Paid</option>
                                <option>Pending</option>
                                <option>In arrears</option>
                              </select>
                            </div>
                            <div className={cn(fieldClass, 'sm:col-span-2')}>
                              <Label htmlFor="member-photo">Photo URL</Label>
                              <Input
                                id="member-photo"
                                type="url"
                                value={draft.photo_url ?? ''}
                                onChange={(e) => setField('photo_url', e.target.value)}
                                placeholder="https://…"
                                className="transition-shadow focus-visible:ring-emerald-500/30"
                              />
                            </div>
                          </div>
                        </section>

                        {/* Next of kin */}
                        <section className="space-y-4">
                          <div className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                            <Heart className="h-4 w-4 text-emerald-600" />
                            Next of kin
                          </div>
                          <div className="grid gap-4 sm:grid-cols-2">
                            <div className={fieldClass}>
                              <Label htmlFor="member-next-of-kin">Name</Label>
                              <Input
                                id="member-next-of-kin"
                                value={draft.next_of_kin ?? ''}
                                onChange={(e) => setField('next_of_kin', e.target.value)}
                                className="transition-shadow focus-visible:ring-emerald-500/30"
                              />
                            </div>
                            <div className={fieldClass}>
                              <Label htmlFor="member-next-of-kin-phone">Phone</Label>
                              <Input
                                id="member-next-of-kin-phone"
                                value={draft.next_of_kin_phone ?? ''}
                                onChange={(e) => setField('next_of_kin_phone', e.target.value)}
                                className="transition-shadow focus-visible:ring-emerald-500/30"
                              />
                            </div>
                          </div>
                        </section>
                      </fieldset>

                      {/* Affiliate / Branch (read-only) */}
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="rounded-xl border bg-slate-50/80 p-4 dark:bg-slate-900/50">
                          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                            <Building2 className="h-3.5 w-3.5" />
                            Affiliate
                          </div>
                          <p className="mt-1.5 font-medium">
                            {affiliate?.acronym || affiliate?.official_name || 'Not linked'}
                          </p>
                        </div>
                        <div className="rounded-xl border bg-slate-50/80 p-4 dark:bg-slate-900/50">
                          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                            <MapPin className="h-3.5 w-3.5" />
                            Branch
                          </div>
                          <p className="mt-1.5 font-medium">{member.branch_id || 'Not assigned'}</p>
                        </div>
                      </div>

                      {/* Form actions */}
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-5">
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isSaving}
                            onClick={() => void markMemberStatus('Resigned')}
                          >
                            Mark resigned
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isSaving}
                            onClick={() => void markMemberStatus('Deceased')}
                            className="border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                          >
                            Mark deceased
                          </Button>
                        </div>

                        <div className="flex gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            disabled={isSaving}
                            onClick={cancelEdit}
                          >
                            Cancel
                          </Button>
                          <Button
                            type="submit"
                            disabled={isSaving}
                            className="min-w-[130px] bg-emerald-600 transition-all hover:bg-emerald-700 active:scale-[0.98]"
                          >
                            {isSaving ? (
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            ) : (
                              <Save className="mr-2 h-4 w-4" />
                            )}
                            Save changes
                          </Button>
                        </div>
                      </div>
                    </form>
                  </CardContent>
                </Card>
              </div>
            </div>

            {/* Membership card */}
            <Card className="overflow-hidden rounded-2xl border-slate-200/80 shadow-sm transition-all duration-300 hover:shadow-md dark:border-slate-800 animate-in fade-in slide-in-from-bottom-4 duration-600">
              <CardHeader className="px-6 py-5">
                <CardTitle className="flex items-center gap-2.5 text-lg">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50">
                    <CreditCard className="h-4.5 w-4.5" />
                  </div>
                  Membership card
                </CardTitle>
                <CardDescription>Preview and print-ready version</CardDescription>
              </CardHeader>

              <CardContent className="space-y-5 px-6 pb-6">
                <div className="relative mx-auto aspect-[1.586] w-full max-w-md overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-900 p-6 text-white shadow-xl transition-transform duration-500 hover:scale-[1.02]">
                  <div className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-emerald-500/20 blur-2xl" />
                  <div className="pointer-events-none absolute -bottom-10 -left-10 h-40 w-40 rounded-full bg-emerald-400/10 blur-3xl" />

                  <div className="relative z-10 flex h-full flex-col justify-between">
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-[0.25em] text-emerald-300/90">
                        ZATUC · {affiliate?.acronym || 'Member'}
                      </div>
                      <div className="mt-6 truncate text-xl font-bold tracking-tight md:text-2xl">
                        {member.name}
                      </div>
                      <div className="mt-1 font-mono text-sm tracking-widest text-emerald-100/90">
                        {member.member_id}
                      </div>
                    </div>

                    <div className="flex items-end justify-between gap-3 text-xs">
                      <span className="truncate text-white/70">
                        Member since{' '}
                        {member.join_date
                          ? new Date(member.join_date).toLocaleDateString(undefined, {
                            year: 'numeric',
                            month: 'short',
                          })
                          : '—'}
                      </span>
                      <span
                        className={cn(
                          'rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide',
                          status === 'Active'
                            ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-100'
                            : 'border-white/30 bg-white/10 text-white/80'
                        )}
                      >
                        {status}
                      </span>
                    </div>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  className="w-full transition-all hover:bg-slate-50 active:scale-[0.99] sm:w-auto"
                  onClick={() =>
                    printMemberCard(cardMember, {
                      name: affiliate?.official_name,
                      acronym: affiliate?.acronym,
                    })
                  }
                >
                  <CreditCard className="mr-2 h-4 w-4" />
                  Print / save card
                </Button>
              </CardContent>
            </Card>

            {/* Transfer card */}
            {canManage && (
              <Card className="overflow-hidden rounded-2xl border-slate-200/80 shadow-sm transition-all duration-300 hover:shadow-md dark:border-slate-800 animate-in fade-in slide-in-from-bottom-5 duration-700">
                <CardHeader className="px-6 py-5">
                  <CardTitle className="flex items-center gap-2.5 text-lg">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-950/50">
                      <ArrowRightLeft className="h-4.5 w-4.5" />
                    </div>
                    Transfer to another affiliate
                  </CardTitle>
                  <CardDescription>
                    Requests require Secretary General review before the member register is changed
                  </CardDescription>
                </CardHeader>

                <CardContent className="px-6 pb-6">
                  {hasPendingTransfer ? (
                    <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                      <div className="mt-0.5 h-2 w-2 shrink-0 rounded-full bg-amber-500 animate-pulse" />
                      <p>A transfer request for this member is pending review.</p>
                    </div>
                  ) : (
                    <form onSubmit={submitTransferRequest} className="space-y-4">
                      <div className={fieldClass}>
                        <Label htmlFor="transfer-affiliate">Destination affiliate</Label>
                        <select
                          id="transfer-affiliate"
                          required
                          value={transferTarget}
                          onChange={(e) => setTransferTarget(e.target.value)}
                          className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/30"
                        >
                          <option value="">Select an affiliate</option>
                          {remainingAffiliates.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.acronym} — {item.official_name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className={fieldClass}>
                        <Label htmlFor="transfer-reason">Reason for transfer</Label>
                        <Textarea
                          id="transfer-reason"
                          required
                          value={transferReason}
                          onChange={(e) => setTransferReason(e.target.value)}
                          placeholder="Explain why the member is requesting a transfer…"
                          className="min-h-[90px] resize-none transition-shadow focus-visible:ring-emerald-500/30"
                        />
                      </div>

                      <div className="flex justify-end pt-1">
                        <Button
                          type="submit"
                          disabled={isSaving || !transferTarget || !transferReason.trim()}
                          className="bg-slate-900 transition-all hover:bg-slate-800 active:scale-[0.98]"
                        >
                          {isSaving ? (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          ) : (
                            <ArrowRightLeft className="mr-2 h-4 w-4" />
                          )}
                          Request approval
                        </Button>
                      </div>
                    </form>
                  )}
                </CardContent>
              </Card>
            )}
          </div>

          {/* Sidebar */}
          <aside className="space-y-5 lg:sticky lg:top-6">
            <Card className="overflow-hidden rounded-2xl border-slate-200/80 shadow-sm transition-all duration-300 hover:shadow-md dark:border-slate-800 animate-in fade-in slide-in-from-right-4 duration-600">
              <CardHeader className="px-5 py-4">
                <CardTitle className="flex items-center gap-2 text-base">
                  <CalendarDays className="h-4.5 w-4.5 text-emerald-600" />
                  Subscription history
                </CardTitle>
                <CardDescription className="text-xs">Newest entries first</CardDescription>
              </CardHeader>

              <CardContent className="px-5 pb-5">
                <div className="max-h-[52vh] space-y-2.5 overflow-y-auto pr-1">
                  {history.length ? (
                    history.map((record) => (
                      <div
                        key={record.id}
                        className="group rounded-xl border bg-card p-3.5 transition-all duration-200 hover:border-emerald-200 hover:bg-emerald-50/30 dark:hover:border-emerald-900/50 dark:hover:bg-emerald-950/20"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold tabular-nums">
                            {record.transaction_date
                              ? new Date(`${record.transaction_date}T00:00:00`).toLocaleDateString(
                                undefined,
                                { year: 'numeric', month: 'short', day: 'numeric' }
                              )
                              : 'Date not recorded'}
                          </p>
                          <Badge variant="secondary" className="text-[10px] font-medium">
                            Subscription
                          </Badge>
                        </div>
                        <p className="mt-1.5 text-sm">
                          Amount:{' '}
                          <span className="font-semibold tabular-nums">
                            {Number(record.amount || 0).toLocaleString()}
                          </span>
                        </p>
                        {record.description && (
                          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                            {record.description}
                          </p>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="rounded-xl border border-dashed p-6 text-center">
                      <CalendarDays className="mx-auto mb-2 h-8 w-8 text-muted-foreground/40" />
                      <p className="text-sm text-muted-foreground">
                        No subscription entries recorded yet
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-4 border-t pt-3">
                  <p className="text-xs text-muted-foreground">
                    Latest subscription:{' '}
                    <span className="font-medium text-foreground">
                      {latestSubscription
                        ? new Date(`${latestSubscription}T00:00:00`).toLocaleDateString()
                        : 'Not recorded'}
                    </span>
                  </p>
                </div>
              </CardContent>
            </Card>
          </aside>
        </div>
      </div>
    </div>
  )
}

/** Small helper for the front-side detail rows */
function DetailItem({
  label,
  value,
  className,
  badge,
}: {
  label: string
  value: string
  className?: string
  badge?: boolean
}) {
  return (
    <div
      className={cn(
        'rounded-xl border bg-slate-50/60 px-4 py-3 dark:bg-slate-900/40',
        className
      )}
    >
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      {badge ? (
        <Badge
          variant="secondary"
          className={cn(
            'mt-1.5 font-medium',
            statusStyles[value] ?? 'bg-slate-100 text-slate-700'
          )}
        >
          {value}
        </Badge>
      ) : (
        <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">{value}</p>
      )}
    </div>
  )
}