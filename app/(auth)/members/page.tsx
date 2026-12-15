'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useAuth } from '@/lib/auth-context'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'
import { Affiliate, AffiliateDocument, AffiliateStatus, FinancialStanding, Member, Role, Permission } from '@/lib/types'
import {
  Plus, Trash2, Download, Upload, Printer, Building2, UsersRound,
  FilePenLine, Archive, ArchiveRestore, Loader2, Search, CreditCard, FileText, Link2, Bell, BarChart3,
  CheckCircle2, XCircle, ArrowRightLeft, IdCard, Award, ShieldCheck, ReceiptCent
} from 'lucide-react'
import { printMemberCard } from '@/lib/constants'
import { BulkImportModal } from '@/components/modals/bulk-import-modal'
import { AddMemberModal } from '@/components/modals/add-member-modal'
import { RegisterAffiliateModal, AffiliateDraft } from '@/components/modals/register-affiliate-modal'
import { AffiliateAction, AffiliateActionsModal } from '@/components/modals/affiliate-actions-modal'
import { MemberRecordModal } from '@/components/modals/member-record-modal'
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from '@/components/ui/table'
import { canSee, recordActivityLog } from '@/lib/constants'
import { useUserIP } from '@/lib/userUserIp'
import { getAllRoles, getAllPermissions, updateUserAccount } from '@/services/auth-services'
import {
  createAffiliate, createAffiliateDocument, createAffiliateLeadership,
  createAffiliatePayment, createAffiliateNotification, createAffiliateLink,
  createAffiliateStatusHistory, createAffiliateStatusRequest, deleteAffiliateLeadership,
  createMember, createMemberTransferRequest, deleteAffiliateDocument,
  deleteAffiliateLink, getAffiliateDocuments, getAffiliateLeadership,
  getAffiliatePayments, getAffiliateStatusHistory, getAffiliateStatusRequests,
  getAllAffiliates, getAllMembers, getAffiliateLinks, getMemberTransferRequests,
  updateAffiliate, updateAffiliateDocument, updateAffiliateStatusRequest,
  updateMember, approveMemberTransfer, rejectMemberTransfer, uploadAffiliateDocument,
  uploadAffiliatePaymentReceipt,
} from '@/services/affiliate-service'
// import {}
import { uploadGeneralDocument, dataURLtoFile } from '@/utils/upload-general-file'
import { getAllUsersWithRoles } from '@/services/auth-services'
import { toast } from 'sonner'
import { Spinner } from '@/components/ui/spinner'
import { AppUser } from '@/lib/types'

const statusStyles: Record<AffiliateStatus, string> = { Active: 'bg-emerald-100 text-emerald-800', Provisional: 'bg-amber-100 text-amber-800', Suspended: 'bg-orange-100 text-orange-800', Expelled: 'bg-red-100 text-red-800', Withdrawn: 'bg-slate-100 text-slate-700' }
const financialStyles: Record<FinancialStanding, string> = { 'Good standing': 'bg-emerald-100 text-emerald-800', Arrears: 'bg-amber-100 text-amber-800', Suspended: 'bg-red-100 text-red-800' }
const csvDownload = (filename: string, records: Record<string, unknown>[]) => {
  const keys = [...new Set(records.flatMap(record => Object.keys(record)))];
  const values = (value: unknown) => value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  const widths = keys.map(key => Math.min(80, Math.max(key.length, ...records.map(record => values(record[key]).length))));
  const cell = (value: unknown, width: number) => `"${values(value).padEnd(width).replaceAll('"', '""')}"`;
  const csv = [keys.map((key, index) => cell(key, widths[index])).join(','), ...records.map(record => keys.map((key, index) => cell(record[key], widths[index])).join(','))].join('\r\n');
  const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' })); link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
const reportValue = (value: unknown): string => value == null || value === '' ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value);
const escapeReportHtml = (value: unknown) => reportValue(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const textDownload = (filename: string, content: string, type = 'text/plain') => { const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([content], { type })); link.download = filename; link.click(); URL.revokeObjectURL(link.href) }

export default function MembersPage() {
  const router = useRouter()
  const { user } = useAuth()
  const isSecretaryGeneral = user?.role.toLowerCase().replaceAll('_', ' ').trim() === 'secretary general'
  const isAffiliateSecretary = user?.role.toLowerCase().replaceAll('_', ' ').trim() === 'affiliate secretary'
  const { ip } = useUserIP()
  const [users, setUsers] = useState<AppUser[]>([])
  const [view, setView] = useState<'affiliates' | 'workers'>('affiliates')
  const [affiliates, setAffiliates] = useState<Affiliate[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [registeredMemberCounts, setRegisteredMemberCounts] = useState<Record<string, number>>({})
  const [selectedAffiliate, setSelectedAffiliate] = useState<Affiliate | null>(null)
  const [selectedMember, setSelectedMember] = useState<Member | null>(null)
  const [affiliateAction, setAffiliateAction] = useState<AffiliateAction | null>(null)
  const [editingAffiliate, setEditingAffiliate] = useState<Affiliate | null>(null)
  const [showAffiliateModal, setShowAffiliateModal] = useState(false)
  const [showAddMemberModal, setShowAddMemberModal] = useState(false)
  const [showBulkImport, setShowBulkImport] = useState(false)
  const [showApprovals, setShowApprovals] = useState(false)
  const [statusRequests, setStatusRequests] = useState<any[]>([])
  const [transferRequests, setTransferRequests] = useState<any[]>([])
  const [affiliateLinks, setAffiliateLinks] = useState<any[]>([])
  const [searchTerm, setSearchTerm] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [filterFinancial, setFilterFinancial] = useState('')
  const [filterGender, setFilterGender] = useState('')
  const [affiliateArchiveView, setAffiliateArchiveView] = useState<'active' | 'archived'>('active')
  const [isLoading, setIsLoading] = useState(false)
  const [busyAffiliateId, setBusyAffiliateId] = useState<string | null>(null)
  const [currentPage, setCurrentPage] = useState(1)

  const [roles, setRoles] = useState<Role[]>([])

  const [permissions, setPermissions] = useState<Permission[]>([])
  const perPage = 10

  useEffect(() => {
    if (!user) return;

    let cancelled = false

    const loadRolesAndPermissions = async () => {
      const supabase = getSupabaseBrowserClient()
      if (!supabase) throw new Error('Supabase is not configured.')

      const { data: { session }, error } = await supabase.auth.getSession()
      if (error) throw error
      if (!session) return

      const [loadedRoles, loadedPermissions] = await Promise.all([
        getAllRoles(supabase, session),
        getAllPermissions(supabase, session),
      ])

      if (!cancelled) {
        setRoles(loadedRoles ?? [])
        setPermissions(loadedPermissions ?? [])
      }
    }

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

    void loadRolesAndPermissions().catch((error: unknown) => {
      console.error('Unable to load roles and permissions:', error)
    })
    void loadAllSystemUsers().catch((error: unknown) => {
      console.error('Unable to load roles and permissions:', error)
    })

    return () => {
      cancelled = true
    }
  }, [user]);

  useEffect(() => {
    if (!user) return
    let cancelled = false
    void loadData(cancelled)
    return () => { cancelled = true }
  }, [user?.branchId, user?.role, isSecretaryGeneral])

  useEffect(() => {
    if (!selectedAffiliate) { setAffiliateLinks([]); return }
    void getAffiliateLinks(supabase(), selectedAffiliate.id).then(setAffiliateLinks).catch(error => console.error('Unable to load affiliate links:', error))
  }, [selectedAffiliate?.id])

  const loadData = async (cancelled: boolean) => {
    setIsLoading(true)
    try {
      const supabase = getSupabaseBrowserClient()
      if (!supabase) throw new Error('Supabase is not configured.')
      const [affiliateRows, memberRows, statusRows, transferRows] = await Promise.all([
        getAllAffiliates(supabase), getAllMembers(supabase),
        getAffiliateStatusRequests(supabase, { status: 'Pending' }),
        getMemberTransferRequests(supabase, { status: 'Pending' }),
      ])
      const loadedAffiliates = await Promise.all(affiliateRows.map(async affiliate => {
        const [leadership, documents, status_history] = await Promise.all([
          getAffiliateLeadership(supabase, affiliate.id), getAffiliateDocuments(supabase, affiliate.id),
          getAffiliateStatusHistory(supabase, affiliate.id),
        ])
        return { ...affiliate, leadership, documents, status_history }
      }))
      if (cancelled) return
      setAffiliates(loadedAffiliates as Affiliate[])
      setRegisteredMemberCounts(memberRows.reduce<Record<string, number>>((counts, member) => {
        if (member.affiliate_id) counts[member.affiliate_id] = (counts[member.affiliate_id] ?? 0) + 1
        return counts
      }, {}))
      setMembers(memberRows.filter(member => isSecretaryGeneral || member.branch_id === user?.branchId).map((member: any) => ({ ...member, dob: member.date_of_birth ?? '', jobCategory: member.job_category, subscriptionStatus: member.subscription_status, tucoswaStatus: member.tucoswa_status })) as Member[])
      setStatusRequests(statusRows.map((row: any) => ({ ...row, affiliateId: row.affiliate_id, affiliateName: affiliateRows.find(a => a.id === row.affiliate_id)?.acronym, currentStatus: affiliateRows.find(a => a.id === row.affiliate_id)?.status, requestedStatus: row.requested_status, requestedBy: row.requested_by })))
      setTransferRequests(transferRows.map((row: any) => ({ ...row, memberId: row.member_id, memberName: memberRows.find(m => m.id === row.member_id)?.name, fromAffiliateId: row.from_affiliate_id, toAffiliateId: row.to_affiliate_id, requestedBy: row.requested_by, requestedAt: row.requested_at })))
    } catch (error) { console.error('Unable to load members and affiliates:', error) }
    finally { if (!cancelled) setIsLoading(false) }
  }

  if (canSee(user?.role ?? '', roles.map(role => role.id))) return (
    <div className="p-6">
      <Card>
        <CardContent className="pt-6">
          <p className="text-muted-foreground">Only Secretary General and Branch Admins can manage affiliates and members.</p>
        </CardContent>
      </Card>
    </div>
  )

  const filteredAffiliates = useMemo(() =>
    affiliates.filter(affiliate => {
      const query = searchTerm.toLowerCase();
      return affiliate.active === (affiliateArchiveView === 'active') && (
        !query || affiliate.official_name.toLowerCase().includes(query)
        || affiliate.acronym.toLowerCase().includes(query)
        || affiliate.affiliate_id.toLowerCase().includes(query)
        || affiliate.sectors.some(sector => sector.toLowerCase().includes(query)))
        && (!filterStatus || affiliate.status === filterStatus)
        && (!filterFinancial || affiliate.financial_standing === filterFinancial)
    }),
    [affiliates, searchTerm, filterStatus, filterFinancial, affiliateArchiveView]
  )

  const filteredMembers = useMemo(() => members.filter(member => {
    const query = searchTerm.toLowerCase();
    return (
      !query || member.name.toLowerCase().includes(query)
      || member.member_id.toLowerCase().includes(query)
      || member.phone.includes(searchTerm))
      && (!filterGender || member.gender === filterGender)
  }
  ), [members, searchTerm, filterGender])
  const pagedAffiliates = filteredAffiliates.slice((currentPage - 1) * perPage, currentPage * perPage)
  const pagedMembers = filteredMembers.slice((currentPage - 1) * perPage, currentPage * perPage)
  const totalPages = Math.ceil((view === 'affiliates' ? filteredAffiliates.length : filteredMembers.length) / perPage)
  const activeAffiliates = affiliates.filter(affiliate => affiliate.active)
  const totalMembers = activeAffiliates.reduce((total, affiliate) => total + (registeredMemberCounts[affiliate.id] ?? 0), 0)
  const goodStanding = activeAffiliates.filter(affiliate => affiliate.financial_standing === 'Good standing').length

  const supabase = () => {
    const client = getSupabaseBrowserClient()
    if (!client) throw new Error('Supabase is not configured.')
    return client
  }
  const persistAffiliates = (next: Affiliate[]) => setAffiliates(next)
  const persistMembers = (next: Member[]) => setMembers(next.filter(member => isSecretaryGeneral || member.branch_id === user?.branchId))

  const handleAffiliateSubmit = async (draft: AffiliateDraft) => {
    setIsLoading(true);
    try {
      const { documentFiles = [], ...data } = draft;
      const existing = editingAffiliate;
      const client = supabase()
      const payload: any = {
        affiliate_id: data.affiliate_id, official_name: data.official_name, acronym: data.acronym,
        registration_number: data.registration_number || null, affiliation_date: data.affiliation_date,
        founding_date: data.founding_date || null, physical_address: data.physical_address,
        postal_address: data.postal_address || null, phone_numbers: data.phone_numbers,
        email: data.email || null, website: data.website || null, social_media: data.social_media || null,
        correspondence_contact: data.correspondence_contact,
        last_congress_date: data.last_congress_date || null,
        constitution_version: data.constitution_version || null, executive_committee_size: data.executive_committee_size,
        declared_membership: data.declared_membership, paid_up_membership: data.paid_up_membership,
        gender_breakdown: data.gender_breakdown, age_groups: data.age_groups || null, sectors: data.sectors,
        regions: data.regions, shop_stewards: data.shop_stewards, dues_rate: data.dues_rate || null,
        payment_history: data.payment_history || null, financial_standing: data.financial_standing,
        bank_details: data.bank_details || null, status: data.status, notes: data.notes || null, active: true,
        updated_at: new Date().toISOString(),
      }
      console.log("Show Financial standing", payload.financial_standing)
      const saved = existing ?
        await updateAffiliate(client, existing.id, payload)
        : await createAffiliate(client, payload)
      const id = saved.id
      if (!existing || JSON.stringify(existing.leadership) !== JSON.stringify(data.leadership)) {
        if (existing) await Promise.all(existing.leadership.map(item => deleteAffiliateLeadership(client, (item as any).id)))
        await Promise.all(data.leadership.map(item => createAffiliateLeadership(client, { ...item, affiliate_id: id } as any)))
      }
      if (!existing) await createAffiliateStatusHistory(client, { affiliate_id: id, status: data.status, reason: 'Initial affiliate registration', changed_by: user?.name })

      if (documentFiles.length) await Promise.all(documentFiles.map(file => uploadAffiliateDocument(client, id, file)))

      const [leadership, documents, status_history] = await Promise.all([getAffiliateLeadership(client, id), getAffiliateDocuments(client, id), getAffiliateStatusHistory(client, id)])
      const complete = { ...saved, leadership, documents, status_history } as Affiliate
      persistAffiliates(existing ? affiliates.map(item => item.id === id ? complete : item) : [complete, ...affiliates])

      setEditingAffiliate(null);
      setShowAffiliateModal(false);

      if (complete) {
        toast.success(`${draft.acronym} ${existing ? 'updated' : 'created'} successfully.`)
        recordActivityLog('Record', `Recorded Affiliate - ${draft.acronym}`, user?.id, user?.name, ip!)
      }
    } catch (error) {
      console.error('Unable to save affiliate:', error);
      toast.error(error instanceof Error ? error.message : 'Unable to save affiliate.')
    } finally { setIsLoading(false) }
  }

  const requestStatusChange = async (affiliate: Affiliate, requestedStatus: AffiliateStatus) => {
    if (requestedStatus === affiliate.status) return;
    const reason = window.prompt(`Reason for requesting ${requestedStatus} for ${affiliate.acronym}:`);
    if (!reason?.trim()) return;
    try {
      const row = await createAffiliateStatusRequest(supabase(), { affiliate_id: affiliate.id, requested_status: requestedStatus, reason: reason.trim(), requested_by: user?.name, status: 'Pending' } as any)
      setStatusRequests(previous => [...previous, { ...row, affiliateId: affiliate.id, affiliateName: affiliate.acronym, currentStatus: affiliate.status, requestedStatus, requestedBy: user?.name }])
      toast.success('Status change submitted for approval. The current status remains unchanged until approved.')
    } catch (error) { alert(error instanceof Error ? error.message : 'Unable to submit status request.') }
  }

  const decideStatus = async (request: any, decision: 'Approved' | 'Rejected') => {
    try {
      const client = supabase()
      await updateAffiliateStatusRequest(client, request.id, { status: decision, reviewed_by: user?.name, reviewed_at: new Date().toISOString() } as any)
      if (decision === 'Approved') {
        await updateAffiliate(client, request.affiliate_id ?? request.affiliateId, { status: request.requested_status ?? request.requestedStatus, updated_at: new Date().toISOString() } as any)
        await createAffiliateStatusHistory(client, { affiliate_id: request.affiliate_id ?? request.affiliateId, status: request.requested_status ?? request.requestedStatus, reason: request.reason, changed_by: user?.name } as any)
      }
      setStatusRequests(previous => previous.filter(item => item.id !== request.id))
      await reloadAffiliate(request.affiliate_id ?? request.affiliateId)
    } catch (error) { alert(error instanceof Error ? error.message : 'Unable to process status request.') }
  }

  const reloadAffiliate = async (id: string) => {
    const client = supabase()
    const row: any = await getAllAffiliates(client, { id }).then(rows => rows[0])
    if (!row) return
    const [leadership, documents, status_history] = await Promise.all([getAffiliateLeadership(client, id), getAffiliateDocuments(client, id), getAffiliateStatusHistory(client, id)])
    setAffiliates(previous => previous.map(item => item.id === id ? { ...row, leadership, documents, status_history } : item))
  }

  const archiveAffiliate = async (affiliate: Affiliate) => {
    if (!window.confirm(`Archive ${affiliate.official_name}?`)) return
    setBusyAffiliateId(affiliate.id)
    try {
      await updateAffiliate(supabase(), affiliate.id, { active: false, updated_at: new Date().toISOString() } as any)
      setAffiliates(previous => previous.map(item => item.id === affiliate.id ? { ...item, active: false } : item))
      recordActivityLog('Archive', `Archived Affiliate - ${affiliate.official_name}`, user?.id, user?.name, ip!)
      toast.success(`${affiliate.acronym} archived.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to archive affiliate.')
    } finally {
      setBusyAffiliateId(null)
    }
  }

  const restoreAffiliate = async (affiliate: Affiliate) => {
    setBusyAffiliateId(affiliate.id)
    try {
      await updateAffiliate(supabase(), affiliate.id, { active: true, updated_at: new Date().toISOString() } as any)
      setAffiliates(previous => previous.map(item => item.id === affiliate.id ? { ...item, active: true } : item))
      recordActivityLog('Restore', `Restored Affiliate - ${affiliate.official_name}`, user?.id, user?.name, ip!)
      toast.success(`${affiliate.acronym} restored.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to restore affiliate.')
    } finally {
      setBusyAffiliateId(null)
    }
  }

  const exportAffiliates = () => {
    csvDownload('ZATUC-membership-register.csv', [
      ...affiliates.map(item => ({ RecordType: 'Affiliate', ...item } as unknown as Record<string, unknown>)),
      ...members.map(item => ({ RecordType: 'Member', AffiliateName: affiliates.find(affiliate => affiliate.id === item.affiliate_id)?.official_name || 'Unlinked', ...item } as unknown as Record<string, unknown>)),
    ])
  }

  const printReport = () => {
    const active = affiliates.filter(item => item.active);
    const activeMembers = members.filter(item => (item.tucoswa_status || 'Active') === 'Active');
    const financialCount = (standing: string) => affiliates.filter(item => item.financial_standing === standing).length;
    const subscriptionCount = (status: string) => members.filter(item => (item.subscription_status || 'Not recorded') === status).length;
    const affiliateRows = affiliates.map(item => `<tr><td><strong>${escapeReportHtml(item.official_name)}</strong><small>${escapeReportHtml(item.acronym)} · ${escapeReportHtml(item.affiliate_id)}</small></td><td>${escapeReportHtml([item.physical_address, ...(item.regions || [])].filter(Boolean).join(', ') || item.postal_address || '—')}</td><td>${registeredMemberCounts[item.id] ?? 0}</td><td>${escapeReportHtml(item.financial_standing)}</td><td>${escapeReportHtml(item.status)}</td><td>${item.active ? 'Active' : 'Archived'}</td></tr>`).join('');
    const memberRows = members.map(member => `<tr><td><strong>${escapeReportHtml(member.name)}</strong><small>${escapeReportHtml(member.member_id)}</small></td><td>${escapeReportHtml(affiliates.find(item => item.id === member.affiliate_id)?.acronym || 'Unlinked')}</td><td>${escapeReportHtml(member.gender)} · ${escapeReportHtml(member.dob || 'DOB not recorded')}</td><td>${escapeReportHtml(member.workplace)} · ${escapeReportHtml(member.job_category || 'Category not recorded')}</td><td>${escapeReportHtml(member.join_date ? new Date(member.join_date).toLocaleDateString() : 'Not recorded')}</td><td>${escapeReportHtml(member.tucoswa_status || 'Active')}</td><td>${escapeReportHtml(member.subscription_status || 'Not recorded')}</td></tr>`).join('');
    const comparisonRows = affiliates.map(item => {
      const count = registeredMemberCounts[item.id] ?? 0;
      const pct = members.length ? Math.round(count / Math.max(1, ...affiliates.map(a => registeredMemberCounts[a.id] ?? 0)) * 100) : 0;
      return `<tr><td>${escapeReportHtml(item.acronym)}</td><td><div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div></td><td>${count}</td></tr>`;
    }).join('');
    const reportWindow = window.open('', '_blank');
    if (!reportWindow) {
      toast.error('Allow pop-ups to open the printable report.');
      return;
    }
    reportWindow.document.write(
      `<!doctype html>
      <html>
      <head>
      <meta charset="utf-8">
      <title>ZATUC Membership Report</title>
      <style>
      *{box-sizing:border-box}
      body{font-family:Arial,Helvetica,sans-serif;color:#152b25;margin:0;background:#eef3f1}
      main{max-width:1200px;margin:32px auto;background:white;padding:42px}
      header{background:#123d32;color:white;padding:30px 34px;border-radius:14px}
      header .eyebrow{color:#a8d5be;text-transform:uppercase;letter-spacing:.14em;font-size:11px;font-weight:bold}
      h1{margin:9px 0;font-size:28px}
      header p{margin:0;color:#d4e6dd}
      .summary{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:22px 0 32px}
      .metric{padding:17px;border:1px solid #dce8e2;border-radius:10px;background:#f6faf8}
      .metric b{display:block;font-size:24px;color:#17604c}
      .metric span{font-size:11px;color:#52665e}
      h2{font-size:19px;margin:30px 0 14px;border-bottom:2px solid #dce8e2;padding-bottom:8px}
      table{width:100%;border-collapse:collapse;font-size:10px;table-layout:auto;margin:12px 0 22px}
      th,td{border:1px solid #e1e8e4;padding:7px 8px;text-align:left;vertical-align:top;overflow-wrap:anywhere}
      thead th{background:#174b3c;color:white;font-weight:bold}
      tbody th{background:#f5f8f6;color:#43564e}
      td small{display:block;color:#60736b;margin-top:3px}
      .bar-track{height:12px;background:#e7f1ec;border-radius:8px;min-width:100px}
      .bar-fill{height:12px;background:#168264;border-radius:8px}
      .toolbar{position:fixed;right:20px;top:18px;background:#17604c;color:white;border:0;border-radius:8px;padding:11px 16px;font-weight:bold;cursor:pointer}
      @page{size:landscape;margin:14mm}
      @media print{body{background:white}
      main{max-width:none;margin:0;padding:0}
      .toolbar{display:none}tr{break-inside:avoid}
      thead{display:table-header-group}
      }
    </style>
    </head><body><button class="toolbar" onclick="window.print()">Print / Save as PDF</button><main><header><div class="eyebrow">ZATUC · Membership administration</div><h1>Affiliates & Members Report</h1><p>Generated ${escapeReportHtml(new Date().toLocaleString())} · Complete register</p></header><div class="summary"><div class="metric"><b>${affiliates.length}</b><span>Total affiliates</span></div><div class="metric"><b>${active.length}</b><span>Active affiliates</span></div><div class="metric"><b>${members.length}</b><span>Total members</span></div><div class="metric"><b>${activeMembers.length}</b><span>Active members</span></div></div><h2>Member count by affiliate</h2><table><thead><tr><th>Affiliate</th><th>Relative member count</th><th>Members</th></tr></thead><tbody>${comparisonRows || '<tr><td colspan="3">No affiliates recorded.</td></tr>'}</tbody></table><h2>Affiliate register</h2><table><thead><tr><th>Affiliate</th><th>Location</th><th>Members</th><th>Financial standing</th><th>Affiliate status</th><th>Record status</th></tr></thead><tbody>${affiliateRows || '<tr><td colspan="6">No affiliates recorded.</td></tr>'}</tbody></table><h2>Member register</h2><table><thead><tr><th>Member</th><th>Affiliate</th><th>Demographics</th><th>Workplace / category</th><th>Joined</th><th>Member status</th><th>Subscription status</th></tr></thead><tbody>${memberRows || '<tr><td colspan="7">No members recorded.</td></tr>'}</tbody></table><h2>Status overview</h2><table><tbody><tr><th>Affiliate financial standing</th><td>Good standing: ${financialCount('Good standing')}</td><td>Arrears: ${financialCount('Arrears')}</td><td>Suspended: ${financialCount('Suspended')}</td></tr><tr><th>Member subscription status</th><td>Paid: ${subscriptionCount('Paid')}</td><td>Pending: ${subscriptionCount('Pending')}</td><td>In arrears: ${subscriptionCount('In arrears')}</td><td>Not recorded: ${subscriptionCount('Not recorded')}</td></tr></tbody></table></main><script>window.onload=()=>setTimeout(()=>window.print(),350)</script></body></html>`);
    reportWindow.document.close();
  }

  const generateReport = async (affiliate: Affiliate, reportType: string) => {
    const [payments, links] = await Promise.all([getAffiliatePayments(supabase(), affiliate.id), getAffiliateLinks(supabase(), affiliate.id)])
    const report = [
      `ZATUC ${reportType}`,
      `Generated: ${new Date().toLocaleString()}`, '',
      `Affiliate: ${affiliate.official_name} (${affiliate.acronym})`,
      `Affiliate ID: ${affiliate.affiliate_id}`,
      `Status: ${affiliate.status}`,
      `Financial standing: ${affiliate.financial_standing}`,
      `Declared membership: ${affiliate.declared_membership}`,
      `Paid-up membership: ${affiliate.paid_up_membership}`,
      `Women / men / other: ${affiliate.gender_breakdown.female} / ${affiliate.gender_breakdown.male} / ${affiliate.gender_breakdown.other}`,
      `Sectors: ${affiliate.sectors.join(', ')}`,
      `Regions: ${affiliate.regions.join(', ')}`,
      `Shop stewards: ${affiliate.shop_stewards}`,
      `Payments recorded: ${payments.length}`,
      `Linked records: ${links.length}`, '',
      'Notes:', affiliate.notes || 'None'].join('\n');
    textDownload(`${affiliate.acronym.toLowerCase()}-${reportType.toLowerCase().replaceAll(' ', '-')}.txt`, report)
  }

  const invoice = async (affiliate: Affiliate) => {
    const payments = await getAffiliatePayments(supabase(), affiliate.id);
    const monthlyRate = Number.parseFloat((affiliate.dues_rate || '').replace(/[^0-9.]/g, '')) || 0;
    const estimatedArrears = Math.max(0, affiliate.declared_membership - affiliate.paid_up_membership) * monthlyRate;
    textDownload(`${affiliate.acronym.toLowerCase()}-invoice.txt`, `ZATUC AFFILIATION INVOICE\n${affiliate.official_name}\nIssued: ${new Date().toLocaleDateString()}\nDeclared membership: ${affiliate.declared_membership}\nDues rate: ${affiliate.dues_rate || 'Not recorded'}\nPayments recorded: ${payments.length}\nEstimated arrears: E${estimatedArrears.toFixed(2)}\nNote: Estimate is based on the declared/paid-up membership gap; finance should verify before issuing.`)
  }
  const certificate = (affiliate: Affiliate) => textDownload(`${affiliate.acronym.toLowerCase()}-good-standing.txt`, `ZATUC GOOD-STANDING CERTIFICATE\n\nThis certifies that ${affiliate.official_name} (${affiliate.acronym}) is recorded as ${affiliate.financial_standing} as of ${new Date().toLocaleDateString()}.\n\nSecretary General: ${user?.name || 'ZATUC office'}`)

  const handleAffiliateAction = async (payload: Record<string, string>) => {
    if (!selectedAffiliate || !affiliateAction) return;
    const { data: { session }, error } = await supabase().auth.getSession()
    if (error) throw error
    if (!session) return

    const now = new Date();
    try {
      if (affiliateAction === 'payment') {
        if (!payload.file || typeof payload.file !== 'string' || !payload.file.startsWith('data:')) {
          toast.error('Missing payment receipt file.');
          setIsLoading(false);
          return;
        }
        const fileToUpload = dataURLtoFile(payload.file, payload.fileName || `payment_receipt_${Date.now()}.png`);
        const payProof = await uploadAffiliatePaymentReceipt(supabase(), selectedAffiliate.id, fileToUpload)
        await createAffiliatePayment(supabase(), {
          affiliate_id: selectedAffiliate.id,
          amount: Number(payload.amount),
          payment_date: new Date(payload.period) || null,
          reference: payload.reference || null,
          receipt_path: payProof,
          notes: payload.fileName ? `Receipt: ${payload.fileName}` : null,
          recorded_by: user?.name
        } as any)
        await updateAffiliate(supabase(), selectedAffiliate.id, { payment_history: `${selectedAffiliate.payment_history || ''} ${payload.period}: E${payload.amount} (${payload.reference || 'no reference'}).`, financial_standing: 'Good standing', updated_at: new Date() })
        await reloadAffiliate(selectedAffiliate.id)
        toast.success('Payment recorded and financial standing updated.')
        recordActivityLog('Record', `Payment recorded & update standing balance`, user?.id, user?.name, ip!)
      } else if (affiliateAction === 'document') {
        if (!payload.file || typeof payload.file !== 'string' || !payload.file.startsWith('data:')) {
          toast.error('Missing doc file.'); setIsLoading(false);
          return;
        }
        const fileToUpload = dataURLtoFile(payload.file, payload.fileName || `file_${Date.now()}.png`);
        const docUrl = await uploadGeneralDocument(supabase(), "affiliate-files", fileToUpload)

        const document: AffiliateDocument = {
          id: `doc_${Date.now()}`,
          name: payload.name || payload.fileName || 'Untitled document',
          category: payload.category as AffiliateDocument['category'],
          version: payload.version,
          url: docUrl,
          uploaded_at: now,
        }
        const saved = await createAffiliateDocument(supabase(), {
          ...document,
          affiliate_id: selectedAffiliate.id
        } as any)
        setAffiliates(previous => previous.map(item => item.id === selectedAffiliate.id ? { ...item, documents: [...item.documents, saved as AffiliateDocument] } : item))
      } else if (affiliateAction === 'notify') {
        await createAffiliateNotification(supabase(), { affiliate_id: selectedAffiliate.id, subject: payload.subject, message: payload.message, status: 'Queued', queued_by: user?.name } as any)
        toast.success('Notification queued for delivery.')
      } else if (affiliateAction === 'link') {
        let updatedUser;
        await createAffiliateLink(supabase(),
          {
            affiliate_id: selectedAffiliate.id,
            link_type: payload.linkType,
            target_id: payload.targetId,
            relation: payload.relation,
            linked_by: user?.name
          } as any)

        if (payload.linkType.toLowerCase() === "Admin".toLowerCase()) {
          updatedUser = await updateUserAccount(supabase(), session, {
            user_id: payload.targetId,
            affiliate_id: selectedAffiliate.id
          })
        }
        updatedUser ? toast.success(`${users.find(u => u.id === payload.targetId)?.full_name} linked as Admin to affiliate.`) : toast.success('Record linked to affiliate.')
      } else if (affiliateAction === 'report') generateReport(selectedAffiliate, payload.reportType);
    } catch (error) {
      console.error(error)
    } finally {
      await loadData(false)
    }

    setAffiliateAction(null)
    await reloadAffiliate(selectedAffiliate.id)
  }

  const documentAction = async (_action: 'archive', document: AffiliateDocument) => {
    if (!selectedAffiliate) return
    const archivedAt = new Date().toISOString()
    await updateAffiliateDocument(supabase(), document.id, {
      archived_at: archivedAt,
      archived_by: user?.name,
    } as any)
    setAffiliates(previous => previous.map(item => item.id === selectedAffiliate.id
      ? { ...item, documents: item.documents.map(doc => doc.id === document.id ? { ...doc, archived_at: archivedAt } : doc) }
      : item))
  }

  const unlinkRecord = async (link: any) => {
    const { data: { session }, error } = await supabase().auth.getSession()
    try {
      if (link.link_type.toLowerCase() === "admin".toLowerCase()) {
        const updatedUser = await updateUserAccount(supabase(), session, {
          user_id: link.target_id,
          affiliate_id: "Null"
        })
      }
      await deleteAffiliateLink(supabase(), link.id)
      toast.success('Record unlinked from affiliate.')

      recordActivityLog('Unlink', `Unlinked record - ${link?.link_type}`, user?.id, user?.name, ip!)
    } catch (err) {
      toast.error(`Failed to unlink record: ${err}`)
    }
  }

  const requestTransfer = async (member: Member, affiliateId: string, reason: string) => {
    try {
      const row = await createMemberTransferRequest(supabase(), { member_id: member.id, from_branch_id: member.branch_id ?? null, from_affiliate_id: member.affiliate_id ?? null, to_affiliate_id: affiliateId, reason, requested_by: user?.name, status: 'Pending' } as any)
      setTransferRequests(previous => [...previous, { ...row, memberId: member.id, memberName: member.name, fromAffiliateId: member.affiliate_id, toAffiliateId: affiliateId }])
      alert('Transfer submitted for approval.')
    } catch (error) { alert(error instanceof Error ? error.message : 'Unable to request transfer.') }

    recordActivityLog('Transfer', `Tranfered member - ${member.name}`, user?.id, user?.name, ip!)
  }

  const decideTransfer = async (request: any, decision: 'Approved' | 'Rejected') => {
    if (!isSecretaryGeneral) return
    try {
      const client = supabase()
      if (decision === 'Approved') {
        await approveMemberTransfer(client, request.id, user?.name || 'ZATUC office')
        recordActivityLog('Approved', 'Approved member transfer', user?.id, user?.name, ip!)
      } else await rejectMemberTransfer(client, request.id, user?.name || 'ZATUC office')
      setTransferRequests(previous => previous.filter(item => item.id !== request.id))
      const freshMembers = await getAllMembers(client)
      setRegisteredMemberCounts(freshMembers.reduce<Record<string, number>>((counts, member) => {
        if (member.affiliate_id) counts[member.affiliate_id] = (counts[member.affiliate_id] ?? 0) + 1
        return counts
      }, {}))
      persistMembers(freshMembers)
    } catch (error) { alert(error instanceof Error ? error.message : 'Unable to process transfer.') }
  }

  const saveMember = async (member: Member) => {
    setIsLoading(true)
    try {
      const saved = await updateMember(supabase(), member.id, {
        name: member.name, email: member.email, phone: member.phone,
        date_of_birth: member.dob, workplace: member.workplace,
        job_category: member.job_category, gender: member.gender,
        address: member.address, subscription_status: member.subscription_status,
        tucoswa_status: member.tucoswa_status
      } as any)
      persistMembers(members.map(item => item.id === saved.id ? { ...item, ...member } : item))

      toast.success(`Member ${saved.name} updated successfully.`)
      recordActivityLog('Add', `Added member`, user?.id, user?.name, ip!)
    } catch (error) {
      console.error(error)
      toast.error(`Failed to add member: ${error}`)
    } finally {
      setIsLoading(false)
    }
  }

  const credential = (member: Member, kind: 'card' | 'certificate') => {
    const affiliate = affiliates.find(item => item.id === member.affiliate_id);
    textDownload(
      `${member.member_id}-${kind}.txt`,
      `ZATUC ${kind.toUpperCase()}\n\n
      Member: ${member.name}\nMember ID: ${member.member_id}\n
      Affiliate: ${affiliate?.official_name || 'Unlinked'}\n
      Workplace: ${member.workplace}\n
      Status: ${member.tucoswa_status || 'Active'}\n
      Issued: ${new Date().toLocaleDateString()}`
    )
  }

  const markMemberDeleted = async (id: string) => {
    await updateMember(supabase(), id, { tucoswa_status: 'Resigned' } as any)
    persistMembers(members.map(item => item.id === id ? { ...item, tucoswa_status: 'Resigned' } : item))

    recordActivityLog('Mark as Deleted', `Marked member as deleted`, user?.id, user?.name, ip!)
  }

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <div className="flex items-center gap-3">
            <Building2 className="h-8 w-8 text-primary" />
            <h1 className="text-3xl font-bold text-foreground">Membership & Affiliates</h1>
          </div>
          <p className="mt-1 text-muted-foreground">Affiliates are the primary entity. Workers, branches, shop stewards, employers, finance, documents, and notices can be linked and audited from here.</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={exportAffiliates} className="gap-2">
            <Download className="h-4 w-4" />Export all
          </Button>
          <Button variant="outline" onClick={printReport} className="gap-2">
            <Printer className="h-4 w-4" />Print
          </Button>
          {isSecretaryGeneral && <Button variant={statusRequests.length + transferRequests.length ? 'default' : 'outline'} onClick={() => setShowApprovals(true)} className="gap-2">
            <ShieldCheck className="h-4 w-4" />Request ({statusRequests.length + transferRequests.length})
          </Button>}
          {view === 'workers' ? <>
            <Button variant="outline" onClick={() => setShowBulkImport(true)} className="gap-2">
              <Upload className="h-4 w-4" />Bulk import
            </Button>
            <Button onClick={() => setShowAddMemberModal(true)} className="gap-2">
              <Plus className="h-4 w-4" />Add member
            </Button>
          </>
            :
            <Button onClick={() => { setEditingAffiliate(null); setShowAffiliateModal(true) }} className="gap-2">
              <Plus className="h-4 w-4" />Register affiliate</Button>
          }
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="pt-5">
            <p className="text-sm text-muted-foreground">Active affiliates</p>
            <p className="mt-1 text-3xl font-bold text-primary">{activeAffiliates.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-sm text-muted-foreground">Consolidated Membership</p>
            <p className="mt-1 text-3xl font-bold text-primary">{totalMembers.toLocaleString()}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-sm text-muted-foreground">Good-standing affiliates</p>
            <p className="mt-1 text-3xl font-bold text-emerald-700">{goodStanding}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-sm text-muted-foreground">Pending approvals</p>
            <p className="mt-1 text-3xl font-bold text-primary">{statusRequests.length + transferRequests.length}</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-border">
        <Button variant={view === 'affiliates' ? 'default' : 'ghost'} onClick={() => { setView('affiliates'); setSearchTerm(''); setCurrentPage(1) }} className="gap-2">
          <Building2 className="h-4 w-4" />Affiliate registra</Button>
        <Button variant={view === 'workers' ? 'default' : 'ghost'} onClick={() => { setView('workers'); setSearchTerm(''); setCurrentPage(1) }} className="gap-2">
          <UsersRound className="h-4 w-4" />Individual members
        </Button>
      </div>
      <div className="flex flex-col gap-3 md:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9 h-10" placeholder={view === 'affiliates' ? 'Search by affiliate, acronym, ID, or sector...' : 'Search by worker name, ID, or phone...'} value={searchTerm} onChange={event => { setSearchTerm(event.target.value); setCurrentPage(1) }} />
        </div>
        {view === 'affiliates' ? <>
          <select
            aria-label="Affiliate archive filter"
            value={affiliateArchiveView}
            onChange={event => { setAffiliateArchiveView(event.target.value as 'active' | 'archived'); setCurrentPage(1) }}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
            <option value="active">Active affiliates</option>
            <option value="archived">Archived affiliates</option>
          </select>
          <select value={filterStatus} onChange={event =>
            setFilterStatus(event.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
            <option value="">All statuses</option>
            <option>Active</option>
            <option>Provisional</option>
            <option>Suspended</option>
            <option>Expelled</option>
            <option>Withdrawn</option>
          </select>

          <select value={filterFinancial}
            onChange={event => setFilterFinancial(event.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
            <option value="">All financial standing</option>
            <option>Good standing</option>
            <option>Arrears</option>
            <option>Suspended</option>
          </select>
        </>
          :
          <select value={filterGender} onChange={event => setFilterGender(event.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
            <option value="">All genders</option>
            <option>Male</option>
            <option>Female</option>
            <option>Other</option>
          </select>
        }
      </div>

      {view === 'affiliates' ? (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Affiliate</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Registered members</TableHead>
                <TableHead>Financial</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {pagedAffiliates.map(affiliate =>
                <TableRow key={affiliate.id} className={affiliate.active ? 'cursor-pointer' : ''} onClick={() => affiliate.active && router.push(`/affiliate/${affiliate.id}`)}>
                  <TableCell>
                    <div className="font-semibold">{affiliate.acronym}</div>
                    <div className="text-xs text-muted-foreground">{affiliate.official_name}</div>
                    <div className="mt-1 text-xs text-muted-foreground">{affiliate.affiliate_id} · {affiliate.sectors.join(', ') || 'No sectors'}</div>
                  </TableCell>

                  <TableCell>
                    <Badge className={statusStyles[affiliate.status]}>{affiliate.status}</Badge>
                  </TableCell>

                  <TableCell>
                    <div className="font-medium">
                      {(registeredMemberCounts[affiliate.id] ?? 0).toLocaleString()}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {affiliate.paid_up_membership.toLocaleString()} paid-up · {affiliate.shop_stewards} stewards
                    </div>
                  </TableCell>

                  <TableCell>
                    <Badge className={financialStyles[affiliate.financial_standing]}>{affiliate.financial_standing}</Badge>
                    <div className="mt-1 text-xs text-muted-foreground">{affiliate.documents.length} documents</div>
                  </TableCell>

                  <TableCell>
                    <div className="flex flex-wrap justify-end gap-1" onClick={event => event.stopPropagation()}>
                      {affiliate.active ? <>
                        <Button variant="ghost" size="sm" title="Edit affiliate" onClick={() => { setEditingAffiliate(affiliate); setShowAffiliateModal(true) }}>
                          <FilePenLine className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="sm" title="Record payment" onClick={() => { setSelectedAffiliate(affiliate); setAffiliateAction('payment') }}><CreditCard className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="sm" title="Documents" onClick={() => { setSelectedAffiliate(affiliate); setAffiliateAction('document') }}><FileText className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="sm" title="Link records" onClick={() => { setSelectedAffiliate(affiliate); setAffiliateAction('link') }}><Link2 className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="sm" title="Queue notification" onClick={() => { setSelectedAffiliate(affiliate); setAffiliateAction('notify') }}><Bell className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="sm" title="Generate report" onClick={() => { setSelectedAffiliate(affiliate); setAffiliateAction('report') }}><BarChart3 className="h-4 w-4" /></Button>

                        <select aria-label={`Request status change for ${affiliate.acronym}`}
                          value={affiliate.status}
                          onChange={event => requestStatusChange(affiliate, event.target.value as AffiliateStatus)}
                          className="h-8 rounded-md border border-border bg-background px-1 text-xs">
                          <option>Active</option>
                          <option>Provisional</option>
                          <option>Suspended</option>
                          <option>Expelled</option>
                          <option>Withdrawn</option>
                        </select>
                        <Button variant="ghost" size="sm" title="Generate invoice" onClick={() => invoice(affiliate)}><ReceiptCent className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="sm" title="Good-standing certificate" onClick={() => certificate(affiliate)}><Award className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="sm" title="Archive affiliate" onClick={() => void archiveAffiliate(affiliate)} className="text-muted-foreground" disabled={busyAffiliateId !== null}>
                          {busyAffiliateId === affiliate.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Archive className="h-4 w-4" />}
                        </Button>
                      </> : (
                        <Button variant="outline" size="sm" title="Restore affiliate" onClick={() => void restoreAffiliate(affiliate)} disabled={busyAffiliateId !== null}>
                          {busyAffiliateId === affiliate.id ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <ArchiveRestore className="mr-1 h-4 w-4" />}
                          Restore
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          {isLoading ? (
            <Card>
              <CardContent className="flex flex-wrap items-center justify-center py-10 text-center text-muted-foreground">
                <Spinner className='h-4 w-4' />&nbsp;Loading...</CardContent>
            </Card>
          ) :
            (!isLoading && pagedAffiliates.length === 0) && (
              <Card>
                <CardContent className="py-10 text-center text-muted-foreground">No affiliate records match these filters.</CardContent>
              </Card>
            )}
        </div>
      )
        :
        (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member ID</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Affiliate</TableHead>
                  <TableHead>Workplace / job</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">{isAffiliateSecretary ? 'Actions' : ''}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagedMembers.map(member => {
                  const affiliate = affiliates.find(item => item.id === member.affiliate_id);
                  return (
                    <TableRow key={member.id}>
                      <TableCell className="font-medium">{member.member_id?.toUpperCase()}</TableCell>
                      <TableCell>
                        <Link href={`/affiliate/members/${member.id}`} className="font-medium text-primary underline-offset-4 hover:underline">{member.name}</Link>
                        <div className="text-xs text-muted-foreground">{member.phone}</div>
                      </TableCell>
                      <TableCell>{affiliate?.acronym || 'Unlinked'}</TableCell>
                      <TableCell>
                        <div>{member.workplace}</div>
                        <div className="text-xs text-muted-foreground">{member.job_category || '—'}</div>
                      </TableCell>
                      <TableCell>
                        <div>{member.tucoswa_status || 'Active'}</div>
                        <div className="text-xs text-muted-foreground">{member.subscription_status || 'Subscription not recorded'}</div>
                      </TableCell>
                      <TableCell className="text-right">
                        {isAffiliateSecretary && <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="sm" title="Update worker" onClick={() => setSelectedMember(member)}>
                            <FilePenLine className="h-4 w-4" />
                          </Button>
                          {/* <Button variant="ghost" size="sm" title="Membership card" onClick={() => credential(member, 'card')}> */}
                          <Button variant="ghost" size="sm" title="Membership card" onClick={() => printMemberCard(member, affiliate)}>
                            <IdCard className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="sm" title="Mark resigned / deceased / transferred"
                            onClick={() => {
                              const next = window.prompt('Enter new status: Active, Resigned, Deceased, or Transferred',
                                member.tucoswa_status || 'Active');
                              if (next && ['Active', 'Resigned', 'Deceased', 'Transferred'].includes(next)) saveMember({ ...member, tucoswa_status: next as Member['tucoswa_status'] })
                            }}>
                            <ShieldCheck className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="sm" title="Soft-delete worker record"
                            onClick={() => markMemberDeleted(member.id)}
                            className="text-destructive">
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>

            {pagedMembers.length === 0 && <Card>
              <CardContent className="py-10 text-center text-muted-foreground">No worker records match these filters.</CardContent></Card>
            }
          </div>
        )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 py-4">
          <Button variant="outline" size="sm"
            onClick={() => setCurrentPage(page => Math.max(1, page - 1))}
            disabled={currentPage === 1}>Previous</Button>
          <span className="text-sm text-muted-foreground">Page {currentPage} of {totalPages}</span>
          <Button variant="outline" size="sm" onClick={() => setCurrentPage(page => Math.min(totalPages, page + 1))} disabled={currentPage === totalPages}>Next</Button>
        </div>
      )}

      <RegisterAffiliateModal open={showAffiliateModal}
        onOpenChange={open => {
          setShowAffiliateModal(open);
          if (!open) setEditingAffiliate(null)
        }}
        initialAffiliate={editingAffiliate}
        onSubmit={handleAffiliateSubmit}
        isLoading={isLoading}
      />

      <AffiliateActionsModal open={Boolean(affiliateAction)}
        action={affiliateAction} affiliate={selectedAffiliate}
        affiliates={affiliates} links={affiliateLinks}
        users={users}
        onOpenChange={open => {
          if (!open) { setAffiliateAction(null); setSelectedAffiliate(null) }
        }}
        onSubmit={handleAffiliateAction}
        onDocumentAction={documentAction}
        onLinkAction={(_, link) => unlinkRecord(link)}
      />

      <MemberRecordModal open={Boolean(selectedMember)}
        member={selectedMember}
        affiliates={affiliates}
        onOpenChange={open => { if (!open) setSelectedMember(null) }}
        onSave={saveMember}
        onTransfer={requestTransfer}
        onCredential={credential}
      />

      <AddMemberModal open={showAddMemberModal}
        onOpenChange={setShowAddMemberModal}
        onSubmit={async (member: any) => {
          setIsLoading(true);
          try {
            const created = await createMember(supabase(), {
              member_id: `ZATUC-M-${crypto.randomUUID().slice(0, 4)}`,
              name: member.name,
              email: member.email,
              phone: member.phone,
              gender: member.gender,
              date_of_birth: member.dob,
              workplace: member.workplace,
              branch_id: member.branch_id || user?.branchId || null,
              address: member.address,
              next_of_kin: member.next_of_kin,
              next_of_kin_phone: member.next_of_kin_phone,
              tucoswa_status: 'Active',
              join_date: new Date().toISOString().slice(0, 10)
            } as any)
            persistMembers([created, ...members]);
            setShowAddMemberModal(false)
          } catch (error) { alert(error instanceof Error ? error.message : 'Unable to add member.') }
          finally { setIsLoading(false) }
        }}
        isLoading={isLoading}
        branchId={user?.branchId || 'branch_main'}
      />

      <BulkImportModal open={showBulkImport}
        onOpenChange={setShowBulkImport}
        onSubmit={
          async newMembers => {
            setIsLoading(true);
            try {
              const created = await Promise.all(newMembers.map(member =>
                createMember(supabase(), {
                  member_id: member.member_id ?? (member as any).memberId,
                  name: member.name,
                  email: member.email || '',
                  phone: member.phone || '',
                  gender: member.gender || 'Other',
                  date_of_birth: (member as any).dob ?? null,
                  workplace: member.workplace || '',
                  branch_id: member.branch_id || null,
                  address: member.address || '',
                  next_of_kin: member.next_of_kin || (member as any).nextOfKin || '',
                  next_of_kin_phone: member.next_of_kin_phone || '',
                  tucoswa_status: 'Active'
                } as any)))
              persistMembers([...created, ...members]);
              setShowBulkImport(false)
              toast.success(`Upload was successful. ${created.length} members have been saved in database.`)
            } catch (error) {
              toast.error(`Upload interrupted:${error}`)
              console.log(error)
            }
            finally { await loadData(false); setIsLoading(false) }
          }} isLoading={isLoading} />

      <Dialog open={showApprovals} onOpenChange={setShowApprovals}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Approval workflow</DialogTitle>
            <DialogDescription>Status changes and affiliate transfers remain pending until approved.</DialogDescription>
          </DialogHeader>

          <div className="space-y-5">
            {statusRequests.length > 0 &&
              <section>
                <h3 className="font-semibold">Affiliate status requests</h3>
                <div className="mt-2 space-y-2">
                  {statusRequests.map(request => <div key={request.id} className="rounded-lg border border-border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-medium">{request.affiliateName}: {request.currentStatus} <ArrowRightLeft className="mx-1 inline h-3 w-3" /> {request.requestedStatus}</p>
                        <p className="text-sm text-muted-foreground">{request.reason} · requested by {request.requestedBy}</p>
                      </div>
                      <div className="flex gap-2">
                        <Button size="sm" onClick={() => decideStatus(request, 'Approved')}>
                          <CheckCircle2 className="mr-1 h-4 w-4" />Approve
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => decideStatus(request, 'Rejected')}>
                          <XCircle className="mr-1 h-4 w-4" />Reject
                        </Button>
                      </div>
                    </div>
                  </div>
                  )}
                </div>
              </section>}

            {isSecretaryGeneral && transferRequests.length > 0 && <section>
              <h3 className="font-semibold">Worker transfer requests</h3>
              <div className="mt-2 space-y-2">
                {transferRequests.map(request =>
                  <div key={request.id} className="rounded-lg border border-border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-medium">{request.memberName} · {affiliates.find(item => item.id === request.fromAffiliateId)?.acronym || 'Unlinked'} <ArrowRightLeft className="mx-1 inline h-3 w-3" /> {affiliates.find(item => item.id === request.toAffiliateId)?.acronym || request.toAffiliateId}</p>
                        <p className="text-sm text-muted-foreground">{request.reason} · requested by {request.requestedBy || 'Affiliate Secretary'}{request.requestedAt ? ` · ${new Date(request.requestedAt).toLocaleDateString()}` : ''}</p>
                      </div>
                      <div className="flex gap-2">
                        <Button size="sm" onClick={() => decideTransfer(request, 'Approved')}>Approve</Button>
                        <Button size="sm" variant="outline" onClick={() => decideTransfer(request, 'Rejected')}>Reject</Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </section>}

            {!statusRequests.length && !transferRequests.length && <p className="py-6 text-center text-muted-foreground">No pending approvals.</p>}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
