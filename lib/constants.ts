import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import {
  LayoutDashboard, UserCog, Briefcase, Calendar, LifeBuoy, FileText,
  Settings, Currency, Building2, Workflow,
} from 'lucide-react'
import { toast } from 'sonner'
import { Role, ActivityLogEntry } from '@/lib/types'
import { createActivityLog } from '@/services/auth-services'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'
import { Member } from '@/lib/types'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function canSee(userRole: string, requiredRoles: string[]): boolean {
  return requiredRoles.includes(userRole);
}

export const formatLabel = (value: string | null | undefined) => {
  if (!value) return '';
  return value
    .replace(/_/g, ' ')
    .split(' ') // Split by spaces
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
};

export const permissions: Record<string, string> = {
  'read': 'Read',
  'write': 'Write',
  'delete': 'Delete',
  'activate': 'Activate',
  'deactivate': 'Deactivate',
  'archive': 'Archive',
  'import': 'Import',
  'export': 'Export',
  'generate.reports': 'Generate Reports',
  'configure.users': 'Configure Users',
  'configure.roles': 'Configure Roles',
  'settings.edit': 'Edit Settings',
  'transfers': 'Transfers',
}

export const getRoleAccesses = (role: Role): string[] => {

  const accesses = (role.accesses ?? []).map((access: any) =>
    typeof access === "string"
      ? access
      : access.access_value
  );

  const menuItemLabels = menuItems.map((item) => item.label);

  const roleAccesses = menuItemLabels.filter((label) =>
    accesses.includes(label)
  );

  return roleAccesses;
};

export const menuItems = [
  {
    label: 'Overview',
    href: '/dashboard',
    icon: LayoutDashboard,
    accesses: ['Overview', 'Branches', 'Users', 'Affiliates', 'Financial', 'Projects', 'Events', 'Grievances', 'E-Filing', 'Settings'],
  },
  {
    label: 'Branches',
    href: '/branches',
    icon: Workflow,
    accesses: ['Overview', 'Branches', 'Users', 'Affiliates', 'Financial', 'Projects', 'Events', 'Grievances', 'E-Filing', 'Settings'],
  },
  {
    label: 'Users',
    href: '/board',
    icon: UserCog,
    accesses: ['Overview', 'Branches', 'Users', 'Affiliates', 'Financial', 'Projects', 'Events', 'Grievances', 'E-Filing', 'Settings'],
  },
  {
    label: 'Affiliates',
    href: '/members',
    icon: Building2,
    accesses: ['Overview', 'Branches', 'Users', 'Affiliates', 'Financial', 'Projects', 'Events', 'Grievances', 'E-Filing', 'Settings'],
  },
  {
    label: 'Affiliate Portal',
    href: '/affiliate',
    icon: Building2,
    accesses: ['Affiliate Portal'],
  },
  {
    label: 'Financial',
    href: '/financial',
    icon: Currency,
    accesses: ['Overview', 'Branches', 'Users', 'Affiliates', 'Financial', 'Projects', 'Events', 'Grievances', 'E-Filing', 'Settings'],
  },
  {
    label: 'Projects',
    href: '/projects',
    icon: Briefcase,
    accesses: ['Overview', 'Branches', 'Users', 'Affiliates', 'Financial', 'Projects', 'Events', 'Grievances', 'E-Filing', 'Settings'],
  },
  {
    label: 'Events',
    href: '/events',
    icon: Calendar,
    accesses: ['Overview', 'Branches', 'Users', 'Affiliates', 'Financial', 'Projects', 'Events', 'Grievances', 'E-Filing', 'Settings'],
  },
  {
    label: 'Grievances',
    href: '/helpdesk',
    icon: LifeBuoy,
    accesses: ['Overview', 'Branches', 'Users', 'Affiliates', 'Financial', 'Projects', 'Events', 'Grievances', 'E-Filing', 'Settings'],
  },
  {
    label: 'E-Filing',
    href: '/e-filing',
    icon: FileText,
    accesses: ['Overview', 'Branches', 'Users', 'Affiliates', 'Financial', 'Projects', 'Events', 'Grievances', 'E-Filing', 'Settings'],
  },
  {
    label: 'Settings',
    href: '/settings',
    icon: Settings,
    accesses: ['Overview', 'Branches', 'Users', 'Affiliates', 'Financial', 'Projects', 'Events', 'Grievances', 'E-Filing', 'Settings'],
  }
]

export const recordActivityLog = async (action: string, details: string, userId?: string, userName?: string, ip?: string) => {
  const supabase = getSupabaseBrowserClient()
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data: { session }, error } = await supabase.auth.getSession()
  if (error) throw error
  if (!session) return

  const activityPayload: ActivityLogEntry = {
    id: `act_${Date.now()}`,
    userId,
    action,
    details,
    created_at: `${Date.now()}`,
    ip
  }

  // console.log(activityPayload)

  await createActivityLog(supabase, session, activityPayload)
}

export function getDaysLeft(date: Date | string) {
  const eventDate = new Date(date)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  eventDate.setHours(0, 0, 0, 0)
  return Math.ceil((eventDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
}

export function formatDaysLeft(date: Date | string) {
  const days = getDaysLeft(date)
  if (days < 0) return `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} ago`
  if (days === 0) return 'Today'
  if (days === 1) return '1 day left'
  return `${days} days left`
}

export function getMonthKey(date: Date | string) {
  const d = new Date(date)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function getMonthLabel(key: string) {
  const [year, month] = key.split('-')
  return new Date(Number(year), Number(month) - 1, 1).toLocaleString('default', {
    month: 'long',
    year: 'numeric',
  })
}

export function currentMonthKey() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character] ?? character))

export const printMemberCard = (member: Member, affiliate: any) => {
  const cardWindow = window.open('', '_blank', 'width=900,height=650')
  if (!cardWindow) { toast.error('Allow pop-ups to generate the membership card.'); return }
  const joined = member.join_date ? new Date(member.join_date).toLocaleDateString() : 'Not recorded'
  const name = escapeHtml(member.name)
  const memberId = escapeHtml(member.member_id || '—')
  const affiliateName = escapeHtml(affiliate?.name || 'ZATUC Affiliate')
  const affiliateCode = escapeHtml(affiliate?.acronym || '')
  const status = escapeHtml(member.tucoswa_status || 'Active')
  cardWindow.opener = null
  cardWindow.document.open()
  cardWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Membership card · ${memberId}</title><style>
      *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#eef2f4;font-family:Arial,sans-serif;color:#10221d}.card{width:3.375in;height:2.125in;padding:22px;border-radius:18px;background:linear-gradient(135deg,#071d25,#123d36 72%,#116449);color:#fff;box-shadow:0 20px 60px #10221d30;position:relative;overflow:hidden}.card:after{content:"";position:absolute;width:190px;height:190px;border:1px solid #ffffff20;border-radius:50%;right:-48px;top:-74px;box-shadow:0 0 0 22px #ffffff08,0 0 0 44px #ffffff06}.brand{font-size:10px;letter-spacing:2px;text-transform:uppercase;color:#b5ecd6}.name{font-size:22px;font-weight:700;margin:26px 0 5px;max-width:90%;overflow-wrap:anywhere}.id{font-family:monospace;font-size:12px;letter-spacing:1px;color:#d9f5e7}.bottom{position:absolute;left:22px;right:22px;bottom:18px;display:flex;justify-content:space-between;align-items:end;gap:12px}.label{font-size:8px;letter-spacing:1.2px;text-transform:uppercase;color:#b3cbc2}.value{margin-top:4px;font-size:10px;font-weight:600}.status{border:1px solid #ffffff40;border-radius:99px;padding:6px 9px;font-size:9px;text-transform:uppercase;white-space:nowrap}.print{position:fixed;top:20px;right:20px;padding:10px 16px;border:0;border-radius:8px;background:#0f766e;color:#fff;font-weight:700;cursor:pointer}@media print{body{min-height:0;background:#fff}.card{box-shadow:none;-webkit-print-color-adjust:exact;print-color-adjust:exact}.print{display:none}}
      </style></head><body><main class="card"><div class="brand">ZATUC · ${affiliateCode}</div><div class="name">${name}</div><div class="id">${memberId}</div><div class="bottom"><div><div class="label">Affiliate</div><div class="value">${affiliateName}</div><div class="label" style="margin-top:8px">Member since · ${escapeHtml(joined)}</div></div><div class="status">${status}</div></div></main><button class="print" onclick="window.print()">Print / Save as PDF</button></body></html>`)
  cardWindow.document.close()
  cardWindow.focus()
}

export   const formatCurrency = (value: number) =>
    `TZS${value.toLocaleString('en-SZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`