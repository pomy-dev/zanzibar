'use client'

import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { createContext, useCallback, useContext, useMemo, useState, useRef, useEffect } from 'react'
import {
  ArrowDownRight, ArrowUpRight, CalendarDays, Check, CheckCircle2, ChevronRight,
  Clock3, FileText, FolderKanban, Headphones, Loader2, MapPin,
  Pencil, Plus, Save, ShieldCheck, Users, X, Upload, Archive, Trash2, Download,
  ArrowLeft, Search, Mail, Smartphone, UserRoundCheck, UserRoundX, IdCard, MoreHorizontal,
  FileSpreadsheet, FileType2, Printer, Banknote
} from 'lucide-react'
import { AddMemberModal } from '@/components/modals/add-member-modal'
import { BulkImportModal } from '@/components/modals/bulk-import-modal'
import { printMemberCard, escapeHtml } from '@/lib/constants'
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import {
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle,
} from '@/components/ui/sheet'
import { useAuth } from '@/lib/auth-context'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'
import {
  createAffiliatePayment, deleteAffiliateDocument, getAffiliateDocuments,
  getAffiliatePayments, getAffiliateLeadership, getAffiliateStatusHistory,
  uploadAffiliateDocument, updateAffiliateDocument,
  getAffiliatePaymentReceiptUrl, uploadAffiliatePaymentReceipt, updateMember,
} from '@/services/affiliate-service'
import { getAllUsersWithRoles } from '@/services/auth-services'
import { createHelpdeskCase, getHelpdeskCases } from '@/services/help-desk-service'
import { FileCaseModal } from '@/components/modals/file-case-modal'
import { DocumentShareMenu } from '@/components/modals/document-share-menu'
import { HelpDeskCase, AppUser, Member } from '@/lib/types'
import { toast } from 'sonner'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { FullScreenLoader } from '@/components/fullScreenLoader'

type AffiliateProfile = {
  name: string
  acronym: string
  affiliateCode: string
  status: string
  standing: string
  updated: string
  contact: string
  email: string
  phone: string
  address: string
}

type AffiliateExtraDetails = {
  registrationNumber: string
  affiliationDate: string
  foundingDate: string
  postalAddress: string
  website: string
  socialMedia: string
  correspondenceEmail: string
  correspondencePhone: string
  bankDetails: string
  ageGroups: string
}

type MembershipData = {
  declared: number
  paid: number
  women: number
  men: number
  other: number
  stewards: number
  executiveCommittee: number
  regions: string
  sectors: string
  lastCongress: string
  constitutionVersion: string
}

type DueRow = {
  id: string
  date: string
  reference: string
  amount: number
  status: string
  fileName?: string
  fileType?: string
  fileDataUrl?: string
  receiptPath?: string
}

type Project = {
  id: string
  title: string
  status: string
  progress: number
  lead: string
  archived?: boolean
}

type EventItem = {
  id: string
  date: string
  title: string
  place: string
  kind: string
  archived?: boolean
}

type DocumentItem = {
  id: string
  name: string
  type: string
  caption: string
  date: string // ISO or display; we sort by Date.parse
  fileName?: string
  fileType?: string
  fileDataUrl?: string
  archived?: boolean
}

type SupportCase = { id: string; title: string; status: string; updated: string }

const AffiliateCanManageContext = createContext(false)
const MEMBER_PAGE_SIZE = 15

const money = (amount: number) => `E${amount.toLocaleString('en-SZ')}`

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function sortDocsByDateDesc(items: DocumentItem[]) {
  return [...items].sort((a, b) => {
    const ta = Date.parse(a.date) || 0
    const tb = Date.parse(b.date) || 0
    return tb - ta
  })
}

/** Inline edit: display → input when Edit is clicked */
function EditableField({
  label,
  value,
  onSave,
  type = 'text',
  multiline = false,
  className = '',
  displayClassName = '',
  placeholder,
  readOnly = false,
}: {
  label: string
  value: string
  onSave: (next: string) => void | Promise<void>
  type?: 'text' | 'email' | 'tel' | 'number' | 'date'
  multiline?: boolean
  className?: string
  displayClassName?: string
  placeholder?: string
  readOnly?: boolean
}) {
  const canManage = useContext(AffiliateCanManageContext)
  readOnly = readOnly || !canManage
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const [saving, setSaving] = useState(false)

  const startEdit = () => {
    if (readOnly) return
    setDraft(value)
    setEditing(true)
  }

  const cancel = () => {
    setDraft(value)
    setEditing(false)
  }

  const save = async () => {
    setSaving(true)
    try {
      await onSave(draft.trim())
      setEditing(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to save this change.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={`rounded-xl border bg-card p-4 ${className}`}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        {!readOnly && !editing && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={startEdit}
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </Button>
        )}
      </div>

      {editing ? (
        <div className="space-y-2">
          {multiline ? (
            <Textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={placeholder}
              disabled={saving}
              className="min-h-[80px] text-sm"
              autoFocus
            />
          ) : (
            <Input
              type={type}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={placeholder}
              disabled={saving}
              className="h-9 text-sm"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') void save()
                if (e.key === 'Escape') cancel()
              }}
            />
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" disabled={saving} onClick={cancel}>
              <X className="mr-1 h-3.5 w-3.5" />
              Cancel
            </Button>
            <Button type="button" size="sm" disabled={saving} onClick={() => void save()}>
              {saving ? (
                <>
                  <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                  Saving…
                </>
              ) : (
                <>
                  <Check className="mr-1 h-3.5 w-3.5" />
                  Save
                </>
              )}
            </Button>
          </div>
        </div>
      ) : (
        <p className={`text-sm font-medium text-foreground ${displayClassName}`}>
          {value || <span className="font-normal text-muted-foreground">Not set</span>}
        </p>
      )}
    </div>
  )
}

function EditableNumberField({
  label,
  value,
  onSave,
}: {
  label: string
  value: number
  onSave: (next: number) => void | Promise<void>
}) {
  return (
    <EditableField
      label={label}
      value={String(value)}
      type="number"
      onSave={async (raw) => {
        const n = Number(raw.replace(/,/g, ''))
        if (Number.isFinite(n) && n >= 0) await onSave(n)
      }}
      displayClassName="text-lg"
    />
  )
}

export function AffiliateDashboardPage() {
  const { user, logout } = useAuth()
  const router = useRouter()
  const params = useParams<{ id?: string }>()
  const routeId = typeof params?.id === 'string' ? params.id : undefined

  const normalizedRole = user?.role.toLowerCase().replaceAll('_', ' ').trim()
  const isAffiliateSecretary = normalizedRole === 'affiliate secretary'
  const isSecretaryGeneral = normalizedRole === 'secretary general'

  const canManage = isAffiliateSecretary
  let targetAffiliateId = isAffiliateSecretary ? user?.affiliateId : routeId

  const [users, setUsers] = useState<AppUser[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [section, setSection] = useState('Overview')
  const [affiliate, setAffiliate] = useState<AffiliateProfile>()
  const [extraDetails, setExtraDetails] = useState<AffiliateExtraDetails>({ registrationNumber: '', affiliationDate: '', foundingDate: '', postalAddress: '', website: '', socialMedia: '', correspondenceEmail: '', correspondencePhone: '', bankDetails: '', ageGroups: '' })
  const [statusHistory, setStatusHistory] = useState<any[]>([])
  const [membership, setMembership] = useState<MembershipData>()
  const [affiliateMembers, setAffiliateMembers] = useState<Member[]>([])
  const [lastSubscriptionByMember, setLastSubscriptionByMember] = useState<Record<string, string>>({})
  const [executiveCommitteeMemberIds, setExecutiveCommitteeMemberIds] = useState<string[]>([])
  const [committeeDraftIds, setCommitteeDraftIds] = useState<string[]>([])
  const [isEditingCommittee, setIsEditingCommittee] = useState(false)
  const [isSavingCommittee, setIsSavingCommittee] = useState(false)
  const [showCommitteeSheet, setShowCommitteeSheet] = useState(false)
  const [committeeSearch, setCommitteeSearch] = useState('')
  const [memberSearch, setMemberSearch] = useState('')
  const [memberStatusFilter, setMemberStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [subscriptionFilter, setSubscriptionFilter] = useState<'all' | 'Paid' | 'Pending' | 'In arrears'>('all')
  const [memberPage, setMemberPage] = useState(1)
  const [joinDateFrom, setJoinDateFrom] = useState('')
  const [joinDateTo, setJoinDateTo] = useState('')
  const [memberActionId, setMemberActionId] = useState<string | null>(null)
  const [showAddMember, setShowAddMember] = useState(false)
  const [showBulkImport, setShowBulkImport] = useState(false)
  const [memberBusy, setMemberBusy] = useState(false)
  const [dueRows, setDueRows] = useState<DueRow[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [events, setEvents] = useState<EventItem[]>([])
  const [documents, setDocuments] = useState<DocumentItem[]>([])
  const [cases, setCases] = useState<SupportCase[]>([])
  const [leadership, setLeadership] = useState<{ position: string; name: string; email?: string; phone?: string }[]>([])
  const [isLoadingAffiliate, setIsLoadingAffiliate] = useState(true)
  const [currentAffiliate, setCurrentAffiliate] = useState<{ id: string; name: string } | null>(null)
  const [showFileCase, setShowFileCase] = useState(false)
  const [isFilingCase, setIsFilingCase] = useState(false)
  const [monthlyRate, setMonthlyRate] = useState('E25 / member')
  const [savingBanner, setSavingBanner] = useState<string | null>(null)

  const [showAddDue, setShowAddDue] = useState(false)
  const [showAddProgramme, setShowAddProgramme] = useState(false)
  const [showAddEvent, setShowAddEvent] = useState(false)
  const [showUploadDoc, setShowUploadDoc] = useState(false)
  const [previewDoc, setPreviewDoc] = useState<DocumentItem | null>(null)

  const [programmesView, setProgrammesView] = useState<'active' | 'archived'>('active')
  const [documentsView, setDocumentsView] = useState<'active' | 'archived'>('active')

  // form state for modals
  const [dueForm, setDueForm] = useState({ date: '', reference: '', amount: '', status: 'Received' })
  const [dueFile, setDueFile] = useState<File | null>(null)
  const [duePreview, setDuePreview] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  const [programmeForm, setProgrammeForm] = useState({ title: '', status: 'Planning', progress: '0', lead: '' })
  const [eventForm, setEventForm] = useState({ title: '', date: '', place: '', kind: 'Meeting' })

  const [docForm, setDocForm] = useState({ name: '', type: 'Other', caption: '' })
  const [docFile, setDocFile] = useState<File | null>(null)
  const [docPreview, setDocPreview] = useState<string | null>(null)
  const [modalBusy, setModalBusy] = useState(false)

  useEffect(() => {
    if (!user) return
    let cancelled = false
    setIsLoadingAffiliate(true)
    setLoadError(null)

    const loadAllSystemUsers = async () => {
      try {
        const supabase = getSupabaseBrowserClient()
        if (!supabase) throw new Error('Supabase is not configured.')
        const {
          data: { session },
          error,
        } = await supabase.auth.getSession()
        if (error) throw error
        if (!session) return

        const loadedUsers = await getAllUsersWithRoles(supabase, session)

        if (!cancelled) {
          setUsers(loadedUsers!)
        }
      } catch (error) {
        toast.success(`Failed to load users: ${error}`)
      }
    }

    const loadAffiliateSupportData = async () => {
      const supabase = getSupabaseBrowserClient()
      if (!supabase) throw new Error('Supabase is not configured.')

      if (!targetAffiliateId) {
        if (!cancelled) {
          setCurrentAffiliate(null)
          setCases([])
          setIsLoadingAffiliate(false)
        }
        return
      }
      setIsLoading(true)
      const [{ data: affiliateRow, error: affiliateError },
        loadedCases, loadedDocuments, loadedPayments, loadedLeadership,
        loadedStatusHistory, projectsResult, eventsResult, membersResult, memberSubscriptionsResult] = await Promise.all([
          supabase
            .from('affiliates')
            .select('*')
            .eq('id', targetAffiliateId).single(),
          getHelpdeskCases(supabase),
          getAffiliateDocuments(supabase, targetAffiliateId),
          getAffiliatePayments(supabase, targetAffiliateId),
          getAffiliateLeadership(supabase, targetAffiliateId),
          getAffiliateStatusHistory(supabase, targetAffiliateId),
          supabase.from('projects').select('*').eq('affiliate_id', targetAffiliateId).order('created_at', { ascending: false }),
          supabase.from('events').select('*').eq('affiliate_id', targetAffiliateId).order('event_date', { ascending: true }),
          supabase.from('members').select('*').eq('affiliate_id', targetAffiliateId).order('created_at', { ascending: false }),
          supabase.from('financial_records').select('member_id, transaction_date').eq('source', 'subscription').not('member_id', 'is', null).order('transaction_date', { ascending: false }),
        ])
      if (affiliateError) throw affiliateError
      if (projectsResult.error) throw projectsResult.error
      if (eventsResult.error) throw eventsResult.error
      if (membersResult.error) throw membersResult.error
      if (memberSubscriptionsResult.error) throw memberSubscriptionsResult.error
      if (cancelled) return

      const contact = affiliateRow.correspondence_contact ?? {}
      setAffiliate({
        name: affiliateRow.official_name, acronym: affiliateRow.acronym, affiliateCode: affiliateRow.affiliate_id,
        status: affiliateRow.status, standing: affiliateRow.financial_standing,
        updated: affiliateRow.updated_at ? new Date(affiliateRow.updated_at).toLocaleDateString() : '—',
        contact: contact.name ?? '', email: affiliateRow.email ?? '',
        phone: (affiliateRow.phone_numbers ?? []).join(', '), address: affiliateRow.physical_address ?? '',
      })
      setExtraDetails({
        registrationNumber: affiliateRow.registration_number ?? '', affiliationDate: affiliateRow.affiliation_date ?? '',
        foundingDate: affiliateRow.founding_date ?? '', postalAddress: affiliateRow.postal_address ?? '',
        website: affiliateRow.website ?? '', socialMedia: affiliateRow.social_media ?? '',
        correspondenceEmail: contact.email ?? '', correspondencePhone: contact.phone ?? '', bankDetails: affiliateRow.bank_details ?? '', ageGroups: affiliateRow.age_groups ?? '',
      })
      const breakdown = affiliateRow.gender_breakdown ?? {}
      console.log('Affiliate membership breakdown:', affiliateRow)
      setMembership({
        declared: affiliateRow.declared_membership ?? 0, paid: affiliateRow.paid_up_membership ?? 0,
        women: breakdown.female ?? 0, men: breakdown.male ?? 0, other: breakdown.other ?? 0,
        stewards: affiliateRow.shop_stewards ?? 0, executiveCommittee: affiliateRow.executive_committee_size ?? 0,
        regions: (affiliateRow.regions ?? []).join(', '), sectors: (affiliateRow.sectors ?? []).join(', '),
        lastCongress: affiliateRow.last_congress_date ?? '', constitutionVersion: affiliateRow.constitution_version ?? '',
      })
      setExecutiveCommitteeMemberIds(Array.isArray(affiliateRow.executive_committee_member_ids)
        ? affiliateRow.executive_committee_member_ids.filter((id: unknown): id is string => typeof id === 'string')
        : [])
      setMonthlyRate(affiliateRow.dues_rate ?? '')
      setLeadership(loadedLeadership.map((leader: any) => ({ position: leader.position, name: leader.name, email: leader.email, phone: leader.phone })))
      setStatusHistory(loadedStatusHistory)
      setDueRows(await Promise.all(loadedPayments.map(async (payment: any) => {
        let fileDataUrl: string | undefined
        if (payment.receipt_path) {
          try {
            fileDataUrl = await getAffiliatePaymentReceiptUrl(supabase, payment.receipt_path)
          } catch (error) {
            console.error('Unable to retrieve payment receipt URL:', error)
          }
        }
        return {
          id: payment.id, date: payment.payment_date ?? payment.recorded_at,
          reference: payment.reference ?? '', amount: Number(payment.amount), status: payment.status ?? 'Received',
          fileName: payment.notes?.match(/Receipt: (.+)/)?.[1],
          fileDataUrl, receiptPath: payment.receipt_path ?? undefined,
        }
      })))
      setDocuments(loadedDocuments.map((document: any) => ({
        id: document.id, name: document.name, type: document.category, caption: document.version ?? '',
        date: document.uploaded_at, fileName: document.name, fileType: '', fileDataUrl: document.url,
        archived: Boolean(document.archived_at),
      })))
      setProjects((projectsResult.data ?? []).map((project: any) => ({
        id: project.id, title: project.title, status: project.status.replaceAll('_', ' '),
        progress: Number(project.progress ?? 0), lead: project.coordinator ?? '', archived: Boolean(project.archived),
      })))
      setEvents((eventsResult.data ?? []).map((event: any) => ({
        id: event.id, date: String(event.event_date).slice(0, 10), title: event.title, place: event.location,
        kind: event.event_kind ?? 'Event', archived: Boolean(event.archived),
      })))

      setCurrentAffiliate({ id: affiliateRow.id, name: affiliateRow.official_name })
      const membersForAffiliate = (membersResult.data ?? [])
        .filter((member: any) => member.affiliate_id === affiliateRow.id)
        .map((member: any) => ({ ...member, dob: member.date_of_birth ?? '', join_date: member.join_date }))
      setAffiliateMembers(membersForAffiliate)
      const lastSubscriptionDates: Record<string, string> = {}
      for (const record of memberSubscriptionsResult.data ?? []) {
        if (record.member_id && !lastSubscriptionDates[record.member_id]) {
          lastSubscriptionDates[record.member_id] = record.transaction_date
        }
      }
      setLastSubscriptionByMember(lastSubscriptionDates)

      setCases(loadedCases
        ?.filter((item) => item.affiliate_id === targetAffiliateId)
        .map((item) => ({
          id: item.id,
          title: item.title,
          status: item.status.replace(/_/g, ' '),
          updated: new Date(item.updated_at).toLocaleDateString(),
        })))
    }

    void loadAffiliateSupportData().catch((error: unknown) => {
      console.error('Unable to load affiliate support cases:', error)
      if (!cancelled) {
        const message = error instanceof Error ? error.message : 'Unable to load affiliate details.'
        setLoadError(message)
        toast.error(message)
      }
    }).finally(() => { if (!cancelled) setIsLoadingAffiliate(false); setIsLoading(false) })

    void loadAllSystemUsers().catch((error: unknown) => {
      console.error('Unable to load users:', error)
    })
    return () => { cancelled = true }
  }, [user, targetAffiliateId])

  const sections = ['Overview', 'About', 'Membership', 'Dues & finance', 'Programmes', 'Documents', 'Support']
  const duesChart = dueRows.slice(0, 4).reverse().map(row => ({ month: new Date(row.date).toLocaleDateString('en', { month: 'short' }), amount: row.amount }))

  const maxDues = Math.max(1, ...duesChart.map((item) => item.amount))
  const paidUpPct = membership?.declared
    ? Math.round((membership.paid / membership.declared) * 100)
    : 0
  const gap = Math.max(0, membership?.declared! - membership?.paid!)
  const totalDues2026 = dueRows.reduce((sum, row) => sum + row.amount, 0)
  const memberGenderCounts = {
    men: affiliateMembers.filter((member) => String(member.gender ?? '').toLowerCase() === 'male').length,
    women: affiliateMembers.filter((member) => String(member.gender ?? '').toLowerCase() === 'female').length,
    other: affiliateMembers.filter((member) => String(member.gender ?? '').toLowerCase() === 'other').length,
  }
  const genderReportedTotal = memberGenderCounts.men + memberGenderCounts.women + memberGenderCounts.other
  const memberGenderTotal = affiliateMembers.length
  const genderChartTotal = Math.max(1, memberGenderTotal)
  const genderUnspecified = Math.max(0, memberGenderTotal - genderReportedTotal)
  const activeSubscribed = affiliateMembers.filter((member) => (member.tucoswa_status ?? 'Active') === 'Active' && member.subscription_status === 'Paid').length
  const activeSubscriptionPct = affiliateMembers.length
    ? Math.round((activeSubscribed / affiliateMembers.length) * 100)
    : 0
  const unpaidSubscriptionCount = affiliateMembers.filter((member) => member.subscription_status !== 'Paid').length
  const activeMemberCount = affiliateMembers.filter((member) => (member.tucoswa_status ?? 'Active') === 'Active').length
  const genderFemaleEnd = memberGenderCounts.women / genderChartTotal * 100
  const genderMaleEnd = genderFemaleEnd + memberGenderCounts.men / genderChartTotal * 100
  const genderOtherEnd = genderMaleEnd + memberGenderCounts.other / genderChartTotal * 100

  const filteredAffiliateMembers = useMemo(() => {
    const query = memberSearch.trim().toLowerCase()
    return affiliateMembers.filter((member) => {
      const active = (member.tucoswa_status ?? 'Active') === 'Active'
      const matchesStatus = memberStatusFilter === 'all' || (memberStatusFilter === 'active' ? active : !active)
      const subscriptionStatus = member.subscription_status ?? 'Pending'
      const matchesSubscription = subscriptionFilter === 'all' || subscriptionStatus === subscriptionFilter
      const joinDate = String(member.join_date ?? '').slice(0, 10)
      const matchesJoinDate = (!joinDateFrom || joinDate >= joinDateFrom) && (!joinDateTo || joinDate <= joinDateTo)
      const matchesQuery = !query || [member.member_id, member.name, member.email, member.phone]
        .some((value) => String(value ?? '').toLowerCase().includes(query))
      return matchesStatus && matchesSubscription && matchesJoinDate && matchesQuery
    })
  }, [affiliateMembers, memberSearch, memberStatusFilter, subscriptionFilter, joinDateFrom, joinDateTo])

  const memberPageCount = Math.max(1, Math.ceil(filteredAffiliateMembers.length / MEMBER_PAGE_SIZE))
  const currentMemberPage = Math.min(memberPage, memberPageCount)
  const pagedAffiliateMembers = filteredAffiliateMembers.slice(
    (currentMemberPage - 1) * MEMBER_PAGE_SIZE,
    currentMemberPage * MEMBER_PAGE_SIZE,
  )
  const firstVisibleMember = filteredAffiliateMembers.length
    ? (currentMemberPage - 1) * MEMBER_PAGE_SIZE + 1
    : 0
  const lastVisibleMember = Math.min(currentMemberPage * MEMBER_PAGE_SIZE, filteredAffiliateMembers.length)

  useEffect(() => {
    setMemberPage(1)
  }, [memberSearch, memberStatusFilter, subscriptionFilter, joinDateFrom, joinDateTo])

  useEffect(() => {
    setMemberPage((page) => Math.min(page, memberPageCount))
  }, [memberPageCount])

  const committeeMembers = useMemo(
    () => affiliateMembers.filter((member) => executiveCommitteeMemberIds.includes(member.id)),
    [affiliateMembers, executiveCommitteeMemberIds],
  )
  const filteredCommitteeCandidates = useMemo(() => {
    const query = committeeSearch.trim().toLowerCase()
    if (!query) return affiliateMembers
    return affiliateMembers.filter((member) => [member.member_id, member.name, member.email, member.phone]
      .some((value) => String(value ?? '').toLowerCase().includes(query)))
  }, [affiliateMembers, committeeSearch])

  useEffect(() => {
    if (!canManage || !currentAffiliate || !affiliate || affiliateMembers.length === 0) return
    if (activeSubscribed / affiliateMembers.length <= 0.5 || affiliate.standing === 'Good standing') return

    const supabase = getSupabaseBrowserClient()
    if (!supabase) return
    void supabase.from('affiliates')
      .update({ financial_standing: 'Good standing', updated_at: new Date().toISOString() })
      .eq('id', currentAffiliate.id)
      .then(({ error }) => {
        if (error) {
          toast.error(`Unable to update financial standing: ${error.message}`)
          return
        }
        setAffiliate((previous) => previous ? { ...previous, standing: 'Good standing' } : previous)
        setSavingBanner('Financial standing updated to Good standing: more than half of members have active subscriptions.')
        window.setTimeout(() => setSavingBanner(null), 4000)
      })
  }, [activeSubscribed, affiliate, affiliateMembers.length, canManage, currentAffiliate])

  const saveAffiliateMembers = async (incoming: Partial<Member>[]) => {
    if (!currentAffiliate) throw new Error('Affiliate is not loaded.')
    setMemberBusy(true)
    try {
      const supabase = getSupabaseBrowserClient()
      if (!supabase) throw new Error('Supabase is not configured.')
      const rows = incoming.map((member) => ({
        // PostgreSQL date columns accept NULL for an omitted date, not an empty string.
        date_of_birth: ((member as any).dob ?? (member as any).date_of_birth)?.trim() || null,
        member_id: member.member_id || `ZATUC-M-${crypto.randomUUID().slice(0, 8)}`,
        name: member.name?.trim() ?? '', email: member.email?.trim() ?? '', phone: member.phone?.trim() ?? '',
        gender: member.gender || 'Other',
        workplace: member.workplace ?? '', address: member.address ?? '', next_of_kin: member.next_of_kin ?? '',
        next_of_kin_phone: member.next_of_kin_phone ?? '', branch_id: member.branch_id || null,
        affiliate_id: currentAffiliate.id, tucoswa_status: 'Active', subscription_status: 'Pending',
        join_date: new Date().toISOString().slice(0, 10),
      }))
      const { data, error } = await supabase.from('members').insert(rows).select('*');
      if (error) throw error
      setAffiliateMembers((previous) => [...(data ?? []).map((member: any) => ({ ...member, dob: member.date_of_birth ?? '' })), ...previous])
      toast.success(`${data?.length ?? 0} member${data?.length === 1 ? '' : 's'} added to ${currentAffiliate.name}.`)
    } catch (error) {
      console.error('Unable to save affiliate members:', error)
      toast.error(error instanceof Error ? error.message : 'Unable to save members.')
      throw error
    } finally {
      setMemberBusy(false)
    }
  }

  const toggleMemberStatus = async (member: Member) => {
    if (!canManage) return
    const isActive = (member.tucoswa_status ?? 'Active') === 'Active'
    const nextStatus: Member['tucoswa_status'] = isActive ? 'Resigned' : 'Active'
    if (isActive && !window.confirm(`Deactivate ${member.name}? This will mark the record as Resigned.`)) return
    const supabase = getSupabaseBrowserClient()
    if (!supabase) { toast.error('Supabase is not configured.'); return }
    setMemberActionId(member.id)
    try {
      const saved = await updateMember(supabase, member.id, { tucoswa_status: nextStatus } as Partial<Member>)
      setAffiliateMembers((previous) => previous.map((item) => item.id === member.id ? { ...item, ...saved } : item))
      toast.success(`${member.name} ${nextStatus === 'Active' ? 'activated' : 'deactivated'}.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to update member status.')
    } finally {
      setMemberActionId(null)
    }
  }

  const removeAffiliateMember = async (member: Member) => {
    if (!canManage || !window.confirm(`Permanently remove ${member.name} (${member.member_id})? This cannot be undone.`)) return
    const supabase = getSupabaseBrowserClient()
    if (!supabase) { toast.error('Supabase is not configured.'); return }
    setMemberActionId(member.id)
    try {
      setIsLoading(true)
      const { error } = await supabase.from('members').delete().eq('id', member.id).select('id').single()
      if (error) throw error
      setAffiliateMembers((previous) => previous.filter((item) => item.id !== member.id))
      toast.success(`${member.name} was removed from the affiliate register.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to remove member.')
    } finally {
      setMemberActionId(null)
      setIsLoading(false)
    }
  }

  const messageMember = (member: Member, channel: 'email' | 'sms') => {
    const message = `Hello ${member.name}, this is ${affiliate?.acronym || 'your affiliate'} regarding your membership.`
    if (channel === 'email') {
      if (!member.email) { toast.error('This member does not have an email address.'); return }
      const subject = `Membership update from ${affiliate?.acronym || 'your affiliate'}`
      window.location.assign(`mailto:${encodeURIComponent(member.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`)
      return
    }
    if (!member.phone) { toast.error('This member does not have a phone number.'); return }
    window.location.assign(`sms:${encodeURIComponent(member.phone)}?body=${encodeURIComponent(message)}`)
  }

  const getMemberExportRows = () => filteredAffiliateMembers.map((member) => ({
    'Member ID': member.member_id || '',
    'Full Name': member.name || '',
    Status: member.tucoswa_status || 'Active',
    'Subscription Status': member.subscription_status || 'Pending',
    'Join Date': member.join_date ? new Date(member.join_date).toLocaleDateString() : '',
    Email: member.email || '',
    Phone: member.phone || '',
  }))

  const memberReportFileStem = () => `${(affiliate?.acronym || 'affiliate').toLowerCase().replace(/[^a-z0-9-]+/g, '-')}-members`

  const exportMemberList = async (format: 'excel' | 'csv' | 'word') => {
    const rows = getMemberExportRows()
    if (format === 'csv') {
      const columns = Object.keys(rows[0] ?? { 'Member ID': '', 'Full Name': '', Status: '', 'Subscription Status': '', 'Join Date': '', Email: '', Phone: '' })
      const csv = [columns, ...rows.map((row) => columns.map((column) => String(row[column as keyof typeof row] ?? '')))]
        .map((line) => line.map((value) => `"${value.replace(/"/g, '""')}"`).join(','))
        .join('\r\n')
      downloadBlob(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }), `${memberReportFileStem()}.csv`)
      return
    }

    if (format === 'excel') {
      try {
        const XLSX = await import('xlsx')
        const worksheet = XLSX.utils.json_to_sheet(rows)
        worksheet['!cols'] = [{ wch: 20 }, { wch: 28 }, { wch: 16 }, { wch: 22 }, { wch: 16 }, { wch: 30 }, { wch: 20 }]
        const workbook = XLSX.utils.book_new()
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Members')
        XLSX.writeFile(workbook, `${memberReportFileStem()}.xlsx`)
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Unable to create the Excel file.')
      }
      return
    }

    try {
      const { Document, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow } = await import('docx')
      const columns = Object.keys(rows[0] ?? { 'Member ID': '', 'Full Name': '', Status: '', 'Subscription Status': '', 'Join Date': '', Email: '', Phone: '' })
      const tableRows = [columns, ...rows.map((row) => columns.map((column) => String(row[column as keyof typeof row] ?? '')))]
      const table = new Table({ rows: tableRows.map((values) => new TableRow({ children: values.map((value) => new TableCell({ children: [new Paragraph(value)] })) })) })
      const report = new Document({
        sections: [{
          children: [
            new Paragraph({ text: `${affiliate?.name || 'Affiliate'} member register`, heading: HeadingLevel.TITLE }),
            new Paragraph(`Members shown: ${rows.length} · Active subscriptions: ${activeSubscribed} of ${affiliateMembers.length} (${activeSubscriptionPct}%)`),
            new Paragraph(`Generated ${new Date().toLocaleString()}`),
            table,
          ]
        }]
      })
      downloadBlob(await Packer.toBlob(report), `${memberReportFileStem()}.docx`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to create the Word document.')
    }
  }

  const exportMemberListPdf = () => {
    const reportWindow = window.open('', '_blank', 'width=1100,height=800')
    if (!reportWindow) { toast.error('Allow pop-ups to generate the PDF report.'); return }
    const rows = getMemberExportRows()
    const headings = Object.keys(rows[0] ?? { 'Member ID': '', 'Full Name': '', Status: '', 'Subscription Status': '', 'Join Date': '', Email: '', Phone: '' })
    const tableRows = rows.map((row) => `<tr>${headings.map((heading) => `<td>${escapeHtml(String(row[heading as keyof typeof row] ?? ''))}</td>`).join('')}</tr>`).join('')
    reportWindow.document.open()
    reportWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(memberReportFileStem())}</title><style>body{font-family:Arial,sans-serif;color:#14231e;padding:28px}h1{font-size:22px;margin:0 0 6px}.meta{color:#52635c;font-size:12px;margin:0 0 18px}.summary{display:flex;gap:20px;margin:16px 0;padding:12px;background:#f1f5f3;border-radius:8px;font-size:13px}table{width:100%;border-collapse:collapse;font-size:10px}th,td{border:1px solid #d6dfda;padding:7px;text-align:left;overflow-wrap:anywhere}th{background:#eaf1ed;text-transform:uppercase;font-size:9px;letter-spacing:.04em}.print{position:fixed;right:24px;top:20px;padding:10px 14px;background:#0f766e;color:white;border:0;border-radius:6px;cursor:pointer}@media print{body{padding:0}.print{display:none}thead{display:table-header-group}tr{break-inside:avoid}}</style></head><body><button class="print" onclick="window.print()">Print / Save as PDF</button><h1>${escapeHtml(affiliate?.name || 'Affiliate')} member register</h1><p class="meta">Generated ${escapeHtml(new Date().toLocaleString())} · ${rows.length} filtered records</p><div class="summary"><strong>Total members: ${affiliateMembers.length}</strong><strong>Active subscriptions: ${activeSubscribed} (${activeSubscriptionPct}%)</strong><strong>Financial standing: ${escapeHtml(affiliate?.standing || 'Not recorded')}</strong></div><table><thead><tr>${headings.map((heading) => `<th>${escapeHtml(heading)}</th>`).join('')}</tr></thead><tbody>${tableRows || `<tr><td colspan="${headings.length}">No members match these filters.</td></tr>`}</tbody></table></body></html>`)
    reportWindow.document.close()
    reportWindow.focus()
    reportWindow.setTimeout(() => reportWindow.print(), 300)
  }

  const touchUpdated = useCallback(() => {
    const stamp = new Date().toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
    setAffiliate((prev) => ({ ...prev!, updated: stamp }))
    setSavingBanner('Changes saved to your affiliate workspace')
    window.setTimeout(() => setSavingBanner(null), 2500)
  }, [])

  const updateAffiliate = useCallback(
    async <K extends keyof AffiliateProfile,>(key: K, value: AffiliateProfile[K]) => {
      if (!canManage || !currentAffiliate) return
      const supabase = getSupabaseBrowserClient()
      if (!supabase) throw new Error('Supabase is not configured.')
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
      if (key === 'name') patch.official_name = value
      if (key === 'acronym') patch.acronym = value
      if (key === 'status') patch.status = value
      if (key === 'standing') patch.financial_standing = value
      if (key === 'email') patch.email = value || null
      if (key === 'phone') patch.phone_numbers = String(value).split(',').map(item => item.trim()).filter(Boolean)
      if (key === 'address') patch.physical_address = value
      if (key === 'contact') {
        const { data } = await supabase.from('affiliates').select('correspondence_contact').eq('id', currentAffiliate.id).single()
        patch.correspondence_contact = { ...(data?.correspondence_contact ?? {}), name: value }
      }
      const { error } = await supabase.from('affiliates').update(patch).eq('id', currentAffiliate.id)
      if (error) throw error
      if (key === 'status') {
        const { error: historyError } = await supabase.from('affiliate_status_history').insert({ affiliate_id: currentAffiliate.id, status: value, reason: 'Updated by affiliate secretary', changed_by: user?.name })
        if (historyError) throw historyError
        const { data: history } = await supabase.from('affiliate_status_history').select('*').eq('affiliate_id', currentAffiliate.id).order('changed_at', { ascending: false })
        setStatusHistory(history ?? [])
      }
      setAffiliate((prev) => ({ ...prev!, [key]: value }))
      touchUpdated()
    },
    [canManage, currentAffiliate, touchUpdated],
  )

  const updateMembership = useCallback(
    async <K extends keyof MembershipData,>(key: K, value: MembershipData[K]) => {
      if (!canManage || !currentAffiliate) return
      const supabase = getSupabaseBrowserClient()
      if (!supabase) throw new Error('Supabase is not configured.')
      const fields: Partial<Record<keyof MembershipData, string>> = {
        declared: 'declared_membership', paid: 'paid_up_membership', stewards: 'shop_stewards',
        executiveCommittee: 'executive_committee_size', lastCongress: 'last_congress_date',
        constitutionVersion: 'constitution_version',
      }
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
      if (fields[key]) patch[fields[key]!] = value
      if (key === 'women' || key === 'men' || key === 'other') {
        const { data, error } = await supabase.from('affiliates').select('gender_breakdown').eq('id', currentAffiliate.id).single()
        if (error) throw error
        const genderKey = key === 'women' ? 'female' : key === 'men' ? 'male' : 'other'
        patch.gender_breakdown = { ...(data.gender_breakdown ?? {}), [genderKey]: value }
      }
      if (key === 'regions' || key === 'sectors') patch[key] = String(value).split(',').map(item => item.trim()).filter(Boolean)
      const { error } = await supabase.from('affiliates').update(patch).eq('id', currentAffiliate.id)
      if (error) throw error
      setMembership((prev) => ({ ...prev!, [key]: value }))
      touchUpdated()
    },
    [canManage, currentAffiliate, touchUpdated],
  )

  const saveExecutiveCommittee = async () => {
    if (!canManage || !currentAffiliate) return
    const supabase = getSupabaseBrowserClient()
    if (!supabase) { toast.error('Supabase is not configured.'); return }
    setIsSavingCommittee(true)
    try {
      const selectedIds = [...new Set(committeeDraftIds)]
      const { error } = await supabase.from('affiliates').update({
        executive_committee_member_ids: selectedIds,
        executive_committee_size: selectedIds.length,
        updated_at: new Date().toISOString(),
      }).eq('id', currentAffiliate.id)
      if (error) throw error
      setExecutiveCommitteeMemberIds(selectedIds)
      setMembership((previous) => previous ? { ...previous, executiveCommittee: selectedIds.length } : previous)
      setIsEditingCommittee(false)
      toast.success(`Executive committee saved with ${selectedIds.length} member${selectedIds.length === 1 ? '' : 's'}.`)
      touchUpdated()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to save the executive committee.')
    } finally {
      setIsSavingCommittee(false)
    }
  }

  const updateExtraDetail = async (key: keyof AffiliateExtraDetails, value: string) => {
    if (!canManage || !currentAffiliate) return
    const supabase = getSupabaseBrowserClient()
    if (!supabase) throw new Error('Supabase is not configured.')
    const columns: Partial<Record<keyof AffiliateExtraDetails, string>> = {
      registrationNumber: 'registration_number', affiliationDate: 'affiliation_date',
      foundingDate: 'founding_date', postalAddress: 'postal_address', website: 'website',
      socialMedia: 'social_media', bankDetails: 'bank_details', ageGroups: 'age_groups',
    }
    let patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if (columns[key]) patch[columns[key]!] = value || null
    if (key === 'correspondenceEmail' || key === 'correspondencePhone') {
      const { data, error } = await supabase.from('affiliates').select('correspondence_contact').eq('id', currentAffiliate.id).single()
      if (error) throw error
      patch.correspondence_contact = { ...(data.correspondence_contact ?? {}), [key === 'correspondenceEmail' ? 'email' : 'phone']: value }
    }
    const { error } = await supabase.from('affiliates').update(patch).eq('id', currentAffiliate.id)
    if (error) throw error
    setExtraDetails(previous => ({ ...previous, [key]: value }))
    touchUpdated()
  }

  useEffect(() => {
    if (!dueFile || !dueFile.type.startsWith('image/')) {
      setDuePreview(null)
      return
    }
    const url = URL.createObjectURL(dueFile)
    setDuePreview(url)
    return () => URL.revokeObjectURL(url)
  }, [dueFile])

  useEffect(() => {
    if (!docFile || !docFile.type.startsWith('image/')) {
      setDocPreview(null)
      return
    }
    const url = URL.createObjectURL(docFile)
    setDocPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [docFile])

  const updateProjectField = (index: number, key: keyof Project, value: string | number) => {
    if (!canManage) return
    const project = projects[index]
    const supabase = getSupabaseBrowserClient()
    if (!supabase || !project) return
    const column = key === 'title' ? 'title' : key === 'status' ? 'status' : key === 'lead' ? 'coordinator' : key
    const savedValue = key === 'status' ? String(value).toLowerCase().replaceAll(' ', '_') : value
    void supabase.from('projects').update({ [column]: savedValue, updated_at: new Date().toISOString() }).eq('id', project.id)
      .then(({ error }) => { if (error) toast.error(error.message); else { setProjects(prev => prev.map((item, i) => i === index ? { ...item, [key]: value } : item)); touchUpdated() } })
  }

  const updateEventField = (index: number, key: keyof EventItem, value: string) => {
    if (!canManage) return
    const event = events[index]
    const supabase = getSupabaseBrowserClient()
    if (!supabase || !event) return
    const column = key === 'date' ? 'event_date' : key === 'place' ? 'location' : key === 'kind' ? 'event_kind' : key
    void supabase.from('events').update({ [column]: value, updated_at: new Date().toISOString() }).eq('id', event.id)
      .then(({ error }) => { if (error) toast.error(error.message); else { setEvents(prev => prev.map((item, i) => i === index ? { ...item, [key]: value } : item)); touchUpdated() } })
  }

  const updateDocumentField = (index: number, key: keyof DocumentItem, value: string) => {
    setDocuments((prev) =>
      prev.map((item, i) => (i === index ? { ...item, [key]: value } : item)),
    )
    touchUpdated()
  }

  const activeProjects = projects.filter((p) => !p.archived)
  const archivedProjects = projects.filter((p) => p.archived)
  const activeEvents = events.filter((e) => !e.archived)
  const archivedEvents = events.filter((e) => e.archived)

  const activeDocuments = sortDocsByDateDesc(documents.filter((d) => !d.archived))
  const archivedDocuments = sortDocsByDateDesc(documents.filter((d) => d.archived))
  const visibleDocuments = documentsView === 'active' ? activeDocuments : archivedDocuments

  const addDue = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canManage || !currentAffiliate) return
    setModalBusy(true)
    let receiptPath: string | null = null
    try {
      const supabase = getSupabaseBrowserClient()
      if (!supabase) throw new Error('Supabase is not configured.')
      if (dueFile) receiptPath = await uploadAffiliatePaymentReceipt(supabase, currentAffiliate.id, dueFile)
      let payment
      try {
        payment = await createAffiliatePayment(supabase, {
          affiliate_id: currentAffiliate.id, amount: Number(dueForm.amount) || 0,
          payment_date: dueForm.date || null, status: dueForm.status, reference: dueForm.reference || null,
          receipt_path: receiptPath, notes: dueFile ? `Receipt: ${dueFile.name}` : null, recorded_by: user?.name,
        } as any)
      } catch (error) {
        if (receiptPath) await supabase.storage.from('affiliate-payment-receipts').remove([receiptPath])
        throw error
      }
      let fileDataUrl: string | undefined
      if (receiptPath) {
        try {
          fileDataUrl = await getAffiliatePaymentReceiptUrl(supabase, receiptPath)
        } catch (error) {
          console.error('Payment was saved, but its receipt URL could not be retrieved:', error)
        }
      }
      setDueRows((prev) => [{
        id: payment.id, date: payment.payment_date ?? dueForm.date, reference: payment.reference ?? '',
        amount: Number(payment.amount), status: payment.status ?? dueForm.status,
        fileName: dueFile?.name, fileDataUrl, receiptPath: receiptPath ?? undefined,
      }, ...prev])
      setDueForm({ date: '', reference: '', amount: '', status: 'Received' })
      setDueFile(null)
      setShowAddDue(false)
      touchUpdated()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to record payment.')
    } finally {
      setModalBusy(false)
    }
  }

  const openPaymentReceipt = async (row: DueRow) => {
    if (!row.receiptPath) {
      if (row.fileDataUrl) window.open(row.fileDataUrl, '_blank', 'noopener,noreferrer')
      return
    }
    const receiptWindow = window.open('about:blank', '_blank')
    if (receiptWindow) receiptWindow.opener = null
    try {
      const supabase = getSupabaseBrowserClient()
      if (!supabase) throw new Error('Supabase is not configured.')
      const url = await getAffiliatePaymentReceiptUrl(supabase, row.receiptPath)
      setDueRows((previous) => previous.map((item) => item.id === row.id ? { ...item, fileDataUrl: url } : item))
      if (receiptWindow) receiptWindow.location.href = url
      else toast.error('Allow pop-ups to open the payment receipt.')
    } catch (error) {
      receiptWindow?.close()
      toast.error(error instanceof Error ? error.message : 'Unable to retrieve receipt.')
    }
  }

  const addProgramme = (e: React.FormEvent) => {
    e.preventDefault()
    if (!canManage || !currentAffiliate) return
    const supabase = getSupabaseBrowserClient()
    if (!supabase) return
    void supabase.from('projects').insert({
      affiliate_id: currentAffiliate.id,
      title: programmeForm.title.trim(),
      status: programmeForm.status.toLowerCase().replaceAll(' ', '_'),
      progress: Math.min(100, Number(programmeForm.progress) || 0),
      coordinator: programmeForm.lead, archived: false
    }).select('*').single()
      .then(({ data, error }) => {
        if (error) { toast.error(error.message); return }
        setProjects(prev => [{ id: data.id, title: data.title, status: data.status.replaceAll('_', ' '), progress: data.progress, lead: data.coordinator, archived: data.archived }, ...prev])
        setProgrammeForm({ title: '', status: 'Planning', progress: '0', lead: '' }); setShowAddProgramme(false); touchUpdated()
      })
  }

  const addEvent = (e: React.FormEvent) => {
    e.preventDefault()
    if (!canManage || !currentAffiliate) return
    const supabase = getSupabaseBrowserClient()
    if (!supabase) return
    void supabase.from('events').insert({ affiliate_id: currentAffiliate.id, title: eventForm.title.trim(), event_date: eventForm.date, location: eventForm.place, event_kind: eventForm.kind, archived: false }).select('*').single()
      .then(({ data, error }) => {
        if (error) { toast.error(error.message); return }
        setEvents(prev => [{ id: data.id, title: data.title, date: String(data.event_date).slice(0, 10), place: data.location, kind: data.event_kind, archived: data.archived }, ...prev])
        setEventForm({ title: '', date: '', place: '', kind: 'Meeting' }); setShowAddEvent(false); touchUpdated()
      })
  }

  const archiveProject = (id: string) => {
    if (!canManage) return
    const supabase = getSupabaseBrowserClient(); if (!supabase) return
    void supabase.from('projects').update({ archived: true }).eq('id', id).then(({ error }) => { if (error) toast.error(error.message); else { setProjects(prev => prev.map(p => p.id === id ? { ...p, archived: true } : p)); touchUpdated() } })
  }
  const restoreProject = (id: string) => {
    if (!canManage) return
    const supabase = getSupabaseBrowserClient(); if (!supabase) return
    void supabase.from('projects').update({ archived: false }).eq('id', id).then(({ error }) => { if (error) toast.error(error.message); else { setProjects(prev => prev.map(p => p.id === id ? { ...p, archived: false } : p)); touchUpdated() } })
  }
  const deleteProject = (id: string) => {
    if (!window.confirm('Permanently delete this programme?')) return
    if (!canManage) return
    const supabase = getSupabaseBrowserClient(); if (!supabase) return
    void supabase.from('projects').delete().eq('id', id).then(({ error }) => { if (error) toast.error(error.message); else { setProjects(prev => prev.filter(p => p.id !== id)); touchUpdated() } })
  }

  const archiveEvent = (id: string) => {
    if (!canManage) return
    const supabase = getSupabaseBrowserClient(); if (!supabase) return
    void supabase.from('events').update({ archived: true }).eq('id', id).then(({ error }) => { if (error) toast.error(error.message); else { setEvents(prev => prev.map(ev => ev.id === id ? { ...ev, archived: true } : ev)); touchUpdated() } })
  }
  const restoreEvent = (id: string) => {
    if (!canManage) return
    const supabase = getSupabaseBrowserClient(); if (!supabase) return
    void supabase.from('events').update({ archived: false }).eq('id', id).then(({ error }) => { if (error) toast.error(error.message); else { setEvents(prev => prev.map(ev => ev.id === id ? { ...ev, archived: false } : ev)); touchUpdated() } })
  }
  const deleteEvent = (id: string) => {
    if (!window.confirm('Permanently delete this event?')) return
    if (!canManage) return
    const supabase = getSupabaseBrowserClient(); if (!supabase) return
    void supabase.from('events').delete().eq('id', id).then(({ error }) => { if (error) toast.error(error.message); else { setEvents(prev => prev.filter(ev => ev.id !== id)); touchUpdated() } })
  }

  const uploadDocument = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!docFile) {
      alert('Please select a file to upload.')
      return
    }
    setModalBusy(true)
    try {
      if (!canManage || !currentAffiliate) return
      const supabase = getSupabaseBrowserClient()
      if (!supabase) throw new Error('Supabase is not configured.')
      const document = await uploadAffiliateDocument(supabase, currentAffiliate.id, docFile)
      const { error: documentUpdateError } = await supabase.from('affiliate_documents').update({ name: docForm.name || docFile.name, category: docForm.type, version: docForm.caption || null }).eq('id', document.id)
      if (documentUpdateError) throw documentUpdateError
      setDocuments((prev) => [{ id: document.id, name: docForm.name || docFile.name, type: docForm.type, caption: docForm.caption, date: document.uploaded_at?.toString() ?? new Date().toISOString(), fileName: docFile.name, fileType: docFile.type, fileDataUrl: document.url, archived: false }, ...prev])
      setDocForm({ name: '', type: 'Other', caption: '' })
      setDocFile(null)
      setShowUploadDoc(false)
      touchUpdated()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to upload document.')
    } finally {
      setModalBusy(false)
    }
  }

  const uploadGovernanceDocument = async (
    category: 'Minutes' | 'Constitution',
    file: File,
    associatedValue: string,
  ) => {
    if (!canManage || !currentAffiliate) return
    const supabase = getSupabaseBrowserClient()
    if (!supabase) throw new Error('Supabase is not configured.')

    const uploaded = await uploadAffiliateDocument(supabase, currentAffiliate.id, file)
    const displayName = category === 'Minutes'
      ? `Last Congress Minutes${associatedValue ? ` · ${associatedValue}` : ''}`
      : `Affiliate Constitution${associatedValue ? ` · ${associatedValue}` : ''}`

    const { error } = await supabase
      .from('affiliate_documents')
      .update({ name: displayName, category, version: associatedValue || null })
      .eq('id', uploaded.id)

    if (error) throw error

    setDocuments((previous) => [{
      id: uploaded.id,
      name: displayName,
      type: category,
      caption: associatedValue,
      date: uploaded.uploaded_at?.toString() ?? new Date().toISOString(),
      fileName: file.name,
      fileType: file.type,
      fileDataUrl: uploaded.url,
      archived: false,
    }, ...previous])
    toast.success(`${category === 'Minutes' ? 'Congress minutes' : 'Constitution'} uploaded successfully.`)
  }

  const handleMakeQuery = async (caseData: Partial<HelpDeskCase>) => {
    if (!user || !currentAffiliate) {
      toast.error('Your account is not linked to an affiliate.')
      return
    }

    setIsFilingCase(true)
    try {
      const supabase = getSupabaseBrowserClient()
      if (!supabase) throw new Error('Supabase is not configured.')

      const created = await createHelpdeskCase(supabase, {
        branch_id: null,
        affiliate_id: currentAffiliate.id,
        title: caseData.title?.trim() ?? '',
        member_name: currentAffiliate.name,
        member_phone: caseData.member_phone ?? '',
        member_email: caseData.member_email ?? '',
        description: caseData.description?.trim() ?? '',
      })

      setCases((previous) => [{
        id: created.id,
        title: created.title,
        status: created.status.replace(/_/g, ' '),
        updated: new Date(created.updated_at).toLocaleDateString(),
      }, ...previous])
      setShowFileCase(false)
      toast.success('Query submitted to the ZATUC helpdesk.')
    } catch (error) {
      console.error('Unable to submit affiliate query:', error)
      toast.error(error instanceof Error ? error.message : 'Unable to submit query.')
    } finally {
      setIsFilingCase(false)
    }
  }

  const archiveDocument = (id: string) => {
    if (!canManage) return
    const supabase = getSupabaseBrowserClient(); if (!supabase) return
    void updateAffiliateDocument(supabase, id, { archived_at: new Date().toISOString(), archived_by: user?.name } as any)
      .then(() => { setDocuments(prev => prev.map(d => d.id === id ? { ...d, archived: true } : d)); touchUpdated() })
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : 'Unable to archive document.'))
  }
  const restoreDocument = (id: string) => {
    if (!canManage) return
    const supabase = getSupabaseBrowserClient(); if (!supabase) return
    void updateAffiliateDocument(supabase, id, { archived_at: null, archived_by: null } as any)
      .then(() => { setDocuments(prev => prev.map(d => d.id === id ? { ...d, archived: false } : d)); touchUpdated() })
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : 'Unable to restore document.'))
  }
  const removeDocument = (id: string) => {
    if (!window.confirm('Remove this document from your workspace?')) return
    if (!canManage) return
    setIsLoading(true)
    void deleteAffiliateDocument(getSupabaseBrowserClient()!, id)
      .then(() => {
        setDocuments(prev => prev.filter(d => d.id !== id));
        setPreviewDoc(cur => cur?.id === id ? null : cur);
        touchUpdated()
        setIsLoading(false)
      })
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : 'Unable to remove document.'))
  }
  const downloadDocument = async (doc: DocumentItem) => {
    try {
      const publicMarker = '/storage/v1/object/public/affiliate-documents/'
      const markerIndex = doc.fileDataUrl?.indexOf(publicMarker) ?? -1
      if (markerIndex >= 0) {
        const path = decodeURIComponent(doc.fileDataUrl!.slice(markerIndex + publicMarker.length).split('?')[0])
        const supabase = getSupabaseBrowserClient()
        if (!supabase) throw new Error('Supabase is not configured.')
        const { data, error } = await supabase.storage.from('affiliate-documents').download(path)
        if (error) throw error
        const url = URL.createObjectURL(data)
        const anchor = document.createElement('a')
        anchor.href = url; anchor.download = doc.fileName || doc.name; anchor.click()
        URL.revokeObjectURL(url)
      } else if (doc.fileDataUrl) {
        const anchor = document.createElement('a')
        anchor.href = doc.fileDataUrl; anchor.download = doc.fileName || doc.name; anchor.click()
      }
    } catch (error) {
      if (doc.fileDataUrl) window.open(doc.fileDataUrl, '_blank', 'noopener,noreferrer')
      else toast.error(error instanceof Error ? error.message : 'Unable to download document.')
    }
  }

  const exportAffiliateReport = async () => {
    if (!affiliate) return

    try {
      const { jsPDF } = await import('jspdf')
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
      const pageWidth = pdf.internal.pageSize.getWidth()
      const pageHeight = pdf.internal.pageSize.getHeight()
      const margin = 15
      const contentWidth = pageWidth - margin * 2
      const primary = '#123d32'
      const secondary = '#16745a'
      const muted = '#64748b'
      const generatedAt = new Date()
      const generatedLabel = generatedAt.toLocaleString('en-GB')
      const safeFilePart = (affiliate.acronym || 'affiliate').toLowerCase().replace(/[^a-z0-9-]+/g, '-')
      let y = 52

      const logoDataUrl = await fetch('/zatuc-logo.png')
        .then(response => {
          if (!response.ok) throw new Error('Logo could not be loaded')
          return response.blob()
        })
        .then(blob => new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result))
          reader.onerror = () => reject(reader.error)
          reader.readAsDataURL(blob)
        }))
        .catch(() => null)

      const drawHeader = () => {
        pdf.setFillColor(primary)
        pdf.rect(0, 0, pageWidth, 39, 'F')
        if (logoDataUrl) {
          try { pdf.addImage(logoDataUrl, 'PNG', margin, 6, 26, 26) } catch { /* Continue without unsupported image data. */ }
        }
        pdf.setTextColor('#ffffff')
        pdf.setFont('helvetica', 'bold')
        pdf.setFontSize(15)
        pdf.text('AFFILIATE PROFILE REPORT', margin + 32, 15)
        pdf.setFont('helvetica', 'normal')
        pdf.setFontSize(10)
        pdf.text(`${affiliate.name} (${affiliate.acronym})`, margin + 32, 22)
        pdf.setTextColor('#d6e8df')
        pdf.setFontSize(8)
        pdf.text(`Affiliate ID ${affiliate.affiliateCode}  ·  Generated ${generatedLabel}`, margin + 32, 29)
        pdf.setTextColor('#111827')
      }

      const addPage = () => {
        pdf.addPage()
        drawHeader()
        y = 48
      }

      const ensureSpace = (height: number) => {
        if (y + height > pageHeight - 18) addPage()
      }

      const section = (title: string, subtitle?: string) => {
        ensureSpace(subtitle ? 17 : 12)
        pdf.setFont('helvetica', 'bold')
        pdf.setFontSize(11)
        pdf.setTextColor(primary)
        pdf.text(title.toUpperCase(), margin, y)
        pdf.setDrawColor('#cbded4')
        pdf.setLineWidth(0.35)
        pdf.line(margin, y + 2, pageWidth - margin, y + 2)
        y += 7
        if (subtitle) {
          pdf.setFont('helvetica', 'normal')
          pdf.setFontSize(8)
          pdf.setTextColor(muted)
          pdf.text(subtitle, margin, y)
          y += 5
        }
        pdf.setTextColor('#111827')
      }

      const cardRow = (items: { label: string; value: string; hint?: string }[]) => {
        const gap = 3
        const cardWidth = (contentWidth - gap * (items.length - 1)) / items.length
        items.forEach((item, index) => {
          const x = margin + index * (cardWidth + gap)
          pdf.setFillColor('#edf5f1')
          pdf.roundedRect(x, y, cardWidth, 24, 2, 2, 'F')
          pdf.setFont('helvetica', 'normal')
          pdf.setFontSize(7)
          pdf.setTextColor(muted)
          pdf.text(item.label, x + 3, y + 6)
          pdf.setFont('helvetica', 'bold')
          pdf.setFontSize(13)
          pdf.setTextColor(primary)
          pdf.text(item.value, x + 3, y + 13)
          if (item.hint) {
            pdf.setFont('helvetica', 'normal')
            pdf.setFontSize(6.5)
            pdf.setTextColor(muted)
            pdf.text(item.hint, x + 3, y + 19)
          }
        })
        y += 29
        pdf.setTextColor('#111827')
      }

      const display = (value: unknown) => value === undefined || value === null || value === '' ? 'Not recorded' : String(value)
      const displayDate = (value: string) => value ? new Date(value).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Not recorded'
      const fmtMoney = (value: number) => `E${value.toLocaleString('en-SZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      const fmtPercent = (value: number) => `${Math.round(value)}%`

      const keyValueTable = (rows: [string, string][]) => {
        const labelWidth = 56
        rows.forEach(([label, value], index) => {
          const valueLines = pdf.splitTextToSize(value || 'Not recorded', contentWidth - labelWidth - 8) as string[]
          const rowHeight = Math.max(8, valueLines.length * 4 + 3)
          ensureSpace(rowHeight)
          if (index % 2 === 0) {
            pdf.setFillColor('#f6f9f7')
            pdf.rect(margin, y, contentWidth, rowHeight, 'F')
          }
          pdf.setFont('helvetica', 'bold')
          pdf.setFontSize(8)
          pdf.setTextColor('#334155')
          pdf.text(label, margin + 2, y + 5)
          pdf.setFont('helvetica', 'normal')
          pdf.setTextColor('#111827')
          pdf.text(valueLines, margin + labelWidth, y + 5)
          y += rowHeight
        })
        y += 4
      }

      const table = (headers: string[], rows: string[][], weights?: number[]) => {
        const widths = weights
          ? weights.map(weight => contentWidth * weight / weights.reduce((sum, item) => sum + item, 0))
          : headers.map(() => contentWidth / headers.length)
        const drawTableHeader = () => {
          pdf.setFillColor(primary)
          pdf.rect(margin, y, contentWidth, 8, 'F')
          pdf.setFont('helvetica', 'bold')
          pdf.setFontSize(7)
          pdf.setTextColor('#ffffff')
          let x = margin
          headers.forEach((header, index) => {
            pdf.text(header, x + 2, y + 5.4)
            x += widths[index]
          })
          y += 8
          pdf.setTextColor('#111827')
        }
        drawTableHeader()
        rows.forEach((row, rowIndex) => {
          const wrapped = row.map((value, index) => pdf.splitTextToSize(value || '—', widths[index] - 4) as string[])
          const rowHeight = Math.max(8, ...wrapped.map(lines => lines.length * 3.8)) + 3
          if (y + rowHeight > pageHeight - 18) {
            addPage()
            drawTableHeader()
          }
          if (rowIndex % 2 === 1) {
            pdf.setFillColor('#f6f9f7')
            pdf.rect(margin, y, contentWidth, rowHeight, 'F')
          }
          let x = margin
          wrapped.forEach((lines, index) => {
            pdf.setFont('helvetica', 'normal')
            pdf.setFontSize(7)
            pdf.text(lines, x + 2, y + 5)
            x += widths[index]
          })
          pdf.setDrawColor('#e2e8f0')
          pdf.line(margin, y + rowHeight, pageWidth - margin, y + rowHeight)
          y += rowHeight
        })
        y += 5
      }

      const activeDocs = documents.filter(document => !document.archived)
      const activeProgrammeCount = projects.filter(project => !project.archived).length
      const activeEventCount = events.filter(event => !event.archived).length
      const subscriptionsPaid = affiliateMembers.filter(member => member.subscription_status === 'Paid').length
      const subscriptionRate = affiliateMembers.length ? subscriptionsPaid / affiliateMembers.length * 100 : 0
      const activeRate = affiliateMembers.length ? activeMemberCount / affiliateMembers.length * 100 : 0
      const totalPayments = dueRows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0)
      const paidUpRate = affiliateMembers.length ? membership!.paid / affiliateMembers.length * 100 : 0
      const estimatedGap = Math.max(0, affiliateMembers.length - (membership?.paid ?? 0))

      drawHeader()
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(17)
      pdf.setTextColor('#111827')
      pdf.text('Executive summary', margin, y)
      y += 8
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(9)
      pdf.setTextColor(muted)
      const summary = `${affiliate.name} is recorded as ${affiliate.status.toLowerCase()} with ${affiliate.standing.toLowerCase()} financial standing. The register contains ${affiliateMembers.length.toLocaleString()} members, of whom ${activeMemberCount.toLocaleString()} are active and ${subscriptionsPaid.toLocaleString()} have a paid subscription on record.`
      const summaryLines = pdf.splitTextToSize(summary, contentWidth) as string[]
      pdf.text(summaryLines, margin, y)
      y += summaryLines.length * 4.5 + 6
      pdf.setTextColor('#111827')

      cardRow([
        { label: 'REGISTERED MEMBERS', value: affiliateMembers.length.toLocaleString(), hint: `${fmtPercent(activeRate)} active` },
        { label: 'PAID SUBSCRIPTIONS', value: subscriptionsPaid.toLocaleString(), hint: `${fmtPercent(subscriptionRate)} of register` },
        { label: 'PAYMENTS RECORDED', value: String(dueRows.length), hint: fmtMoney(totalPayments) },
        { label: 'ACTIVE PROGRAMMES', value: String(activeProgrammeCount), hint: `${activeEventCount} active events` },
      ])

      section('Affiliate identity & contact', 'Core registration and correspondence information')
      keyValueTable([
        ['Official name', affiliate.name], ['Acronym', affiliate.acronym], ['Affiliate ID', affiliate.affiliateCode],
        ['Registration number', display(extraDetails.registrationNumber)], ['Affiliate status', affiliate.status],
        ['Financial standing', affiliate.standing], ['Affiliation date', displayDate(extraDetails.affiliationDate)],
        ['Founding date', displayDate(extraDetails.foundingDate)], ['Last updated', affiliate.updated],
        ['Primary contact', affiliate.contact], ['Email', affiliate.email], ['Phone', affiliate.phone],
        ['Physical address', affiliate.address], ['Postal address', extraDetails.postalAddress],
        ['Website', extraDetails.website], ['Social media', extraDetails.socialMedia],
        ['Correspondence email', extraDetails.correspondenceEmail], ['Correspondence phone', extraDetails.correspondencePhone],
      ])

      section('Membership profile', 'Counts are based on member records currently linked to this affiliate')
      keyValueTable([
        ['Registered member records', affiliateMembers.length.toLocaleString()],
        ['Active members', `${activeMemberCount.toLocaleString()} (${fmtPercent(activeRate)})`],
        ['Declared membership', display(membership?.declared)],
        ['Paid-up membership (record)', display(membership?.paid)],
        ['Paid subscription records', `${subscriptionsPaid.toLocaleString()} (${fmtPercent(subscriptionRate)})`],
        ['Members to follow-up subscription', unpaidSubscriptionCount.toLocaleString()],
        ['Paid-up return gap vs register', `${estimatedGap.toLocaleString()} members`],
        ['Gender breakdown', `Women ${memberGenderCounts.women} · Men ${memberGenderCounts.men} · Other ${memberGenderCounts.other} · Unspecified ${genderUnspecified}`],
        ['Affiliate gender return', `Women ${membership?.women ?? 0} · Men ${membership?.men ?? 0} · Other ${membership?.other ?? 0}`],
        ['Shop stewards', display(membership?.stewards)],
        ['Executive committee size', display(membership?.executiveCommittee)],
        ['Regions represented', display(membership?.regions)], ['Sectors', display(membership?.sectors)],
      ])

      section('Dues & financial activity', 'Payment records and the affiliate’s current dues information')
      keyValueTable([
        ['Financial standing', affiliate.standing], ['Monthly dues rate', monthlyRate],
        ['Payments on record', String(dueRows.length)], ['Total payments recorded', fmtMoney(totalPayments)],
        ['Latest payment date', dueRows[0] ? displayDate(dueRows[0].date) : 'No payments recorded'],
        ['Latest payment amount', dueRows[0] ? fmtMoney(dueRows[0].amount) : '—'],
        ['Bank details', display(extraDetails.bankDetails)],
      ])
      table(['Payment date', 'Reference', 'Amount', 'Status', 'Receipt'], dueRows.map(row => [
        displayDate(row.date), display(row.reference), fmtMoney(Number(row.amount) || 0), display(row.status), display(row.fileName),
      ]), [1.1, 1.5, 1.1, 1, 1.8])

      section('Governance & official records', 'Leadership, constitutional information, and document register')
      keyValueTable([
        ['Last congress', displayDate(membership?.lastCongress ?? '')],
        ['Constitution version', display(membership?.constitutionVersion)],
        ['Leadership records', String(leadership.length)], ['Active documents', String(activeDocs.length)],
        ['Archived documents', String(documents.length - activeDocs.length)],
      ])
      if (leadership.length) {
        table(['Position', 'Name', 'Email', 'Phone'], leadership.map(person => [
          display(person.position), display(person.name), display(person.email), display(person.phone),
        ]), [1.3, 1.6, 2, 1.3])
      }
      if (documents.length) {
        table(['Document', 'Type', 'Caption / version', 'Date', 'Record status'], documents.map(document => [
          display(document.name), display(document.type), display(document.caption), displayDate(document.date), document.archived ? 'Archived' : 'Active',
        ]), [1.8, 1, 1.5, 1.1, 1.2])
      }

      section('Programmes, events & support', 'Current operational records in the affiliate workspace')
      keyValueTable([
        ['Active programmes', String(activeProgrammeCount)], ['Archived programmes', String(projects.length - activeProgrammeCount)],
        ['Active events', String(activeEventCount)], ['Archived events', String(events.length - activeEventCount)],
        ['Support cases', String(cases.length)],
        ['Open support cases', String(cases.filter(item => !['closed', 'resolved', 'cancelled'].includes(item.status.toLowerCase())).length)],
      ])
      if (projects.length) {
        table(['Programme', 'Status', 'Progress', 'Lead', 'Record'], projects.map(project => [
          display(project.title), display(project.status), `${Math.min(100, Math.max(0, Number(project.progress) || 0))}%`, display(project.lead), project.archived ? 'Archived' : 'Active',
        ]), [2.2, 1.2, 0.8, 1.3, 1])
      }
      if (events.length) {
        table(['Event', 'Date', 'Location', 'Type', 'Record'], events.map(event => [
          display(event.title), displayDate(event.date), display(event.place), display(event.kind), event.archived ? 'Archived' : 'Active',
        ]), [1.8, 1, 1.5, 1, 1])
      }
      if (cases.length) {
        table(['Case', 'Status', 'Last updated'], cases.map(item => [display(item.title), display(item.status), display(item.updated)]), [2.4, 1.4, 1.5])
      }

      section('Key observations', 'Calculated indicators to support follow-up; these are not compliance determinations')
      const observations = [
        `${activeMemberCount} of ${affiliateMembers.length} member records are active (${fmtPercent(activeRate)}).`,
        `${subscriptionsPaid} of ${affiliateMembers.length} members have a Paid subscription status (${fmtPercent(subscriptionRate)}).`,
        `${unpaidSubscriptionCount} members are not marked Paid and may need subscription follow-up.`,
        `${activeDocs.length} active official document${activeDocs.length === 1 ? '' : 's'} are listed; constitution version: ${display(membership?.constitutionVersion)}.`,
      ]
      observations.forEach((item, index) => {
        const lines = pdf.splitTextToSize(`${index + 1}. ${item}`, contentWidth - 8) as string[]
        const height = lines.length * 4 + 4
        ensureSpace(height)
        pdf.setFillColor(index % 2 === 0 ? '#f1f7f4' : '#ffffff')
        pdf.roundedRect(margin, y, contentWidth, height, 1, 1, 'F')
        pdf.setFont('helvetica', 'normal')
        pdf.setFontSize(8)
        pdf.setTextColor('#334155')
        pdf.text(lines, margin + 3, y + 5)
        y += height + 1
      })

      if (statusHistory.length) {
        section('Recent status history')
        table(['Date', 'Status', 'Reason', 'Changed by'], statusHistory.slice(0, 10).map(item => [
          displayDate(item.changed_at), display(item.status), display(item.reason), display(item.changed_by),
        ]), [1, 1, 2.5, 1.5])
      }

      const pageCount = pdf.getNumberOfPages()
      for (let page = 1; page <= pageCount; page += 1) {
        pdf.setPage(page)
        pdf.setDrawColor('#dbe4df')
        pdf.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12)
        pdf.setFont('helvetica', 'normal')
        pdf.setFontSize(7)
        pdf.setTextColor(muted)
        pdf.text(`ZATUC · ${affiliate.acronym} · Confidential affiliate profile`, margin, pageHeight - 7)
        pdf.text(`Page ${page} of ${pageCount}`, pageWidth - margin, pageHeight - 7, { align: 'right' })
      }

      pdf.save(`${safeFilePart}-affiliate-report.pdf`)
      toast.success('Affiliate profile PDF generated.')
    } catch (error) {
      console.error('Unable to generate affiliate PDF:', error)
      toast.error(error instanceof Error ? error.message : 'Unable to generate affiliate PDF.')
    }
  }

  if (!user || (!isAffiliateSecretary && !isSecretaryGeneral)) {
    return <div className="p-8"><Card><CardContent className="pt-6">You do not have access to affiliate records.</CardContent></Card></div>
  }

  if (isAffiliateSecretary && !user.affiliateId) {
    return (
      <div className="min-h-screen bg-muted/20 p-6">
        <div className="mx-auto max-w-xl">
          <div className="flex justify-end">
            <Button variant="outline" onClick={async () => { await logout(); router.replace('/login') }}>Log out</Button>
          </div>
          <Card className="mt-6">
            <CardContent className="pt-6">Your account is not linked to an affiliate. Contact ZATUC Administration to finish account setup.</CardContent>
          </Card>
        </div>
      </div>
    )
  }

  if (!targetAffiliateId) return <div className="p-8"><Card><CardContent className="pt-6">Select an affiliate from the affiliate register to view its profile.</CardContent></Card></div>
  if (isLoadingAffiliate) return <div className="min-h-screen p-8 text-sm text-muted-foreground">Loading affiliate record…</div>
  if (loadError || !currentAffiliate) return (<div className="p-8"><Card><CardContent className="pt-6 text-destructive">{loadError ?? 'Affiliate record not found.'}</CardContent></Card></div>)

  return (
    <AffiliateCanManageContext.Provider value={canManage}>
      <div>
        {isAffiliateSecretary &&
          <div className="flex items-center justify-between border-b bg-background px-5 py-3">
            <div>
              <p className="font-semibold">ZATUC Affiliate Workspace</p>
              <p className="text-xs text-muted-foreground">Signed in as {user.name}</p>
            </div>
            <Button variant="outline" onClick={async () => { await logout(); router.replace('/login') }}>Log out</Button>
          </div>
        }
        {loadError && <div className="mx-auto max-w-7xl px-6 pt-5"><p role="alert" className="text-sm text-destructive">{loadError}</p></div>}

        <div className="mx-auto flex max-w-7xl justify-between gap-2 px-4 pt-4 md:px-7">
          {isSecretaryGeneral && <Button variant="ghost" size="icon" onClick={() => router.back()} className="mt-4"><ArrowLeft className='w-5 h-5' />Back</Button>}
          <Button type="button" variant="outline" onClick={() => void exportAffiliateReport()}><Download className="mr-2 h-4 w-4" />Download PDF report</Button>
        </div>

        <div className="min-h-full bg-muted/20 p-4 md:p-7">
          <div className="mx-auto max-w-7xl space-y-6">
            {savingBanner && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {savingBanner}
              </div>
            )}

            {/* Hero — profile fields editable */}
            <section className="overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 text-white shadow-sm">
              <div className="grid gap-6 p-6 md:grid-cols-[1fr_auto] md:p-8">
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-sm text-emerald-100">
                    <ShieldCheck className="h-4 w-4" />
                    Affiliate workspace
                    <span className="text-white/40">·</span>
                    <span className="font-mono text-xs text-white/80">{affiliate!.affiliateCode}</span>
                  </div>

                  <EditableField
                    label="Official name"
                    value={affiliate!.name}
                    onSave={(v) => updateAffiliate('name', v)}
                    className="border-white/15 bg-white/[0.06] text-white"
                    displayClassName="text-xl font-semibold tracking-tight md:text-2xl text-white"
                  />

                  <div className="grid gap-3 sm:grid-cols-2">
                    <EditableField
                      label="Acronym"
                      value={affiliate!.acronym}
                      onSave={(v) => updateAffiliate('acronym', v)}
                      className="border-white/15 bg-white/[0.06]"
                      displayClassName="text-white"
                    />
                    <EditableField
                      label="Status"
                      value={affiliate!.status}
                      onSave={(v) => updateAffiliate('status', v)}
                      className="border-white/15 bg-white/[0.06]"
                      displayClassName="text-white"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <EditableField
                      label="Postal address"
                      value={extraDetails.postalAddress}
                      onSave={(v) => updateExtraDetail('postalAddress', v)}
                      className="border-white/10 bg-transparent p-0 shadow-none"
                      displayClassName="text-white/90"
                    />
                    <EditableField
                      label="Website"
                      value={extraDetails.website}
                      onSave={(v) => updateExtraDetail('website', v)}
                      className="border-white/10 bg-transparent p-0 shadow-none"
                      displayClassName="text-white/90"
                    />
                    <EditableField
                      label="Social media"
                      value={extraDetails.socialMedia}
                      onSave={(v) => updateExtraDetail('socialMedia', v)}
                      className="border-white/10 bg-transparent p-0 shadow-none"
                      displayClassName="text-white/90"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Badge className="border-emerald-300/30 bg-emerald-300/15 text-emerald-100 hover:bg-emerald-300/15">
                      <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                      {affiliate!.status}
                    </Badge>
                    <Badge className="border-white/20 bg-white/10 text-white hover:bg-white/10">
                      {affiliate!.standing}
                    </Badge>
                  </div>
                </div>

                <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-white/15 bg-white/[0.06] p-4 md:min-w-72">
                  <p className="text-xs uppercase tracking-wide text-white/55">Affiliation contact</p>
                  <EditableField
                    label="Primary contact"
                    value={(isAffiliateSecretary && user?.affiliateId) ? user?.email : affiliate!.contact}
                    onSave={(v) => updateAffiliate('contact', v)}
                    className="border-white/10 bg-transparent p-0 shadow-none"
                    displayClassName="text-white"
                  />
                  <EditableField
                    label="Email"
                    value={affiliate!.email}
                    type="email"
                    onSave={(v) => updateAffiliate('email', v)}
                    className="border-white/10 bg-transparent p-0 shadow-none"
                    displayClassName="text-white/90"
                  />
                  <EditableField
                    label="Phone"
                    value={affiliate!.phone}
                    type="tel"
                    onSave={(v) => updateAffiliate('phone', v)}
                    className="border-white/10 bg-transparent p-0 shadow-none"
                    displayClassName="text-white/90"
                  />
                  <EditableField
                    label="Address"
                    value={affiliate!.address}
                    onSave={(v) => updateAffiliate('address', v)}
                    className="border-white/10 bg-transparent p-0 shadow-none"
                    displayClassName="text-white/90"
                  />
                </div>
              </div>
            </section>

            <nav
              className="flex gap-1 overflow-x-auto border-b"
              aria-label="Affiliate dashboard sections"
            >
              {sections.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setSection(item)}
                  className={`whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition ${section === item
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                    }`}
                >
                  {item}
                </button>
              ))}
            </nav>

            {section === 'Overview' && (
              <>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <Metric
                    icon={Users}
                    label="Registered members"
                    value={affiliateMembers.length.toLocaleString()}
                    helper={`${activeSubscribed.toLocaleString()} active subscriptions`}
                    detail={`${activeSubscriptionPct}% of register`}
                  />
                  <Metric
                    icon={Banknote}
                    label="Dues recorded · 2026"
                    value={money(totalDues2026)}
                    helper={`Last payment: ${dueRows[0]?.date ?? '—'}`}
                    detail="Up to date"
                  />
                  <Metric
                    icon={FolderKanban}
                    label="Active programmes"
                    value={String(projects.length)}
                    helper={`${projects.filter((p) => p.status === 'In progress').length} in progress`}
                    detail="View programmes"
                  />
                  <Metric
                    icon={Headphones}
                    label="Open support cases"
                    value={String(cases.length)}
                    helper={`Most recent: ${cases[0]?.updated ?? '—'}`}
                    detail="View support"
                  />
                </div>

                <div className="grid gap-5 xl:grid-cols-[1.25fr_0.75fr]">
                  <Card className="rounded-2xl">
                    <CardHeader className="flex flex-row items-start justify-between gap-3 pb-2">
                      <div>
                        <CardTitle className="text-base">Membership snapshot</CardTitle>
                        <p className="mt-1 text-sm text-muted-foreground">
                          Edit full figures under Membership
                        </p>
                      </div>
                      <Button variant="outline" size="sm" onClick={() => setSection('Membership')}>
                        Manage <ChevronRight className="ml-1 h-4 w-4" />
                      </Button>
                    </CardHeader>
                    <CardContent className="space-y-5 pt-3">
                      <div>
                        <div className="mb-2 flex justify-between text-sm">
                          <span className="text-muted-foreground">Paid-up membership</span>
                          <span className="font-medium">
                            {membership?.paid.toLocaleString()} / {affiliateMembers.length.toLocaleString()}
                          </span>
                        </div>
                        <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-emerald-600"
                            style={{ width: `${paidUpPct}%` }}
                          />
                        </div>
                        <p className="mt-2 text-xs text-muted-foreground">
                          {gap.toLocaleString()} members still need to be included in the paid-up return.
                        </p>
                      </div>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        <MiniStat label="Women" value={memberGenderCounts.women.toLocaleString()} />
                        <MiniStat label="Men" value={memberGenderCounts.men.toLocaleString()} />
                        <MiniStat label="Other" value={memberGenderCounts.other.toLocaleString()} />
                        {/* <MiniStat label="Shop stewards" value={String(membership!.stewards)} /> */}
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="rounded-2xl">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base">Recent dues</CardTitle>
                      <p className="text-sm text-muted-foreground">Monthly affiliate subscription</p>
                    </CardHeader>
                    <CardContent>
                      <div className="flex h-28 items-end justify-between gap-3 px-1">
                        {duesChart.map((item, idx) => (
                          <div
                            key={idx}
                            className="flex h-full flex-1 flex-col items-center justify-end gap-2"
                          >
                            <div
                              className="w-full max-w-12 rounded-t-md bg-emerald-600/80"
                              style={{
                                height: `${Math.max(15, (item.amount / maxDues) * 72)}%`,
                              }}
                            />
                            <span className="text-xs text-muted-foreground">{item.month}</span>
                          </div>
                        ))}
                      </div>
                      <div className="mt-4 flex items-center justify-between border-t pt-3 text-sm">
                        <span className="text-muted-foreground">Latest payment</span>
                        <span className="font-medium">
                          {dueRows[0] ? `${money(dueRows[0].amount)} · ${dueRows[0].date}` : '—'}
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                </div>

                <div className="grid gap-5 xl:grid-cols-2">
                  <Card className="rounded-2xl">
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                      <div>
                        <CardTitle className="text-base">Upcoming events</CardTitle>
                        <p className="mt-1 text-sm text-muted-foreground">Manage under Programmes</p>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => setSection('Programmes')}>
                        See all <ChevronRight className="ml-1 h-4 w-4" />
                      </Button>
                    </CardHeader>
                    <CardContent className="divide-y">
                      {events.slice(0, 2).map((event) => (
                        <div key={event.title} className="flex gap-4 py-3">
                          <div className="flex h-12 w-14 shrink-0 flex-col items-center justify-center rounded-lg bg-emerald-50 text-emerald-800">
                            <CalendarDays className="mb-0.5 h-4 w-4" />
                            <span className="text-[10px] font-semibold">{event.date}</span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-medium">{event.title}</p>
                              <Badge variant="secondary" className="text-[10px]">
                                {event.kind}
                              </Badge>
                            </div>
                            <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                              <MapPin className="h-3 w-3" />
                              {event.place}
                            </p>
                          </div>
                        </div>
                      ))}
                    </CardContent>
                  </Card>

                  <Card className="rounded-2xl">
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                      <div>
                        <CardTitle className="text-base">Recent documents</CardTitle>
                        <p className="mt-1 text-sm text-muted-foreground">Shared with your affiliate</p>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => setSection('Documents')}>
                        Browse <ChevronRight className="ml-1 h-4 w-4" />
                      </Button>
                    </CardHeader>
                    <CardContent className="divide-y">
                      {documents.slice(0, 2).map((doc) => (
                        <div key={doc.name} className="flex items-center gap-3 py-3">
                          <div className="rounded-lg bg-muted p-2">
                            <FileText className="h-4 w-4 text-muted-foreground" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{doc.name}</p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {doc.type} · Added {doc.date}
                            </p>
                          </div>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-sm">
                  <p className="flex items-center gap-2 text-muted-foreground">
                    <Clock3 className="h-4 w-4" />
                    Affiliate record last updated {affiliate!.updated}
                  </p>
                  <Button variant="outline" size="sm" onClick={() => setSection('Support')}>
                    Contact ZATUC <ChevronRight className="ml-1 h-4 w-4" />
                  </Button>
                </div>
              </>
            )}

            {section === 'About' && (
              <>
                <Panel title="Affiliate registration details" intro="Registration, correspondence, and governance details from this affiliate’s record.">
                  <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                    <EditableField label="Registration number" value={extraDetails.registrationNumber} onSave={v => updateExtraDetail('registrationNumber', v)} />
                    <EditableField label="Affiliation date" value={extraDetails.affiliationDate} type="date" onSave={v => updateExtraDetail('affiliationDate', v)} />
                    <EditableField label="Founding date" value={extraDetails.foundingDate} type="date" onSave={v => updateExtraDetail('foundingDate', v)} />
                    <EditableField label="Postal address" value={extraDetails.postalAddress} onSave={v => updateExtraDetail('postalAddress', v)} />
                    <EditableField label="Website" value={extraDetails.website} onSave={v => updateExtraDetail('website', v)} />
                    <EditableField label="Social media" value={extraDetails.socialMedia} onSave={v => updateExtraDetail('socialMedia', v)} />
                    <EditableField label="Correspondence email" value={extraDetails.correspondenceEmail} type="email" onSave={v => updateExtraDetail('correspondenceEmail', v)} />
                    <EditableField label="Correspondence phone" value={extraDetails.correspondencePhone} type="tel" onSave={v => updateExtraDetail('correspondencePhone', v)} />
                    <EditableField label="Bank details" value={extraDetails.bankDetails} onSave={v => updateExtraDetail('bankDetails', v)} />
                    <EditableField label="Age groups" value={extraDetails.ageGroups} onSave={v => updateExtraDetail('ageGroups', v)} />
                  </div>
                </Panel>

                <Panel title="Affiliate status history" intro="Recorded status changes for this affiliate.">
                  {statusHistory.length ?
                    <div className="divide-y">
                      {statusHistory.map((item, index) =>
                        <div key={item.id ?? index} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                          <span className="font-medium">{item.status}</span>
                          <span className="text-muted-foreground">
                            {item.reason} · {item.changed_at ? new Date(item.changed_at).toLocaleDateString() : ''}
                            {item.changed_by ? ` · ${item.changed_by}` : ''}
                          </span>
                        </div>)}
                    </div>
                    : <p className="text-sm text-muted-foreground">No status history recorded.</p>}
                </Panel>
              </>
            )}

            {section === 'Membership' && (
              <Panel
                title="Membership & leadership"
                intro={canManage ? 'Manage members, update the affiliate return, and maintain registered contacts.' : 'View members, the affiliate return, and registered contacts.'}
              >
                <section className="space-y-5 rounded-2xl border bg-gradient-to-br from-background via-background to-emerald-50/50 p-4 md:p-6">
                  <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                    <div>
                      <div className="flex items-center gap-2">
                        <div className="rounded-xl bg-primary/10 p-2 text-primary"><Users className="h-5 w-5" /></div><h3 className="text-lg font-semibold tracking-tight">Member register</h3></div>
                      <p className="mt-1 text-sm text-muted-foreground">Member records, activity, and subscription standing for {currentAffiliate.name}.</p>
                    </div>
                    {canManage && <div className="flex flex-wrap gap-2">
                      <Button variant="outline" className="gap-2" onClick={() => setShowBulkImport(true)}><Upload className="h-4 w-4" />Bulk import</Button>
                      <Button className="gap-2" onClick={() => setShowAddMember(true)}><Plus className="h-4 w-4" />Add member</Button>
                    </div>}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <div className="rounded-xl border bg-card p-4"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Member records</p><p className="mt-2 text-2xl font-semibold">{affiliateMembers.length.toLocaleString()}</p><p className="mt-1 text-xs text-muted-foreground">People in this register</p></div>
                    <div className="rounded-xl border bg-card p-4"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Active members</p><p className="mt-2 text-2xl font-semibold text-emerald-700">{activeMemberCount.toLocaleString()}</p><p className="mt-1 text-xs text-muted-foreground">{affiliateMembers.length - activeMemberCount} inactive</p></div>
                    <div className="rounded-xl border bg-card p-4"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Active subscriptions</p><p className="mt-2 text-2xl font-semibold">{activeSubscribed.toLocaleString()} <span className="text-base font-medium text-muted-foreground">/ {affiliateMembers.length.toLocaleString()}</span></p><p className="mt-1 text-xs text-muted-foreground">{activeSubscriptionPct}% of registered members · active and paid</p></div>
                    <div className="rounded-xl border bg-card p-4"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Needs subscription follow-up</p><p className="mt-2 text-2xl font-semibold text-amber-700">{unpaidSubscriptionCount.toLocaleString()}</p><p className="mt-1 text-xs text-muted-foreground">Pending or in arrears</p></div>
                  </div>

                  <div className="grid gap-4 xl:grid-cols-[0.85fr_1.15fr]">
                    <div className="rounded-xl border bg-card p-4 md:p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h4 className="font-semibold">Member gender breakdown</h4>
                          <p className="mt-1 text-sm text-muted-foreground">Gender of members linked to this affiliate</p>
                        </div>
                        <Badge variant="secondary">{memberGenderTotal.toLocaleString()} members</Badge>
                      </div>

                      {/* Piechat-like view */}
                      <div className="mt-5 flex flex-wrap items-center justify-center gap-6 sm:justify-start">
                        {/* Piechat-like circle */}
                        <div className="relative h-36 w-36 shrink-0 rounded-full ring-1 ring-border/70" role="img" aria-label={`Affiliate member gender breakdown: ${memberGenderCounts.women} women, ${memberGenderCounts.men} men, ${memberGenderCounts.other} other${genderUnspecified ? `, ${genderUnspecified} unspecified` : ''}`} style={{ background: `conic-gradient(#db2777 0% ${genderFemaleEnd}%, #2563eb ${genderFemaleEnd}% ${genderMaleEnd}%, #8b5cf6 ${genderMaleEnd}% ${genderOtherEnd}%, #cbd5e1 ${genderOtherEnd}% 100%)` }}>
                          <div className="absolute inset-[18px] flex flex-col items-center justify-center rounded-full border bg-card text-center shadow-inner">
                            <span className="text-2xl font-bold tracking-tight">{memberGenderTotal.toLocaleString()}</span>
                            <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Members</span>
                            <span className="text-[10px] text-muted-foreground">linked</span>
                          </div>
                        </div>

                        {/* Legend-like */}
                        <div className="grid min-w-[150px] flex-1 grid-cols-2 gap-x-4 gap-y-3 text-sm">
                          <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-pink-600" /><span className="text-muted-foreground">Women</span><strong className="ml-auto">{memberGenderCounts.women.toLocaleString()}</strong></div>
                          <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-blue-600" /><span className="text-muted-foreground">Men</span><strong className="ml-auto">{memberGenderCounts.men.toLocaleString()}</strong></div>
                          <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-violet-500" /><span className="text-muted-foreground">Other</span><strong className="ml-auto">{memberGenderCounts.other.toLocaleString()}</strong></div>
                          {genderUnspecified > 0 && <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-slate-300" /><span className="text-muted-foreground">Unspecified</span><strong className="ml-auto">{genderUnspecified.toLocaleString()}</strong></div>}
                        </div>
                      </div>
                      <p className="mt-4 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">These figures are calculated from member records assigned to this affiliate.</p>
                    </div>

                    <div className="space-y-4 rounded-xl border bg-card p-4 md:p-5">
                      <div className="gap-3">
                        <div>
                          <h4 className="font-semibold">Find a member</h4>
                          <p className="mt-1 text-sm text-muted-foreground">Search, filter by standing or join date, then export the matching register.</p>
                        </div>
                        <div className="relative w-full mt-4">
                          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={memberSearch} onChange={(event) => setMemberSearch(event.target.value)} placeholder="Search ID, name, email, phone…" className="pl-9" aria-label="Search members" /></div>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        <label className="space-y-1.5 text-xs font-medium text-muted-foreground">Member status
                          <select aria-label="Filter members by status" value={memberStatusFilter} onChange={(event) => setMemberStatusFilter(event.target.value as typeof memberStatusFilter)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal text-foreground">
                            <option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
                          </select>
                        </label>
                        <label className="space-y-1.5 text-xs font-medium text-muted-foreground">Subscription status
                          <select aria-label="Filter by subscription status" value={subscriptionFilter} onChange={(event) => setSubscriptionFilter(event.target.value as typeof subscriptionFilter)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal text-foreground">
                            <option value="all">All subscriptions</option><option value="Paid">Paid</option><option value="Pending">Pending</option><option value="In arrears">In arrears</option>
                          </select>
                        </label>
                        <label className="space-y-1.5 text-xs font-medium text-muted-foreground">Joined from
                          <Input type="date" aria-label="Joined from date" value={joinDateFrom} max={joinDateTo || undefined} onChange={(event) => setJoinDateFrom(event.target.value)} className="font-normal text-foreground" />
                        </label>
                        <label className="space-y-1.5 text-xs font-medium text-muted-foreground">Joined to
                          <Input type="date" aria-label="Joined to date" value={joinDateTo} min={joinDateFrom || undefined} onChange={(event) => setJoinDateTo(event.target.value)} className="font-normal text-foreground" />
                        </label>
                      </div>
                      <div className="flex flex-col justify-between gap-3 border-t pt-3 sm:flex-row sm:items-center">
                        <p className="text-xs text-muted-foreground">Showing <span className="font-semibold text-foreground">{firstVisibleMember}–{lastVisibleMember}</span> of {filteredAffiliateMembers.length} matching · {affiliateMembers.length} total</p>
                        <div className="flex flex-wrap gap-2" aria-label="Export filtered member list">
                          <Button type="button" size="sm" variant="outline" onClick={() => void exportMemberList('excel')}><FileSpreadsheet className="mr-1.5 h-4 w-4 text-emerald-700" />Excel</Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => void exportMemberList('csv')}><Download className="mr-1.5 h-4 w-4" />CSV</Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => void exportMemberList('word')}><FileType2 className="mr-1.5 h-4 w-4 text-blue-700" />Word</Button>
                          <Button type="button" size="sm" variant="outline" onClick={exportMemberListPdf}><Printer className="mr-1.5 h-4 w-4" />PDF</Button>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="overflow-hidden rounded-xl border bg-card">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[1080px] text-left text-sm">
                        <thead className="border-b bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                          <tr>
                            <th className="px-4 py-3 font-semibold">Member ID</th>
                            <th className="px-4 py-3 font-semibold">Full Name</th>
                            <th className="px-4 py-3 font-semibold">Status</th>
                            <th className="px-4 py-3 font-semibold">Subscription Status</th>
                            <th className="px-4 py-3 font-semibold">Last Subscription Date</th>
                            <th className="px-4 py-3 font-semibold">Join Date</th>
                            <th className="px-4 py-3 text-right font-semibold">Actions</th></tr>
                        </thead>
                        <tbody className="divide-y">
                          {pagedAffiliateMembers.map((member) => {
                            const isActive = (member.tucoswa_status ?? 'Active') === 'Active'
                            const busy = memberActionId === member.id
                            return <tr key={member.id} className="transition-colors hover:bg-muted/30">
                              <td className="px-4 py-3.5"><span className="rounded-md bg-muted px-2 py-1 font-mono text-xs font-semibold">{member.member_id || '—'}</span></td>
                              <td className="px-4 py-3.5"><Link href={`/affiliate/members/${member.id}`} className="font-medium text-primary underline-offset-4 hover:underline">{member.name || 'Unnamed member'}</Link><div className="mt-0.5 text-xs text-muted-foreground">{member.email || member.phone || 'No contact details'}</div></td>
                              <td className="px-4 py-3.5"><Badge variant={isActive ? 'default' : 'secondary'} className={isActive ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-100' : ''}><span className={`mr-1.5 h-1.5 w-1.5 rounded-full ${isActive ? 'bg-emerald-600' : 'bg-slate-400'}`} />{member.tucoswa_status || 'Active'}</Badge></td>
                              <td className="px-4 py-3.5"><Badge variant="outline" className={member.subscription_status === 'Paid' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : member.subscription_status === 'In arrears' ? 'border-amber-200 bg-amber-50 text-amber-800' : ''}>{member.subscription_status || 'Pending'}</Badge></td>
                              <td className="px-4 py-3.5 text-muted-foreground">{lastSubscriptionByMember[member.id] ? new Date(`${lastSubscriptionByMember[member.id]}T00:00:00`).toLocaleDateString() : '—'}</td>
                              <td className="px-4 py-3.5 text-muted-foreground">{member.join_date && !Number.isNaN(new Date(member.join_date).getTime()) ? new Date(member.join_date).toLocaleDateString() : '—'}</td>
                              <td className="px-4 py-3.5 text-right">
                                <DropdownMenu>
                                  <DropdownMenuTrigger disabled={busy} className="inline-flex h-9 items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium shadow-sm transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-50" aria-label={`Actions for ${member.name}`}><MoreHorizontal className="h-4 w-4" /></DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" className="w-36">
                                    <DropdownMenuGroup>
                                      <DropdownMenuLabel>Member actions</DropdownMenuLabel>
                                      <DropdownMenuItem disabled={!canManage || busy} onClick={() => void toggleMemberStatus(member)}>
                                        {isActive ?
                                          <><UserRoundX />Deactivate</>
                                          : <><UserRoundCheck />Activate</>}
                                      </DropdownMenuItem>
                                      <DropdownMenuItem onClick={() => messageMember(member, 'email')}><Mail />Send email</DropdownMenuItem>
                                      <DropdownMenuItem onClick={() => messageMember(member, 'sms')}><Smartphone />Send SMS</DropdownMenuItem>
                                      <DropdownMenuItem onClick={() => printMemberCard(member, affiliate)}><IdCard />Get card</DropdownMenuItem>
                                    </DropdownMenuGroup>
                                    {canManage && <><DropdownMenuSeparator /><DropdownMenuItem variant="destructive" disabled={busy} onClick={() => void removeAffiliateMember(member)}><Trash2 />Remove</DropdownMenuItem></>}
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </td>
                            </tr>
                          })}
                          {filteredAffiliateMembers.length === 0 && <tr>
                            <td colSpan={6} className="px-6 py-14 text-center">
                              <div className="mx-auto flex max-w-sm flex-col items-center">
                                <div className="rounded-full bg-muted p-3"><Users className="h-5 w-5 text-muted-foreground" /></div>
                                <p className="mt-3 font-medium">{affiliateMembers.length ? 'No matching members' : 'No members in this register yet'}</p>
                                <p className="mt-1 text-sm text-muted-foreground">{affiliateMembers.length ? 'Try another search or status filter.' : 'Add a member or import your affiliate list to get started.'}</p>
                                {canManage && !affiliateMembers.length && <Button className="mt-4" onClick={() => setShowAddMember(true)}><Plus className="mr-2 h-4 w-4" />Add first member</Button>}</div>
                            </td>
                          </tr>}
                        </tbody>
                      </table>
                    </div>
                    {filteredAffiliateMembers.length > MEMBER_PAGE_SIZE && (
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
                        <p className="text-xs text-muted-foreground">Page {currentMemberPage} of {memberPageCount} · 15 records per page</p>
                        <div className="flex flex-wrap gap-2">
                          <Button type="button" size="sm" variant="outline" disabled={currentMemberPage === 1} onClick={() => setMemberPage(1)}>
                            First 15
                          </Button>
                          <Button type="button" size="sm" variant="outline" disabled={currentMemberPage === 1} onClick={() => setMemberPage((page) => Math.max(1, page - 1))}>
                            Previous
                          </Button>
                          <Button type="button" size="sm" variant="outline" disabled={currentMemberPage === memberPageCount} onClick={() => setMemberPage((page) => Math.min(memberPageCount, page + 1))}>
                            Next
                          </Button>
                          <Button type="button" size="sm" variant="outline" disabled={currentMemberPage === memberPageCount} onClick={() => setMemberPage(memberPageCount)}>
                            Last 15
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </section>

                <section className="space-y-5 rounded-2xl border bg-gradient-to-br from-muted/40 via-background to-background p-4 md:p-6">
                  <div className="flex items-start gap-3">
                    <div className="rounded-xl bg-primary/10 p-2.5 text-primary"><ShieldCheck className="h-5 w-5" /></div>
                    <div><h3 className="text-lg font-semibold tracking-tight">Affiliate return & leadership</h3><p className="mt-1 text-sm text-muted-foreground">Maintain this affiliate’s declared figures, executive committee, and governance details.</p></div>
                  </div>
                  {/* <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <EditableNumberField
                      label="Declared members"
                      value={membership!.declared}
                      onSave={(v) => updateMembership('declared', v)}
                    />
                    <EditableNumberField
                      label="Shop stewards"
                      value={membership!.stewards}
                      onSave={(v) => updateMembership('stewards', v)}
                    />
                  </div> */}

                  <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
                    <div className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center md:p-5">
                      <div className="flex items-center gap-3">
                        <div className="rounded-xl bg-violet-100 p-2.5 text-violet-700"><Users className="h-5 w-5" /></div>
                        <div>
                          <h4 className="font-semibold">Executive committee</h4>
                          <p className="mt-1 text-sm text-muted-foreground">Choose committee members from this affiliate’s member register.</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button type="button" variant="outline" disabled={committeeMembers.length === 0 && !(membership?.executiveCommittee ?? 0)} onClick={() => setShowCommitteeSheet(true)}>
                          View committee <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold">{committeeMembers.length || membership?.executiveCommittee || 0}</span>
                        </Button>
                        {canManage && !isEditingCommittee && <Button type="button" onClick={() => { setCommitteeDraftIds(executiveCommitteeMemberIds); setIsEditingCommittee(true) }}>
                          <Pencil className="mr-2 h-4 w-4" />Edit committee
                        </Button>}
                      </div>
                    </div>
                    {isEditingCommittee && canManage && <div className="space-y-4 border-t bg-muted/20 p-4 md:p-5">
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                        <div>
                          <p className="text-sm font-medium">Select committee members</p>
                          <p className="mt-1 text-xs text-muted-foreground">Checked members are included. The selected count will be saved as the committee size.</p>
                        </div>
                        <div className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
                          <span className="text-muted-foreground">Selected</span><strong>{committeeDraftIds.length}</strong>
                        </div>
                      </div>
                      <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={committeeSearch} onChange={(event) => setCommitteeSearch(event.target.value)} placeholder="Find members by ID or name…" className="pl-9" aria-label="Search committee candidates" /></div>
                      <div className="max-h-72 overflow-y-auto rounded-xl border bg-card">
                        {filteredCommitteeCandidates.length ? filteredCommitteeCandidates.map((member) => {
                          const checked = committeeDraftIds.includes(member.id)
                          return <label key={member.id} className="flex cursor-pointer items-center gap-3 border-b px-4 py-3 last:border-0 hover:bg-muted/40">
                            <input type="checkbox" checked={checked} onChange={(event) => setCommitteeDraftIds((previous) => event.target.checked ? [...new Set([...previous, member.id])] : previous.filter((id) => id !== member.id))} className="h-4 w-4 rounded border-input accent-primary" />
                            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{member.name}</span><span className="mt-0.5 block truncate text-xs text-muted-foreground">{member.member_id} · {member.email || member.phone || 'No contact details'}</span></span>
                            <Badge variant="secondary" className="shrink-0">{member.tucoswa_status || 'Active'}</Badge>
                          </label>
                        }) : <p className="p-8 text-center text-sm text-muted-foreground">{affiliateMembers.length ? 'No members match your search.' : 'Add affiliate members before selecting an executive committee.'}</p>}
                      </div>
                      <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
                        <Button type="button" variant="outline" disabled={isSavingCommittee} onClick={() => { setCommitteeDraftIds(executiveCommitteeMemberIds); setIsEditingCommittee(false); setCommitteeSearch('') }}>Cancel</Button>
                        <Button type="button" disabled={isSavingCommittee} onClick={() => void saveExecutiveCommittee()}>
                          {isSavingCommittee ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving…</> : <><Save className="mr-2 h-4 w-4" />Save committee ({committeeDraftIds.length})</>}
                        </Button>
                      </div>
                    </div>}
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    <EditableField
                      label="Regions represented"
                      value={membership!.regions}
                      onSave={(v) => updateMembership('regions', v)}
                    />
                    <EditableField
                      label="Sectors"
                      value={membership!.sectors}
                      onSave={(v) => updateMembership('sectors', v)}
                    />
                    <GovernanceDocumentField
                      label="Last congress"
                      value={membership!.lastCongress}
                      type="date"
                      onSave={(v) => updateMembership('lastCongress', v)}
                      category="Minutes"
                      documents={documents}
                      onUpload={(file, associatedValue) => uploadGovernanceDocument('Minutes', file, associatedValue)}
                      onPreview={(document) => setPreviewDoc(document)}
                    />
                    <GovernanceDocumentField
                      label="Constitution version"
                      value={membership!.constitutionVersion}
                      onSave={(v) => updateMembership('constitutionVersion', v)}
                      category="Constitution"
                      documents={documents}
                      onUpload={(file, associatedValue) => uploadGovernanceDocument('Constitution', file, associatedValue)}
                      onPreview={(document) => setPreviewDoc(document)}
                    />
                  </div>

                  <div className="rounded-2xl border bg-card p-4 md:p-5">
                    <h3 className="font-medium">Registered leadership</h3>
                    {leadership.length ? <div className="mt-3 divide-y">{leadership.map((leader, index) => <div key={`${leader.position}-${index}`} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2 text-sm"><span className="font-medium">{leader.position}</span><span>{leader.name}{leader.email ? ` · ${leader.email}` : ''}{leader.phone ? ` · ${leader.phone}` : ''}</span></div>)}</div> : <p className="mt-2 text-sm text-muted-foreground">No leadership details recorded.</p>}
                  </div>
                  {canManage && <p className="rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">Changes are saved to the selected affiliate record.</p>}
                </section>
              </Panel>
            )}

            {section === 'Dues & finance' && (
              <Panel
                title="Dues & financial standing"
                intro={canManage ? 'Record subscription payments and review financial standing.' : 'View recorded subscription payments and financial standing.'}
              >
                <div className='flex justify-end'>
                  {canManage && <Button className="gap-2" onClick={() => setShowAddDue(true)}>
                    <Plus className="h-4 w-4" />
                    Record payment
                  </Button>}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="grid flex-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border p-4">
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">2026 payments</p>
                      <p className="mt-1 text-lg font-semibold">{money(totalDues2026)}</p>
                    </div>
                    <EditableField
                      label="Monthly rate"
                      value={monthlyRate}
                      onSave={async (v) => {
                        if (!canManage || !currentAffiliate) return
                        const supabase = getSupabaseBrowserClient()
                        if (!supabase) throw new Error('Supabase is not configured.')
                        const { error } = await supabase.from('affiliates').update({ dues_rate: v, updated_at: new Date().toISOString() }).eq('id', currentAffiliate.id)
                        if (error) throw error
                        setMonthlyRate(v); touchUpdated()
                      }}
                    />
                    <EditableField
                      label="Financial standing"
                      value={affiliate!.standing}
                      onSave={(v) => updateAffiliate('standing', v)}
                    />
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-muted/50 text-muted-foreground">
                      <tr>
                        <th className="p-3 font-medium">Date</th>
                        <th className="p-3 font-medium">Reference</th>
                        <th className="p-3 font-medium">Amount</th>
                        <th className="p-3 font-medium">Status</th>
                        <th className="p-3 font-medium">Attachment</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {dueRows.map((row) => (
                        <tr key={row.id}>
                          <td className="p-3">{row.date}</td>
                          <td className="p-3 font-mono text-xs">{row.reference}</td>
                          <td className="p-3">{money(row.amount)}</td>
                          <td className="p-3">
                            <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">{row.status.charAt(0).toUpperCase() + row.status.slice(1)}</Badge>
                          </td>
                          <td className="p-3">
                            {row.receiptPath || row.fileDataUrl ? (
                              <button
                                type="button"
                                onClick={() => void openPaymentReceipt(row)}
                                className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
                              >
                                <FileText className="h-3.5 w-3.5" />
                                {row.fileName || 'View receipt'}
                              </button>
                            ) : row.fileName ? (
                              <span className="text-muted-foreground">{row.fileName}</span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            )}

            {section === 'Programmes' && (
              <Panel
                title="Programmes & events"
                intro={canManage ? 'Manage affiliate programmes and events, including archived records.' : 'View affiliate programmes, events, and archived records.'}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex gap-1 rounded-lg border p-1">
                    <Button type="button" size="sm" variant={programmesView === 'active' ? 'default' : 'ghost'} onClick={() => setProgrammesView('active')}>
                      Active
                    </Button>
                    <Button type="button" size="sm" variant={programmesView === 'archived' ? 'default' : 'ghost'} onClick={() => setProgrammesView('archived')}>
                      Archived ({archivedProjects.length + archivedEvents.length})
                    </Button>
                  </div>
                  {canManage && programmesView === 'active' && (
                    <div className="flex flex-wrap gap-2">
                      {canManage && <Button variant="outline" className="gap-2" onClick={() => setShowAddEvent(true)}>
                        <Plus className="h-4 w-4" /> Add event
                      </Button>}
                      {canManage && <Button className="gap-2" onClick={() => setShowAddProgramme(true)}>
                        <Plus className="h-4 w-4" /> Add programme
                      </Button>}
                    </div>
                  )}
                </div>

                <div className="space-y-4">
                  <p className="text-sm font-medium">Programmes</p>
                  {(programmesView === 'active' ? activeProjects : archivedProjects).length === 0 && (
                    <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                      No {programmesView} programmes.
                    </p>
                  )}
                  {(programmesView === 'active' ? activeProjects : archivedProjects).map((project) => {
                    const index = projects.findIndex((p) => p.id === project.id)
                    return (
                      <div key={project.id} className="space-y-3 rounded-xl border p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <Badge variant={project.archived ? 'secondary' : project.status === 'In progress' ? 'default' : 'secondary'}>
                            {project.archived ? 'Archived' : project.status}
                          </Badge>
                          {canManage && <div className="flex flex-wrap gap-1">
                            {project.archived ? (
                              <Button type="button" variant="outline" size="sm" onClick={() => restoreProject(project.id)}>
                                Restore
                              </Button>
                            ) : (
                              <Button type="button" variant="outline" size="sm" onClick={() => archiveProject(project.id)}>
                                <Archive className="mr-1 h-3.5 w-3.5" /> Archive
                              </Button>
                            )}
                            <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => deleteProject(project.id)}>
                              <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete
                            </Button>
                          </div>}
                        </div>
                        <div className="grid gap-3 md:grid-cols-2">
                          <EditableField label="Programme title" value={project.title} onSave={(v) => updateProjectField(index, 'title', v)} />
                          <EditableField label="Status" value={project.status} onSave={(v) => updateProjectField(index, 'status', v)} />
                          <EditableField label="Lead" value={project.lead} onSave={(v) => updateProjectField(index, 'lead', v)} />
                          <EditableNumberField label="Progress %" value={project.progress} onSave={(v) => updateProjectField(index, 'progress', Math.min(100, v))} />
                        </div>
                        <div className="h-2 rounded-full bg-muted">
                          <div className="h-full rounded-full bg-primary" style={{ width: `${project.progress}%` }} />
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="space-y-3">
                  <p className="text-sm font-medium">Events</p>
                  {(programmesView === 'active' ? activeEvents : archivedEvents).length === 0 && (
                    <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                      No {programmesView} events.
                    </p>
                  )}
                  {(programmesView === 'active' ? activeEvents : archivedEvents).map((event) => {
                    const index = events.findIndex((ev) => ev.id === event.id)
                    return (
                      <div key={event.id} className="space-y-3 rounded-xl border p-4">
                        {canManage && <div className="flex flex-wrap justify-end gap-1">
                          {event.archived ? (
                            <Button type="button" variant="outline" size="sm" onClick={() => restoreEvent(event.id)}>Restore</Button>
                          ) : (
                            <Button type="button" variant="outline" size="sm" onClick={() => archiveEvent(event.id)}>
                              <Archive className="mr-1 h-3.5 w-3.5" /> Archive
                            </Button>
                          )}
                          <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => deleteEvent(event.id)}>
                            <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete
                          </Button>
                        </div>}
                        <div className="grid gap-3 md:grid-cols-2">
                          <EditableField label="Title" value={event.title} onSave={(v) => updateEventField(index, 'title', v)} />
                          <EditableField label="Date label" value={event.date} onSave={(v) => updateEventField(index, 'date', v)} />
                          <EditableField label="Place" value={event.place} onSave={(v) => updateEventField(index, 'place', v)} />
                          <EditableField label="Kind" value={event.kind} onSave={(v) => updateEventField(index, 'kind', v)} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </Panel>
            )}

            {section === 'Documents' && (
              <Panel
                title="Affiliate documents"
                intro={canManage ? 'Upload, preview, download, archive, or remove affiliate documents.' : 'View and download documents uploaded for this affiliate.'}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex gap-1 rounded-lg border p-1">
                    <Button type="button" size="sm" variant={documentsView === 'active' ? 'default' : 'ghost'} onClick={() => setDocumentsView('active')}>
                      Active
                    </Button>
                    <Button type="button" size="sm" variant={documentsView === 'archived' ? 'default' : 'ghost'} onClick={() => setDocumentsView('archived')}>
                      Archived ({archivedDocuments.length})
                    </Button>
                  </div>
                  {canManage && documentsView === 'active' && (
                    <Button className="gap-2" onClick={() => setShowUploadDoc(true)}>
                      <Upload className="h-4 w-4" /> Upload document
                    </Button>
                  )}
                </div>

                {visibleDocuments.length === 0 ? (
                  <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                    No {documentsView} documents.
                  </p>
                ) : (
                  <div className="divide-y rounded-xl border bg-card">
                    {visibleDocuments.map((doc) => (
                      <div key={doc.id} className="flex flex-wrap items-center gap-3 p-4">
                        <div className="rounded-lg bg-muted p-2">
                          <FileText className="h-5 w-5 text-primary" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium">{doc.name}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {doc.type} · {doc.date}
                            {doc.caption ? ` · ${doc.caption}` : ''}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          <Button type="button" variant="outline" size="sm" onClick={() => setPreviewDoc(doc)}>
                            Preview
                          </Button>
                          {doc.fileDataUrl && <Button type="button" variant="outline" size="sm" onClick={() => void downloadDocument(doc)}><Download className="mr-1 h-3.5 w-3.5" />Download</Button>}
                          {canManage && <DocumentShareMenu
                            title={doc.name}
                            details={`${doc.name}${doc.caption ? ` — ${doc.caption}` : ''} (${doc.type}, ${doc.date})`}
                            url={doc.fileDataUrl}
                          />}
                          {canManage && <>
                            {doc.archived ? (
                              <Button type="button" variant="outline" size="sm" onClick={() => restoreDocument(doc.id)}>Restore</Button>
                            ) : (
                              <Button type="button" variant="outline" size="sm" onClick={() => archiveDocument(doc.id)}>
                                <Archive className="mr-1 h-3.5 w-3.5" /> Archive
                              </Button>
                            )}
                            <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => removeDocument(doc.id)}>
                              <Trash2 className="mr-1 h-3.5 w-3.5" /> Remove
                            </Button>
                          </>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>
            )}

            {section === 'Support' && (
              <Panel
                title="Support cases"
                intro="Follow requests submitted by your affiliate. Case status is updated by the ZATUC helpdesk."
              >
                <div className="flex justify-end">
                  {canManage && <Button
                    type="button"
                    className="gap-2"
                    onClick={() => setShowFileCase(true)}
                    disabled={!currentAffiliate || isFilingCase}
                  >
                    <Plus className="h-4 w-4" /> Make Query
                  </Button>}
                </div>
                <div className="space-y-3">
                  {cases.length === 0 ? (
                    <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                      No support cases submitted yet.
                    </p>
                  ) : cases.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center gap-3 rounded-xl border p-4"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium">{item.title}</p>
                          <Badge variant={item.status === 'In progress' ? 'default' : 'secondary'}>
                            {item.status}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {item.id} · Updated {item.updated}
                        </p>
                      </div>
                      <Button variant="outline" size="sm" type="button">
                        View case
                      </Button>
                    </div>
                  ))}
                </div>
                {isAffiliateSecretary && (<div className="rounded-xl bg-muted/60 p-4">
                  <p className="text-sm font-medium">Need assistance?</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Reach the ZATUC helpdesk at helpdesk@ZATUC.org.sz or +268 2404 6810.
                  </p>
                  <Button className="mt-3" size="sm" asChild>
                    <Link href="tel:+286 000 000">Open helpdesk</Link>
                  </Button>
                </div>)}
              </Panel>
            )}
          </div>

          <FileCaseModal
            open={showFileCase}
            onOpenChange={setShowFileCase}
            onSubmit={handleMakeQuery}
            isLoading={isFilingCase}
            affiliate={currentAffiliate ?? undefined}
          />

          {/* Preview Documents */}
          <Dialog open={Boolean(previewDoc)} onOpenChange={(o) => !o && setPreviewDoc(null)}>
            <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
              <DialogHeader>
                <DialogTitle>{previewDoc?.name}</DialogTitle>
                <DialogDescription>
                  {previewDoc?.type} · {previewDoc?.date}
                  {previewDoc?.caption ? ` · ${previewDoc.caption}` : ''}
                </DialogDescription>
              </DialogHeader>
              {previewDoc?.fileDataUrl && previewDoc.fileType?.startsWith('image/') ? (
                <img src={previewDoc.fileDataUrl} alt={previewDoc.name} className="max-h-[60vh] w-full rounded-lg object-contain" />
              ) : previewDoc?.fileDataUrl ? (
                <div className="space-y-3 rounded-lg border bg-muted/30 p-4 text-sm">
                  <p>Preview is available as a download for this file type.</p>
                  <Button type="button" variant="link" className="h-auto p-0" onClick={() => previewDoc && void downloadDocument(previewDoc)}>
                    <Download className="mr-2 h-4 w-4" /> Download {previewDoc.fileName || 'file'}
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No file content stored for preview (metadata only).</p>
              )}
              <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
                {canManage && previewDoc && <DocumentShareMenu
                  title={previewDoc.name}
                  details={`${previewDoc.name}${previewDoc.caption ? ` — ${previewDoc.caption}` : ''} (${previewDoc.type}, ${previewDoc.date})`}
                  url={previewDoc.fileDataUrl}
                />}
                <Button type="button" variant="outline" onClick={() => setPreviewDoc(null)}>Close</Button>
              </div>
            </DialogContent>
          </Dialog>

          {/* Modal For Payments of Dues */}
          <Dialog open={canManage && showAddDue} onOpenChange={(o) => !modalBusy && setShowAddDue(o)}>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>Record subscription payment</DialogTitle>
                <DialogDescription>Enter payment details and optionally attach a receipt (PDF or image).</DialogDescription>
              </DialogHeader>
              <form onSubmit={addDue} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="due-date">Date *</Label>
                    <Input id="due-date" required value={dueForm.date} onChange={(e) => setDueForm((f) => ({ ...f, date: e.target.value }))} placeholder="4 Nov 2026" disabled={modalBusy} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="due-ref">Reference *</Label>
                    <Input id="due-ref" required value={dueForm.reference} onChange={(e) => setDueForm((f) => ({ ...f, reference: e.target.value }))} placeholder="TUC-SNAT-26-105" disabled={modalBusy} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="due-amount">Amount (E) *</Label>
                    <Input id="due-amount" type="number" min="0" step="0.01" required value={dueForm.amount} onChange={(e) => setDueForm((f) => ({ ...f, amount: e.target.value }))} disabled={modalBusy} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="due-status">Status</Label>
                    <select id="due-status" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={dueForm.status} onChange={(e) => setDueForm((f) => ({ ...f, status: e.target.value }))} disabled={modalBusy}>
                      <option>Received</option>
                      <option>Pending</option>
                      <option>Queried</option>
                    </select>
                  </div>
                </div>
                <WorkspaceFilePicker
                  id="due-file"
                  label="Receipt / proof of payment"
                  hint="PDF, JPG, PNG · recommended max 1.5 MB"
                  accept="image/*,.pdf,application/pdf"
                  file={dueFile}
                  previewUrl={duePreview}
                  disabled={modalBusy}
                  onChange={setDueFile}
                  onClear={() => setDueFile(null)}
                />
                <div className="flex justify-end gap-2 border-t pt-4">
                  <Button type="button" variant="outline" disabled={modalBusy} onClick={() => setShowAddDue(false)}>Cancel</Button>
                  <Button type="submit" disabled={modalBusy}>
                    {modalBusy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving…</> : 'Save payment'}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>

          {/* Modal For Uploading documents */}
          <Dialog open={canManage && showUploadDoc} onOpenChange={(o) => !modalBusy && setShowUploadDoc(o)}>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>Upload document</DialogTitle>
                <DialogDescription>Attach a file and set its type and caption for your affiliate register.</DialogDescription>
              </DialogHeader>
              <form onSubmit={uploadDocument} className="space-y-4">
                <WorkspaceFilePicker
                  id="doc-file"
                  label="File *"
                  hint="PDF, Word, image · recommended max 1.5 MB for local preview"
                  accept=".pdf,.doc,.docx,image/*,application/pdf"
                  file={docFile}
                  previewUrl={docPreview}
                  disabled={modalBusy}
                  onChange={(f) => {
                    setDocFile(f)
                    if (f && !docForm.name) setDocForm((prev) => ({ ...prev, name: f.name }))
                  }}
                  onClear={() => setDocFile(null)}
                />
                <div className="space-y-1.5">
                  <Label htmlFor="doc-name">Display name</Label>
                  <Input id="doc-name" value={docForm.name} onChange={(e) => setDocForm((f) => ({ ...f, name: e.target.value }))} disabled={modalBusy} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="doc-type">Type / category *</Label>
                  <select id="doc-type" required className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal text-foreground" value={docForm.type} onChange={(e) => setDocForm((f) => ({ ...f, type: e.target.value }))} disabled={modalBusy}>
                    <option>Constitution</option>
                    <option>Registration</option>
                    <option>Financial</option>
                    <option>Minutes</option>
                    <option>Resolution</option>
                    <option>Other</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="doc-caption">Caption</Label>
                  <Textarea id="doc-caption" value={docForm.caption} onChange={(e) => setDocForm((f) => ({ ...f, caption: e.target.value }))} placeholder="Short description for colleagues" disabled={modalBusy} />
                </div>
                <div className="flex justify-end gap-2 border-t pt-4">
                  <Button type="button" variant="outline" disabled={modalBusy} onClick={() => setShowUploadDoc(false)}>Cancel</Button>
                  <Button type="submit" disabled={modalBusy || !docFile}>
                    {modalBusy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Uploading…</> : 'Upload'}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>

          {/* Modal For Programme */}
          <Dialog open={canManage && showAddProgramme} onOpenChange={(open) => !modalBusy && setShowAddProgramme(open)}>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>Add programme</DialogTitle>
                <DialogDescription>
                  Create a programme record for your affiliate workspace. You can edit fields later or archive it.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={addProgramme} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="prog-title">Programme title *</Label>
                  <Input
                    id="prog-title"
                    required
                    value={programmeForm.title}
                    onChange={(e) => setProgrammeForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder="e.g. Young Workers Leadership Network"
                    disabled={modalBusy}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="prog-status">Status</Label>
                    <select
                      id="prog-status"
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                      value={programmeForm.status}
                      onChange={(e) => setProgrammeForm((f) => ({ ...f, status: e.target.value }))}
                      disabled={modalBusy}
                    >
                      <option>Planning</option>
                      <option>In progress</option>
                      <option>On hold</option>
                      <option>Completed</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="prog-progress">Progress %</Label>
                    <Input
                      id="prog-progress"
                      type="number"
                      min={0}
                      max={100}
                      value={programmeForm.progress}
                      onChange={(e) => setProgrammeForm((f) => ({ ...f, progress: e.target.value }))}
                      disabled={modalBusy}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="prog-lead">Lead</Label>
                  <Input
                    id="prog-lead"
                    value={programmeForm.lead}
                    onChange={(e) => setProgrammeForm((f) => ({ ...f, lead: e.target.value }))}
                    placeholder="e.g. SNAT + ZATUC"
                    disabled={modalBusy}
                  />
                </div>
                <div className="flex justify-end gap-2 border-t pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={modalBusy}
                    onClick={() => setShowAddProgramme(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={modalBusy || !programmeForm.title.trim()}>
                    {modalBusy ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Saving…
                      </>
                    ) : (
                      'Add programme'
                    )}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>

          {/* Modal For Event */}
          <Dialog open={canManage && showAddEvent} onOpenChange={(open) => !modalBusy && setShowAddEvent(open)}>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>Add event</DialogTitle>
                <DialogDescription>
                  Schedule an event linked to your affiliate. Archive it when it is no longer relevant.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={addEvent} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="evt-title">Event title *</Label>
                  <Input
                    id="evt-title"
                    required
                    value={eventForm.title}
                    onChange={(e) => setEventForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder="e.g. Affiliate Secretaries Forum"
                    disabled={modalBusy}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="evt-date">Date label *</Label>
                    <Input
                      id="evt-date"
                      required
                      value={eventForm.date}
                      onChange={(e) => setEventForm((f) => ({ ...f, date: e.target.value }))}
                      placeholder="18 Nov"
                      disabled={modalBusy}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="evt-kind">Kind</Label>
                    <select
                      id="evt-kind"
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                      value={eventForm.kind}
                      onChange={(e) => setEventForm((f) => ({ ...f, kind: e.target.value }))}
                      disabled={modalBusy}
                    >
                      <option>Meeting</option>
                      <option>Conference</option>
                      <option>Workshop</option>
                      <option>Training</option>
                      <option>Other</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="evt-place">Place *</Label>
                  <Input
                    id="evt-place"
                    required
                    value={eventForm.place}
                    onChange={(e) => setEventForm((f) => ({ ...f, place: e.target.value }))}
                    placeholder="ZATUC House, Mbabane"
                    disabled={modalBusy}
                  />
                </div>
                <div className="flex justify-end gap-2 border-t pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={modalBusy}
                    onClick={() => setShowAddEvent(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={modalBusy || !eventForm.title.trim() || !eventForm.date.trim()}
                  >
                    {modalBusy ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Saving…
                      </>
                    ) : (
                      'Add event'
                    )}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>
      <AddMemberModal open={showAddMember} onOpenChange={setShowAddMember} affiliateId={currentAffiliate?.id} isLoading={memberBusy} onSubmit={(member) => saveAffiliateMembers([member])} />
      <BulkImportModal open={showBulkImport} onOpenChange={setShowBulkImport} affiliateId={currentAffiliate?.id} isLoading={memberBusy} onSubmit={(members) => saveAffiliateMembers(members)} />
      <Sheet open={showCommitteeSheet} onOpenChange={setShowCommitteeSheet}>
        <SheetContent side="bottom" className="mx-auto h-[82vh] max-h-[82vh] w-full max-w-3xl rounded-t-2xl p-0">
          <SheetHeader className="border-b px-5 py-5 pr-14 md:px-7">
            <SheetTitle className="text-lg">Executive committee</SheetTitle>
            <SheetDescription>{committeeMembers.length} selected member{committeeMembers.length === 1 ? '' : 's'} · {currentAffiliate.name}</SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 md:px-7">
            {committeeMembers.length ?
              <div className="divide-y overflow-hidden rounded-xl border bg-card">
                {committeeMembers.map((member, index) => <div key={member.id} className="flex items-center gap-3 p-4">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">{index + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{member.name}</p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">{member.member_id} · {member.email || member.phone || 'No contact details'}</p>
                  </div>
                  <Badge variant="secondary">{member.tucoswa_status || 'Active'}</Badge>
                </div>)}
              </div> :
              <div className="rounded-xl border border-dashed p-10 text-center">
                <Users className="mx-auto h-8 w-8 text-muted-foreground" />
                <p className="mt-3 font-medium">No roster members selected</p>
                <p className="mt-1 text-sm text-muted-foreground">Edit the committee and select members from this affiliate’s register.</p>
              </div>}
          </div>
        </SheetContent>
      </Sheet>
      <FullScreenLoader isLoading={isLoading} />
    </AffiliateCanManageContext.Provider>
  )
}

export default AffiliateDashboardPage

function Metric({
  icon: Icon,
  label,
  value,
  helper,
  detail,
}: {
  icon: typeof Users
  label: string
  value: string
  helper: string
  detail: string
}) {
  const positive = detail === 'Up to date' || detail.includes('%')
  return (
    <Card className="rounded-2xl">
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <p className="text-sm text-muted-foreground">{label}</p>
          <span className="rounded-lg bg-primary/10 p-2 text-primary">
            <Icon className="h-4 w-4" />
          </span>
        </div>
        <p className="mt-3 text-2xl font-semibold tracking-tight">{value}</p>
        <p className="mt-1 text-xs text-muted-foreground">{helper}</p>
        <p
          className={`mt-3 flex items-center gap-1 text-xs font-medium ${positive ? 'text-emerald-700' : 'text-muted-foreground'
            }`}
        >
          {positive ? (
            <ArrowUpRight className="h-3.5 w-3.5" />
          ) : (
            <ArrowDownRight className="h-3.5 w-3.5" />
          )}
          {detail}
        </p>
      </CardContent>
    </Card>
  )
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted/60 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold">{value}</p>
    </div>
  )
}

function Panel({
  title,
  intro,
  children,
}: {
  title: string
  intro: string
  children: React.ReactNode
}) {
  return (
    <Card className="rounded-2xl">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <p className="text-sm text-muted-foreground">{intro}</p>
      </CardHeader>
      <CardContent className="space-y-5">{children}</CardContent>
    </Card>
  )
}

function WorkspaceFilePicker({
  id,
  label,
  hint,
  accept,
  file,
  previewUrl,
  disabled,
  onChange,
  onClear,
}: {
  id: string
  label: string
  hint: string
  accept: string
  file: File | null
  previewUrl: string | null
  disabled?: boolean
  onChange: (file: File | null) => void
  onClear: () => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div
        className={`relative rounded-lg border-2 border-dashed transition-colors ${file ? 'border-primary/40 bg-primary/5' : 'border-border bg-muted/30 hover:border-primary/30'
          }`}
      >
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={accept}
          disabled={disabled}
          className="sr-only"
          onChange={(e) => onChange(e.target.files?.[0] ?? null)}
        />
        {!file ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
            className="flex w-full flex-col items-center gap-2 px-4 py-8 text-center"
          >
            <Upload className="h-5 w-5 text-muted-foreground" />
            <p className="text-sm font-medium">Click to upload</p>
            <p className="text-xs text-muted-foreground">{hint}</p>
          </button>
        ) : (
          <div className="flex items-start gap-3 p-4">
            {previewUrl ? (
              <img src={previewUrl} alt="" className="h-14 w-14 rounded-md object-cover ring-1 ring-border" />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-md bg-background ring-1 ring-border">
                <FileText className="h-6 w-6 text-muted-foreground" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{file.name}</p>
              <p className="text-xs text-muted-foreground">
                {formatBytes(file.size)} · {file.type || 'Unknown'}
              </p>
              <div className="mt-2 flex gap-2">
                <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => inputRef.current?.click()}>
                  Replace
                </Button>
                <Button type="button" variant="ghost" size="sm" disabled={disabled} className="text-destructive" onClick={onClear}>
                  Remove
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function GovernanceDocumentField({
  label,
  value,
  type = 'text',
  onSave,
  category,
  documents,
  onUpload,
  onPreview,
}: {
  label: string
  value: string
  type?: 'text' | 'date'
  onSave: (next: string) => void | Promise<void>
  category: 'Minutes' | 'Constitution'
  documents: DocumentItem[]
  onUpload: (file: File, associatedValue: string) => Promise<void>
  onPreview: (document: DocumentItem) => void
}) {
  const canManage = useContext(AffiliateCanManageContext)
  const inputRef = useRef<HTMLInputElement>(null)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const [file, setFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)

  const associatedDocuments = documents.filter((document) =>
    document.type === category && document.caption.trim() === value.trim() && !document.archived,
  )

  const cancel = () => {
    setDraft(value)
    setFile(null)
    setEditing(false)
  }

  const save = async () => {
    setSaving(true)
    try {
      const nextValue = draft.trim()
      await onSave(nextValue)
      if (file) await onUpload(file, nextValue)
      setFile(null)
      setEditing(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to save this record.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        {canManage && !editing && (
          <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => { setDraft(value); setEditing(true) }}>
            <Pencil className="h-3.5 w-3.5" />Edit
          </Button>
        )}
      </div>

      {editing ? (
        <div className="space-y-3">
          <Input
            type={type}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            disabled={saving}
            placeholder={category === 'Minutes' ? 'Select the last congress date' : 'Enter the constitution version'}
          />
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.doc,.docx,image/*,application/pdf"
            className="sr-only"
            disabled={saving}
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => inputRef.current?.click()}>
              <Upload className="mr-1.5 h-3.5 w-3.5" />
              {file ? 'Replace file' : `Upload ${category === 'Minutes' ? 'minutes' : 'constitution'}`}
            </Button>
            {file && <span className="max-w-[220px] truncate text-xs text-muted-foreground">{file.name}</span>}
          </div>
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" size="sm" disabled={saving} onClick={cancel}><X className="mr-1 h-3.5 w-3.5" />Cancel</Button>
            <Button type="button" size="sm" disabled={saving} onClick={() => void save()}>
              {saving ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Check className="mr-1 h-3.5 w-3.5" />}
              Save
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-sm font-medium">{value || <span className="font-normal text-muted-foreground">Not set</span>}</p>
      )}

      {associatedDocuments.length > 0 && (
        <div className="mt-3 space-y-2 border-t pt-3">
          {associatedDocuments.map((document) => (
            <button
              key={document.id}
              type="button"
              onClick={() => onPreview(document)}
              className="flex w-full items-center gap-2 rounded-lg bg-muted/50 px-3 py-2 text-left text-xs hover:bg-muted"
            >
              <FileText className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="min-w-0 flex-1 truncate font-medium">{document.name}</span>
              {document.fileDataUrl && <Download className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

