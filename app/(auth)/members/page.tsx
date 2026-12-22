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
import { canSee, recordActivityLog, formatCurrency } from '@/lib/constants'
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
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { jsPDF } from 'jspdf'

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
const textDownload = (filename: string, content: string, type = 'text/plain') => {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([content], { type }))
  link.download = filename
  link.click()
  URL.revokeObjectURL(link.href)
}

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
  const [filterMemberAffiliate, setFilterMemberAffiliate] = useState('')
  const [filterMemberStatus, setFilterMemberStatus] = useState('')
  const [filterSubscriptionStatus, setFilterSubscriptionStatus] = useState('')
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
      && (!filterMemberAffiliate || member.affiliate_id === filterMemberAffiliate)
      && (!filterMemberStatus || (member.tucoswa_status || 'Active') === filterMemberStatus)
      && (!filterSubscriptionStatus || (member.subscription_status || 'Not recorded') === filterSubscriptionStatus)
  }
  ), [members, searchTerm, filterGender, filterMemberAffiliate, filterMemberStatus, filterSubscriptionStatus])

  const affiliateMemberChartData = useMemo(() => affiliates
    .filter(affiliate => affiliate.active)
    .map(affiliate => ({ name: affiliate.acronym || affiliate.official_name, members: registeredMemberCounts[affiliate.id] ?? 0 }))
    .sort((a, b) => b.members - a.members), [affiliates, registeredMemberCounts])

  const affiliateChartYAxis = useMemo(() => {
    const max = Math.max(1000, Math.ceil(Math.max(0, ...affiliateMemberChartData.map(item => item.members)) / 1000) * 1000)
    return { max, ticks: Array.from({ length: max / 1000 + 1 }, (_, index) => index * 1000) }
  }, [affiliateMemberChartData])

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
    try {
      const [payments, links, allMembers] = await Promise.all([
        getAffiliatePayments(supabase(), affiliate.id),
        getAffiliateLinks(supabase(), affiliate.id),
        getAllMembers(supabase()),
      ])
      const affiliateMembers = allMembers.filter(member => member.affiliate_id === affiliate.id) as any[]
      const registeredCount = affiliateMembers.length
      const totalPayments = payments.reduce((sum: number, payment: any) => sum + (Number(payment.amount) || 0), 0)
      const generatedAt = new Date().toLocaleString('en-GB')
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
      const pageWidth = pdf.internal.pageSize.getWidth()
      const pageHeight = pdf.internal.pageSize.getHeight()
      const margin = 14
      const contentWidth = pageWidth - margin * 2
      const green = '#123d32'
      const lightGreen = '#eaf3ef'
      const muted = '#64748b'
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

      const drawPageHeader = () => {
        pdf.setFillColor(green)
        pdf.rect(0, 0, pageWidth, 40, 'F')
        if (logoDataUrl) {
          try { pdf.addImage(logoDataUrl, 'PNG', margin, 7, 25, 25) } catch { /* Continue without the logo if its format is unsupported. */ }
        }
        pdf.setTextColor('#ffffff')
        pdf.setFont('helvetica', 'bold')
        pdf.setFontSize(15)
        pdf.text('ZATUC | ' + reportType, margin + 32, 17)
        pdf.setFont('helvetica', 'normal')
        pdf.setFontSize(9)
        pdf.text(affiliate.official_name + ' (' + affiliate.acronym + ')', margin + 32, 24)
        pdf.setTextColor('#d8e8e1')
        pdf.text('Generated ' + generatedAt, margin + 32, 31)
        pdf.setTextColor('#111827')
      }

      const addPage = () => {
        pdf.addPage()
        drawPageHeader()
        y = 49
      }

      const ensureSpace = (height: number) => {
        if (y + height > pageHeight - 17) addPage()
      }

      const section = (title: string) => {
        ensureSpace(13)
        pdf.setTextColor(green)
        pdf.setFont('helvetica', 'bold')
        pdf.setFontSize(12)
        pdf.text(title, margin, y)
        pdf.setDrawColor('#cbded4')
        pdf.line(margin, y + 2, pageWidth - margin, y + 2)
        y += 8
        pdf.setTextColor('#111827')
      }

      const metricCards = (items: Array<{ label: string; value: string }>) => {
        const gap = 4
        const width = (contentWidth - gap * (items.length - 1)) / items.length
        items.forEach((item, index) => {
          const x = margin + index * (width + gap)
          pdf.setFillColor(lightGreen)
          pdf.roundedRect(x, y, width, 22, 2, 2, 'F')
          pdf.setTextColor(muted)
          pdf.setFont('helvetica', 'normal')
          pdf.setFontSize(8)
          pdf.text(item.label, x + 3, y + 7)
          pdf.setTextColor(green)
          pdf.setFont('helvetica', 'bold')
          pdf.setFontSize(13)
          pdf.text(item.value, x + 3, y + 16)
        })
        y += 28
        pdf.setTextColor('#111827')
      }

      const drawTable = (headers: string[], rows: string[][], weights?: number[]) => {
        const widths = weights
          ? weights.map(weight => (contentWidth * weight) / weights.reduce((sum, item) => sum + item, 0))
          : headers.map(() => contentWidth / headers.length)
        const drawTableHeader = () => {
          pdf.setFillColor(green)
          pdf.rect(margin, y, contentWidth, 8, 'F')
          pdf.setTextColor('#ffffff')
          pdf.setFont('helvetica', 'bold')
          pdf.setFontSize(8)
          let x = margin
          headers.forEach((header, index) => {
            pdf.text(header, x + 2, y + 5.5)
            x += widths[index]
          })
          y += 8
          pdf.setTextColor('#111827')
        }
        drawTableHeader()
        rows.forEach((row, rowIndex) => {
          const wrapped = row.map((cell, index) => pdf.splitTextToSize(cell || '-', widths[index] - 4) as string[])
          const rowHeight = Math.max(8, ...wrapped.map(lines => lines.length * 4)) + 3
          if (y + rowHeight > pageHeight - 17) {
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
            pdf.setFontSize(8)
            pdf.text(lines, x + 2, y + 5)
            x += widths[index]
          })
          pdf.setDrawColor('#e2e8f0')
          pdf.line(margin, y + rowHeight, pageWidth - margin, y + rowHeight)
          y += rowHeight
        })
        y += 5
      }

      const formatMoney = (value: number) => 'TZS' + value.toLocaleString('en-SZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      const formatDate = (value: unknown) => {
        if (!value) return 'Not recorded'
        const date = new Date(String(value))
        return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString('en-GB')
      }
      const valueOrDash = (value: unknown) => value === null || value === undefined || value === '' ? 'Not recorded' : String(value)

      drawPageHeader()
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(17)
      pdf.setTextColor('#111827')
      pdf.text(reportType, margin, y)
      y += 7
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(9)
      pdf.setTextColor(muted)
      pdf.text('Affiliate ID: ' + affiliate.affiliate_id + '   |   Status: ' + affiliate.status + '   |   Financial standing: ' + affiliate.financial_standing, margin, y)
      y += 9
      pdf.setTextColor('#111827')

      if (reportType === 'Membership statistics') {
        const genderCounts = affiliateMembers.reduce<Record<string, number>>((counts, member) => {
          const gender = valueOrDash(member.gender)
          counts[gender] = (counts[gender] ?? 0) + 1
          return counts
        }, {})
        const activeCount = affiliateMembers.filter(member => (member.tucoswa_status || 'Active') === 'Active').length
        const paidCount = affiliateMembers.filter(member => member.subscription_status === 'Paid').length
        metricCards([
          { label: 'Registered members', value: registeredCount.toLocaleString() },
          { label: 'Active members', value: activeCount.toLocaleString() },
          { label: 'Paid subscriptions', value: paidCount.toLocaleString() },
        ])
        section('Membership overview')
        drawTable(['Measure', 'Value'], [
          ['Declared membership', valueOrDash(affiliate.declared_membership)],
          ['Paid-up membership (affiliate record)', valueOrDash(affiliate.paid_up_membership)],
          ['Registered members (member records)', String(registeredCount)],
          ['Shop stewards', valueOrDash(affiliate.shop_stewards)],
          ['Gender: Female / Male / Other (affiliate record)', `${affiliate.gender_breakdown?.female ?? 0} / ${affiliate.gender_breakdown?.male ?? 0} / ${affiliate.gender_breakdown?.other ?? 0}`],
        ], [1, 1])
        section('Registered member demographics')
        drawTable(['Gender', 'Members'], Object.entries(genderCounts).map(([gender, count]) => [gender, String(count)]), [2, 1])
        section('Member register')
        drawTable(['Member ID', 'Name', 'Gender', 'Workplace', 'Status', 'Subscription'], affiliateMembers.map(member => [
          valueOrDash(member.member_id), valueOrDash(member.name), valueOrDash(member.gender),
          valueOrDash(member.workplace), valueOrDash(member.tucoswa_status || 'Active'), valueOrDash(member.subscription_status),
        ]), [1.1, 1.7, 0.9, 1.5, 1, 1.2])
      } else if (reportType === 'Compliance report') {
        const complianceItems = [
          ['Registration number', affiliate.registration_number],
          ['Constitution version', affiliate.constitution_version],
          ['Last congress date', affiliate.last_congress_date],
          ['Executive committee', affiliate.leadership?.length ? `${affiliate.leadership.length} leadership records` : null],
          ['Official documents', affiliate.documents?.filter(document => !document.archived_at).length ? `${affiliate.documents.filter(document => !document.archived_at).length} active documents` : null],
          ['Physical address', affiliate.physical_address],
          ['Correspondence contact', affiliate.correspondence_contact?.name],
          ['Financial standing', affiliate.financial_standing],
        ]
        const complete = complianceItems.filter(([, value]) => Boolean(value)).length
        metricCards([
          { label: 'Checks with records', value: `${complete}/${complianceItems.length}` },
          { label: 'Active documents', value: String(affiliate.documents?.filter(document => !document.archived_at).length ?? 0) },
          { label: 'Leadership records', value: String(affiliate.leadership?.length ?? 0) },
        ])
        section('Compliance record review')
        drawTable(['Record / check', 'Current record', 'Review'], complianceItems.map(([label, value]) => [
          String(label), valueOrDash(value), value ? 'Recorded' : 'Not recorded',
        ]), [1.5, 2.5, 1])
        section('Official documents')
        drawTable(['Document', 'Category', 'Version', 'Uploaded', 'Status'], (affiliate.documents ?? []).map(document => [
          document.name, document.category, valueOrDash(document.version), formatDate(document.uploaded_at), document.archived_at ? 'Archived' : 'Active',
        ]), [2, 1.2, 1, 1.2, 1])
        section('Leadership register')
        drawTable(['Position', 'Name', 'Email', 'Phone', 'Term'], (affiliate.leadership ?? []).map(person => [
          valueOrDash(person.position), valueOrDash(person.name), valueOrDash(person.email), valueOrDash(person.phone), valueOrDash(person.term_of_office),
        ]), [1.2, 1.5, 1.8, 1.2, 1.2])
      } else if (reportType === 'Affiliation fee statement') {
        const duesRate = Number.parseFloat((affiliate.dues_rate || '').replace(/[^0-9.]/g, '')) || 0
        const estimatedDues = duesRate * registeredCount
        metricCards([
          { label: 'Registered members', value: registeredCount.toLocaleString() },
          { label: 'Recorded payments', value: String(payments.length) },
          { label: 'Payments received', value: formatMoney(totalPayments) },
        ])
        section('Fee summary')
        drawTable(['Description', 'Amount / value'], [
          ['Dues rate (as recorded)', valueOrDash(affiliate.dues_rate)],
          ['Registered members', registeredCount.toLocaleString()],
          ['Estimated dues at recorded rate', formatMoney(estimatedDues)],
          ['Paid-up membership (affiliate record)', valueOrDash(affiliate.paid_up_membership)],
          ['Total payments recorded', formatMoney(totalPayments)],
          ['Financial standing', affiliate.financial_standing],
        ], [2, 1])
        section('Payment transactions')
        drawTable(['Date', 'Amount', 'Reference', 'Notes', 'Recorded by'], payments.map((payment: any) => [
          formatDate(payment.payment_date || payment.transaction_date || payment.recorded_at),
          formatMoney(Number(payment.amount) || 0), valueOrDash(payment.reference),
          valueOrDash(payment.notes), valueOrDash(payment.recorded_by),
        ]), [1, 1, 1.2, 2, 1.2])
        pdf.setFontSize(8)
        pdf.setTextColor(muted)
        pdf.text('Estimated dues are calculated from the registered member count and recorded dues rate; verify the rate basis before issuing a payment demand.', margin, y, { maxWidth: contentWidth })
      } else if (reportType === 'Gender and sector breakdown') {
        const genderCounts = affiliateMembers.reduce<Record<string, number>>((counts, member) => {
          const gender = valueOrDash(member.gender)
          counts[gender] = (counts[gender] ?? 0) + 1
          return counts
        }, {})
        const workplaceCounts = affiliateMembers.reduce<Record<string, number>>((counts, member) => {
          const workplace = valueOrDash(member.workplace)
          counts[workplace] = (counts[workplace] ?? 0) + 1
          return counts
        }, {})
        metricCards([
          { label: 'Registered members', value: registeredCount.toLocaleString() },
          { label: 'Gender categories', value: String(Object.keys(genderCounts).length) },
          { label: 'Recorded sectors', value: String(affiliate.sectors?.length ?? 0) },
        ])
        section('Gender breakdown (registered members)')
        drawTable(['Gender', 'Members', 'Share'], Object.entries(genderCounts).map(([gender, count]) => [
          gender, String(count), registeredCount ? `${((count / registeredCount) * 100).toFixed(1)}%` : '0.0%',
        ]), [2, 1, 1])
        section('Affiliate sector coverage')
        drawTable(['Sector', 'Status'], (affiliate.sectors?.length ? affiliate.sectors : ['No sectors recorded']).map(sector => [sector, affiliate.sectors?.length ? 'Recorded for affiliate' : 'Not recorded']), [3, 1])
        section('Member workplace distribution')
        drawTable(['Workplace', 'Members', 'Share'], Object.entries(workplaceCounts).map(([workplace, count]) => [
          workplace, String(count), registeredCount ? `${((count / registeredCount) * 100).toFixed(1)}%` : '0.0%',
        ]), [3, 1, 1])
      } else {
        throw new Error('Unsupported report type selected.')
      }

      const pageCount = pdf.getNumberOfPages()
      for (let page = 1; page <= pageCount; page += 1) {
        pdf.setPage(page)
        pdf.setDrawColor('#dbe4df')
        pdf.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12)
        pdf.setFont('helvetica', 'normal')
        pdf.setFontSize(8)
        pdf.setTextColor(muted)
        pdf.text('ZATUC | ' + affiliate.acronym + ' | Confidential administrative report', margin, pageHeight - 7)
        pdf.text(`Page ${page} of ${pageCount}`, pageWidth - margin, pageHeight - 7, { align: 'right' })
      }

      const filename = `${(affiliate.acronym || 'affiliate').toLowerCase()}-${reportType.toLowerCase().replaceAll(' ', '-')}.pdf`
      pdf.save(filename)
      toast.success(`${reportType} PDF generated.`)
    } catch (error) {
      console.error('Unable to generate affiliate report:', error)
      toast.error(error instanceof Error ? error.message : 'Unable to generate report PDF.')
    }
  }

  const invoice = async (affiliate: Affiliate) => {
    const payments = await getAffiliatePayments(supabase(), affiliate.id)
    const registeredMembers = registeredMemberCounts[affiliate.id] ?? 0
    const logoUrl = new URL('/zatuc-logo.png', window.location.origin).href

    const monthlyRate = Number.parseFloat((affiliate.dues_rate || '').replace(/[^0-9.]/g, '')) || 0

    const unpaidMembers = Math.max(
      0,
      (affiliate.declared_membership || 0) - (affiliate.paid_up_membership || 0)
    )

    const estimatedArrears = unpaidMembers * monthlyRate
    const totalPayments = payments.reduce(
      (sum: number, p: any) => sum + (Number(p.amount) || 0),
      0
    )

    const invoiceNumber = `INV-${affiliate.acronym?.toUpperCase() || 'ZATUC'}-${Date.now()
      .toString()
      .slice(-6)}`

    const issueDate = new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    })

    const dueDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toLocaleDateString(
      'en-GB',
      {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }
    )

    // Build line items
    const lineItems: { description: string; qty: number; rate: number; amount: number }[] = []

    if (monthlyRate > 0 && unpaidMembers > 0) {
      lineItems.push({
        description: `Affiliation dues – outstanding membership (${unpaidMembers} members)`,
        qty: unpaidMembers,
        rate: monthlyRate,
        amount: estimatedArrears,
      })
    }

    // Optional: include recent payments as reference lines (credit style)
    payments.slice(0, 5).forEach((p: any) => {
      lineItems.push({
        description: `Payment received – ${p.description || p.transaction_date || 'Recorded payment'}`,
        qty: 1,
        rate: -(Number(p.amount) || 0),
        amount: -(Number(p.amount) || 0),
      })
    })

    if (lineItems.length === 0) {
      lineItems.push({
        description: 'Affiliation dues (no outstanding calculated)',
        qty: 1,
        rate: 0,
        amount: 0,
      })
    }

    const subtotal = lineItems.reduce((sum, item) => sum + item.amount, 0)
    const totalDue = Math.max(0, subtotal)

    const html = `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Invoice – ${affiliate.official_name}</title>
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body {
            font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
            color: #1a1a1a;
            background: #f5f5f5;
            line-height: 1.5;
            padding: 40px 20px;
          }
          .invoice {
            max-width: 800px;
            margin: 0 auto;
            background: #ffffff;
            box-shadow: 0 4px 24px rgba(0,0,0,0.08);
            border-radius: 4px;
            overflow: hidden;
          }
          .header {
            background: #111111;
            color: #ffffff;
            padding: 32px 40px;
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
          }
          .header-left h1 {
            font-size: 28px;
            font-weight: 700;
            letter-spacing: -0.5px;
            margin-bottom: 4px;
          }
          .header-left p {
            font-size: 13px;
            color: #a3a3a3;
          }
          .header-right {
            text-align: right;
          }
          .header-right .invoice-label {
            font-size: 13px;
            text-transform: uppercase;
            letter-spacing: 1.5px;
            color: #a3a3a3;
            margin-bottom: 4px;
          }
          .header-right .invoice-number {
            font-size: 18px;
            font-weight: 600;
          }
          .body {
            padding: 40px;
          }
          .meta {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 32px;
            margin-bottom: 40px;
          }
          .meta-block h3 {
            font-size: 11px;
            text-transform: uppercase;
            letter-spacing: 1.2px;
            color: #737373;
            margin-bottom: 8px;
            font-weight: 600;
          }
          .meta-block p {
            font-size: 14px;
            color: #1a1a1a;
          }
          .meta-block .name {
            font-weight: 600;
            font-size: 15px;
            margin-bottom: 2px;
          }
          .dates {
            display: flex;
            gap: 40px;
            margin-bottom: 36px;
            padding-bottom: 24px;
            border-bottom: 1px solid #e5e5e5;
          }
          .dates div {
            font-size: 13px;
          }
          .dates span {
            color: #737373;
            display: block;
            margin-bottom: 2px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 32px;
          }
          thead th {
            background: #f5f5f5;
            text-align: left;
            padding: 12px 16px;
            font-size: 11px;
            text-transform: uppercase;
            letter-spacing: 1px;
            color: #525252;
            font-weight: 600;
            border-bottom: 1px solid #e5e5e5;
          }
          thead th:last-child,
          tbody td:last-child {
            text-align: right;
          }
          tbody td {
            padding: 14px 16px;
            font-size: 14px;
            border-bottom: 1px solid #f0f0f0;
            vertical-align: top;
          }
          tbody tr:last-child td {
            border-bottom: none;
          }
          .totals {
            display: flex;
            justify-content: flex-end;
            margin-bottom: 40px;
          }
          .totals-box {
            width: 280px;
          }
          .totals-row {
            display: flex;
            justify-content: space-between;
            padding: 8px 0;
            font-size: 14px;
          }
          .totals-row.subtotal {
            color: #525252;
          }
          .totals-row.grand {
            background: #111111;
            color: #ffffff;
            margin-top: 8px;
            padding: 14px 16px;
            font-size: 16px;
            font-weight: 600;
            border-radius: 4px;
          }
          .notes {
            background: #fafafa;
            border: 1px solid #e5e5e5;
            border-radius: 4px;
            padding: 20px 24px;
            font-size: 13px;
            color: #525252;
          }
          .notes h4 {
            font-size: 11px;
            text-transform: uppercase;
            letter-spacing: 1px;
            color: #737373;
            margin-bottom: 8px;
            font-weight: 600;
          }
          .footer {
            background: #f5f5f5;
            padding: 20px 40px;
            text-align: center;
            font-size: 12px;
            color: #737373;
            border-top: 1px solid #e5e5e5;
          }
          @media print {
            body { background: white; padding: 0; }
            .invoice { box-shadow: none; }
          }
        </style>
      </head>
      <body>
        <div class="invoice">
          <!-- Header -->
          <div class="header">
            <div class="header-left">
              <img src="${logoUrl}" alt="ZATUC logo" style="display:block;width:96px;height:96px;object-fit:contain;margin-bottom:8px" />
              <p>Zanzibar Trade Union Congress</p>
            </div>
            <div class="header-right">
              <div class="invoice-label">Invoice</div>
              <div class="invoice-number">${invoiceNumber}</div>
            </div>
          </div>

          <!-- Body -->
          <div class="body">
            <!-- From / Bill To -->
            <div class="meta">
              <div class="meta-block">
                <h3>From</h3>
                <p class="name">ZATUC Secretariat</p>
                <p>Affiliation Department</p>
                <p>finance@zatuc.org.zw</p>
              </div>
              <div class="meta-block">
                <h3>Bill To</h3>
                <p class="name">${affiliate.official_name || '—'}</p>
                <p>${affiliate.acronym ? `(${affiliate.acronym})` : ''}</p>
                <p>Registered members: ${registeredMembers.toLocaleString()}</p>
                <p>Paid-up membership: ${affiliate.paid_up_membership ?? '—'}</p>
              </div>
            </div>

            <!-- Dates -->
            <div class="dates">
              <div>
                <span>Issue Date</span>
                <strong>${issueDate}</strong>
              </div>
              <div>
                <span>Due Date</span>
                <strong>${dueDate}</strong>
              </div>
              <div>
                <span>Dues Rate</span>
                <strong>${affiliate.dues_rate || 'Not recorded'}</strong>
              </div>
            </div>

            <!-- Line items -->
            <table>
              <thead>
                <tr>
                  <th style="width:55%">Description</th>
                  <th style="width:15%">Qty</th>
                  <th style="width:15%">Rate</th>
                  <th style="width:15%">Amount</th>
                </tr>
              </thead>
              <tbody>
                ${lineItems
        .map(
          (item) => `
                  <tr>
                    <td>${item.description}</td>
                    <td>${item.qty}</td>
                    <td>${formatCurrency(Math.abs(item.rate))}</td>
                    <td>${item.amount < 0 ? '−' : ''}${formatCurrency(Math.abs(item.amount))}</td>
                  </tr>`
        )
        .join('')}
              </tbody>
            </table>

            <!-- Totals -->
            <div class="totals">
              <div class="totals-box">
                <div class="totals-row subtotal">
                  <span>Subtotal</span>
                  <span>${formatCurrency(subtotal)}</span>
                </div>
                <div class="totals-row grand">
                  <span>Total Due</span>
                  <span>${formatCurrency(totalDue)}</span>
                </div>
              </div>
            </div>

            <!-- Notes -->
            <div class="notes">
              <h4>Notes</h4>
              <p>
                This is an estimated affiliation invoice based on the gap between declared and paid-up membership.
                Finance must verify all figures before final issuance. Payments already recorded: ${payments.length}.
                Total payments received to date: ${formatCurrency(totalPayments)}.
              </p>
              <p style="margin-top:8px">
                Please make payment within 30 days of the issue date and quote the invoice number as reference.
              </p>
            </div>
          </div>

          <!-- Footer -->
          <div class="footer">
            Thank you for your continued affiliation with ZATUC · Generated on ${issueDate}
          </div>
        </div>
      </body>
      </html>
    `

    // Open in a new window so the user can print / save as PDF
    const printWindow = window.open('', '_blank', 'width=900,height=1000')
    if (printWindow) {
      printWindow.document.write(html)
      printWindow.document.close()
      // Optional: auto-trigger print dialog
      // printWindow.onload = () => printWindow.print()
    } else {
      // Fallback: download as HTML file
      textDownload(
        `${(affiliate.acronym || 'affiliate').toLowerCase()}-invoice.html`,
        html,
        'text/html'
      )
    }
  }

  const certificate = (affiliate: Affiliate) => {
    const logoUrl = new URL('/zatuc-logo.png', window.location.origin).href
    const standing = (affiliate.financial_standing || 'Good standing').trim()
    const issuedDate = new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    })

    const certificateNumber = `GS-${(affiliate.acronym || 'ZATUC').toUpperCase()}-${Date.now()
      .toString()
      .slice(-6)}`

    // Colour theme based on standing
    const themes: Record<string, { primary: string; accent: string; badgeBg: string; badgeText: string; label: string }> = {
      'Good standing': {
        primary: '#0f766e',      // teal-700
        accent: '#14b8a6',
        badgeBg: '#ccfbf1',
        badgeText: '#0f766e',
        label: 'GOOD STANDING',
      },
      Arrears: {
        primary: '#b45309',      // amber-700
        accent: '#f59e0b',
        badgeBg: '#fef3c7',
        badgeText: '#92400e',
        label: 'IN ARREARS',
      },
      Suspended: {
        primary: '#b91c1c',      // red-700
        accent: '#ef4444',
        badgeBg: '#fee2e2',
        badgeText: '#991b1b',
        label: 'SUSPENDED',
      },
    }

    const theme = themes[standing] || themes['Good standing']

    const html = `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Certificate of ${theme.label} – ${affiliate.official_name}</title>
        <style>
          @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=Inter:wght@400;500;600&display=swap');

          * { box-sizing: border-box; margin: 0; padding: 0; }

          body {
            font-family: 'Inter', system-ui, sans-serif;
            background: #e5e5e5;
            min-height: 100vh;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 32px 16px;
            color: #1a1a1a;
          }

          .certificate {
            width: 100%;
            max-width: 820px;
            background: #ffffff;
            position: relative;
            box-shadow: 0 20px 50px rgba(0,0,0,0.12);
            overflow: hidden;
          }

          /* Decorative outer border */
          .certificate::before {
            content: '';
            position: absolute;
            inset: 14px;
            border: 2px solid ${theme.primary};
            pointer-events: none;
            z-index: 1;
          }

          /* Inner thin border */
          .certificate::after {
            content: '';
            position: absolute;
            inset: 22px;
            border: 1px solid ${theme.accent}55;
            pointer-events: none;
            z-index: 1;
          }

          .inner {
            position: relative;
            z-index: 2;
            padding: 56px 64px 48px;
            text-align: center;
          }

          /* Header */
          .org-name {
            font-size: 13px;
            font-weight: 600;
            letter-spacing: 3px;
            text-transform: uppercase;
            color: ${theme.primary};
            margin-bottom: 6px;
          }

          .org-full {
            font-size: 12px;
            color: #737373;
            margin-bottom: 28px;
          }

          .title {
            font-family: 'Playfair Display', Georgia, serif;
            font-size: 36px;
            font-weight: 700;
            color: #111;
            letter-spacing: -0.5px;
            margin-bottom: 8px;
            line-height: 1.15;
          }

          .subtitle {
            font-size: 14px;
            color: #525252;
            margin-bottom: 32px;
          }

          /* Status badge */
          .badge {
            display: inline-block;
            background: ${theme.badgeBg};
            color: ${theme.badgeText};
            font-size: 12px;
            font-weight: 600;
            letter-spacing: 1.5px;
            text-transform: uppercase;
            padding: 8px 22px;
            border-radius: 999px;
            margin-bottom: 36px;
            border: 1px solid ${theme.primary}33;
          }

          /* Body text */
          .body-text {
            font-size: 15.5px;
            line-height: 1.7;
            color: #333;
            max-width: 560px;
            margin: 0 auto 28px;
          }

          .body-text strong {
            color: #111;
            font-weight: 600;
          }

          .affiliate-name {
            font-family: 'Playfair Display', Georgia, serif;
            font-size: 24px;
            font-weight: 600;
            color: ${theme.primary};
            margin: 12px 0 4px;
          }

          .acronym {
            font-size: 14px;
            color: #737373;
            margin-bottom: 28px;
          }

          /* Divider */
          .divider {
            width: 80px;
            height: 2px;
            background: ${theme.primary};
            margin: 0 auto 36px;
            opacity: 0.7;
          }

          /* Meta row */
          .meta {
            display: flex;
            justify-content: center;
            gap: 48px;
            margin-bottom: 44px;
            font-size: 13px;
          }

          .meta-item span {
            display: block;
            color: #737373;
            font-size: 11px;
            text-transform: uppercase;
            letter-spacing: 1px;
            margin-bottom: 4px;
          }

          .meta-item strong {
            font-weight: 600;
            color: #1a1a1a;
          }

          /* Signature area */
          .signatures {
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
            margin-top: 20px;
            padding-top: 8px;
          }

          .sig-block {
            text-align: center;
            min-width: 180px;
          }

          .sig-line {
            width: 160px;
            height: 1px;
            background: #a3a3a3;
            margin: 0 auto 8px;
          }

          .sig-name {
            font-size: 14px;
            font-weight: 600;
            color: #1a1a1a;
          }

          .sig-role {
            font-size: 12px;
            color: #737373;
            margin-top: 2px;
          }

          .seal {
            width: 72px;
            height: 72px;
            border: 2px solid ${theme.primary};
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 10px;
            font-weight: 700;
            letter-spacing: 0.5px;
            color: ${theme.primary};
            text-transform: uppercase;
            line-height: 1.2;
            text-align: center;
            opacity: 0.85;
          }

          /* Footer */
          .footer {
            margin-top: 40px;
            padding-top: 20px;
            border-top: 1px solid #e5e5e5;
            font-size: 11px;
            color: #a3a3a3;
          }

          .footer strong {
            color: #737373;
          }

          @media print {
            body {
              background: white;
              padding: 0;
            }
            .certificate {
              box-shadow: none;
              max-width: 100%;
            }
          }

          @page {
            size: A4 landscape;
            margin: 12mm;
          }
        </style>
      </head>
      <body>
        <div class="certificate">
          <div class="inner">
            <!-- Organisation -->
            <img src="${logoUrl}" alt="ZATUC logo" style="display:block;width:96px;height:96px;object-fit:contain;margin:0 auto 12px" />
            <div class="org-name">ZATUC</div>
            <div class="org-full">Zanzibar Trade Union Congress</div>

            <!-- Title -->
            <h1 class="title">Certificate of ${theme.label === 'GOOD STANDING' ? 'Good Standing' : theme.label === 'IN ARREARS' ? 'Financial Standing' : 'Status'}</h1>
            <p class="subtitle">This is to certify that</p>

            <!-- Status badge -->
            <div class="badge">${theme.label}</div>

            <!-- Affiliate details -->
            <div class="body-text">
              <div class="affiliate-name">${affiliate.official_name || '—'}</div>
              <div class="acronym">${affiliate.acronym ? `(${affiliate.acronym})` : ''}</div>
              is hereby recorded as being in
              <strong>${standing}</strong>
              with the Zanzibar Trade Union Congress
              as of the date shown below.
            </div>

            <div class="divider"></div>

            <!-- Meta -->
            <div class="meta">
              <div class="meta-item">
                <span>Certificate No.</span>
                <strong>${certificateNumber}</strong>
              </div>
              <div class="meta-item">
                <span>Date of Issue</span>
                <strong>${issuedDate}</strong>
              </div>
              <div class="meta-item">
                <span>Financial Standing</span>
                <strong>${standing}</strong>
              </div>
            </div>

            <!-- Signatures -->
            <div class="signatures">
              <div class="sig-block">
                <div class="sig-line"></div>
                <div class="sig-name">${user?.name || 'Secretary General'}</div>
                <div class="sig-role">Secretary General</div>
              </div>

              <div class="seal">
                ZATUC<br/>Official<br/>Seal
              </div>

              <div class="sig-block">
                <div class="sig-line"></div>
                <div class="sig-name">Official Stamp</div>
                <div class="sig-role">Date &amp; Authorisation</div>
              </div>
            </div>

            <!-- Footer -->
            <div class="footer">
              This certificate is issued by the ZATUC Secretariat and remains valid subject to the affiliate’s continued compliance with the Constitution and financial obligations.<br/>
              <strong>Reference:</strong> ${certificateNumber} · Generated on ${issuedDate}
            </div>
          </div>
        </div>
      </body>
      </html>
    `

    // Open in a new window for Print → Save as PDF
    const printWindow = window.open('', '_blank', 'width=1000,height=750')
    if (printWindow) {
      printWindow.document.write(html)
      printWindow.document.close()
      // Optional: auto open print dialog after a short delay
      // printWindow.onload = () => setTimeout(() => printWindow.print(), 400)
    } else {
      // Fallback download
      textDownload(
        `${(affiliate.acronym || 'affiliate').toLowerCase()}-certificate.html`,
        html,
        'text/html'
      )
    }
  }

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
      } else if (affiliateAction === 'report') await generateReport(selectedAffiliate, payload.reportType);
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
          <>
            <select aria-label="Filter members by affiliate" value={filterMemberAffiliate} onChange={event => { setFilterMemberAffiliate(event.target.value); setCurrentPage(1) }} className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
              <option value="">All affiliates</option>
              {affiliates.filter(affiliate => affiliate.active).map(affiliate => <option key={affiliate.id} value={affiliate.id}>{affiliate.acronym || affiliate.official_name}</option>)}
            </select>
            <select aria-label="Filter members by status" value={filterMemberStatus} onChange={event => { setFilterMemberStatus(event.target.value); setCurrentPage(1) }} className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
              <option value="">All statuses</option><option>Active</option><option>Resigned</option><option>Deceased</option><option>Transferred</option><option>Inactive</option>
            </select>
            <select aria-label="Filter members by subscription status" value={filterSubscriptionStatus} onChange={event => { setFilterSubscriptionStatus(event.target.value); setCurrentPage(1) }} className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
              <option value="">All subscription statuses</option><option>Paid</option><option>Pending</option><option>In arrears</option><option value="Not recorded">Not recorded</option>
            </select>
            <select aria-label="Filter members by gender" value={filterGender} onChange={event => { setFilterGender(event.target.value); setCurrentPage(1) }} className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
              <option value="">All genders</option><option>Male</option><option>Female</option><option>Other</option>
            </select>
          </>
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
          <>
            {/* <Card className="mb-4"> */}
            <CardContent className="pt-4">
              <h2 className="mb-2 text-sm font-semibold">Individual members by affiliate</h2>
              {affiliateMemberChartData.length ? <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={affiliateMemberChartData} margin={{ top: 4, right: 12, bottom: 28, left: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="name" interval={0} angle={-25} textAnchor="end" height={42} tick={{ fontSize: 10 }} />
                    <YAxis domain={[0, affiliateChartYAxis.max]} ticks={affiliateChartYAxis.ticks} allowDecimals={false} tick={{ fontSize: 10 }} tickFormatter={value => Number(value).toLocaleString()} />
                    <Tooltip formatter={value => [Number(value).toLocaleString(), 'Members']} />
                    <Bar dataKey="members" fill="hsl(var(--primary))" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div> : <p className="text-sm text-muted-foreground">No affiliate membership data.</p>}
            </CardContent>
            {/* </Card> */}
            <div className="mb-3 flex items-center justify-between rounded-lg border border-border bg-muted/30 px-4 py-3">
              <span className="text-sm text-muted-foreground">Members matching current filters</span>
              <span className="text-xl font-semibold tabular-nums">{filteredMembers.length.toLocaleString()}</span>
            </div>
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
          </>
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
          }} isLoading={isLoading}
      />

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
