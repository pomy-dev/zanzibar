'use client'

import { useState, useMemo, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button, buttonVariants } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useAuth } from '@/lib/auth-context'
import { canSee } from '@/lib/constants'
import { Branch, Role, Permission, AppUser } from '@/lib/types'
import { getAllPermissions, getAllRoles, getAllUsersWithRoles } from '@/services/auth-services'
import {
  Plus,
  MapPin,
  Users,
  Mail,
  Calendar,
  Pencil,
  Trash2,
  Power,
  UserPlus,
  UserMinus,
  MoreHorizontal,
} from 'lucide-react'
import { AddBranchModal } from '@/components/modals/add-branch-modal'
import { AssignBranchAdminModal } from '@/components/modals/assign-branch-admin-modal'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'
import { recordActivityLog } from '@/lib/constants'
import { getAllMembers } from '@/services/affiliate-service'

import {
  createBranch, getAllBranches, activateBranch, deactivateBranch, deleteBranch,
  updateBranch, assignBranchAdmin, removeBranchAdmin
} from '@/services/branch-service'
import { toast } from 'sonner'
import { FullScreenLoader } from '@/components/fullScreenLoader'
import { useUserIP } from '@/lib/userUserIp'
import { Spinner } from '@/components/ui/spinner'

export default function BranchesPage() {
  const { user } = useAuth()
  const { ip } = useUserIP();
  const [branches, setBranches] = useState<Branch[]>([])
  const [members, setMembers] = useState<any[]>([])
  const [users, setUsers] = useState<AppUser[]>([])
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null)
  const [assigningBranch, setAssigningBranch] = useState<Branch | null>(null)

  const [showAddModal, setShowAddModal] = useState(false)
  const [showAssignModal, setShowAssignModal] = useState(false)

  const [isLoading, setIsLoading] = useState(false)
  const [isFetchingBranches, setIsFetchingBranches] = useState(false)
  const [isSettingStatus, setIsSettingStatus] = useState(false)
  const [isActivating, setIsActivating] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isRemovingAdmin, setIsRemovingAdmin] = useState(false)

  const [roles, setRoles] = useState<Role[]>([])
  const [permissions, setPermissions] = useState<Permission[]>([])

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

    const loadUsers = async () => {
      const supabase = getSupabaseBrowserClient()
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data: { session }, error } = await supabase.auth.getSession()
      if (error) throw error
      if (!session) return

      const loadedUsers = await getAllUsersWithRoles(supabase, session)
      setUsers(loadedUsers!)
    }

    const loadMembers = async () => {
      const supabase = getSupabaseBrowserClient()
      if (!supabase) throw new Error('Supabase is not configured.')
      const loadedMembers = await getAllMembers(supabase)
      if (!cancelled) setMembers(loadedMembers)
    }

    void loadRolesAndPermissions().catch((error: unknown) => {
      console.error('Unable to load roles and permissions:', error)
    })
    void loadUsers().catch((error: unknown) => {
      console.error('Unable to load roles and permissions:', error)
    })
    void loadMembers().catch((error: unknown) => {
      console.error('Unable to load branch members:', error)
    })
    void fetchBranches().catch((error: unknown) => {
      console.error('Unable to load branches:', error)
    })

    return () => {
      cancelled = true
    }
  }, [user]);

  if (canSee(user?.role ?? '', roles.map(role => role.id))) {
    return (
      <div className="p-6">
        <Card>
          <CardContent className="pt-6">
            <p className="text-muted-foreground">
              Only the Secretary General can manage branches.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  const fetchBranches = async () => {
    try {
      setIsFetchingBranches(true)
      const supabase = getSupabaseBrowserClient()
      if (!supabase) throw new Error('Supabase is not configured.')
      const branches = await getAllBranches(supabase);
      const normalized = branches.map((b: any) => ({
        ...b,
        name: b.branch_name,
        isActive: b.is_active,
        contactEmail: b.contact_email,
        adminId: b.admin_id ?? b.adminId,
        createdAt: b.created_at ? new Date(b.created_at) : new Date(),
      }))
      setBranches(normalized)
    } catch (error) {
      console.error('Error fetching branches:', error)
    } finally {
      setIsFetchingBranches(false)
    }
  }

  const memberCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    members.forEach((member: any) => {
      if (!member.branch_id) return
      counts[member.branch_id] = (counts[member.branch_id] || 0) + 1
    })
    return counts
  }, [members])

  const handleToggleActive = async (branchId: string) => {
    const updated = branches.map((b) =>
      b.id === branchId ? { ...b, isActive: !b.isActive } : b
    )
    try {
      setIsSettingStatus(true)
      const supabase = getSupabaseBrowserClient()
      if (!supabase) throw new Error('Supabase is not configured.')
      if (isActivating) {
        const updatedInfo = await activateBranch(supabase, branchId);
        updatedInfo ? toast.success("Activation went successful") : toast.error("Could not invoke activation")
        setBranches(updated)
      } else {
        const updatedInfo = await deactivateBranch(supabase, branchId);
        updatedInfo ? toast.success("De-activation succeeded") : toast.error("Could not de-activate branch")
        setBranches(updated)
      }
    } catch (err) {
      throw new Error(`Encountered error: ${err}`);
    } finally {
      setIsSettingStatus(false);
      await fetchBranches();
    }
  }

  const handleRemove = async (branchId: string) => {
    if (!confirm('Are you sure you want to remove this branch? This cannot be undone.')) {
      return
    }
    try {
      setIsDeleting(true)
      const supabase = getSupabaseBrowserClient()
      if (!supabase) throw new Error('Supabase is not configured.')
      await deleteBranch(supabase, branchId);
      toast.success("Branch deleted successful.")
      recordActivityLog('Remove', 'Removed and cancelled branch', user?.id, user?.name, user?.id)
    } catch (error) {
      toast.error("Could not remove branch.")
      throw new Error(`Encountered error: ${error}`)
    } finally {
      setIsDeleting(false)
      await fetchBranches()
    }
  }

  const handleEdit = (branch: Branch) => {
    setEditingBranch(branch)
    setShowAddModal(true)
  }

  const handleAssignAdmin = (branch: Branch) => {
    setAssigningBranch(branch)
    setShowAssignModal(true)
  }

  const handleRemoveAdmin = async (branch: Branch) => {
    const adminId = branch.adminId ?? (branch as Branch & { admin_id?: string }).admin_id
    if (!adminId) return

    try {
      setIsRemovingAdmin(true)
      const supabase = getSupabaseBrowserClient()
      if (!supabase) throw new Error('Supabase is not configured.')

      await removeBranchAdmin(supabase, branch.id)
      setBranches((previous) =>
        previous.map((item) =>
          item.id === branch.id
            ? {
              ...item,
              adminId: undefined,
              admin_id: null,
              admin: undefined,
            }
            : item
        )
      )
      toast.success('Branch admin removed successfully.')
    } catch (error) {
      console.error('Unable to remove branch admin:', error)
      toast.error('Could not remove branch admin.')
    } finally {
      setIsRemovingAdmin(false)
    }
  }

  const formatDate = (date: Date | string) => {
    const d = typeof date === 'string' ? new Date(date) : date
    return d?.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Branches</h1>
          <p className="text-muted-foreground mt-1">
            Manage union branches across regions
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingBranch(null)
            setShowAddModal(true)
          }}
          className="gap-2"
        >
          <Plus className="w-4 h-4" />
          New Branch
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All Branches</CardTitle>
        </CardHeader>
        <CardContent>
          {isFetchingBranches ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground" role="status">
              <Spinner className="h-4 w-4" />
              <span>Loading branches...</span>
            </div>
          ) : branches.length === 0 ? (
            <p className="text-muted-foreground text-center py-8">
              No branches yet. Create the first one.
            </p>
          ) : (
            <div className="rounded-md border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Joining Date</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Contact Email</TableHead>
                    <TableHead>Members</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {branches.map((branch) => {
                    const adminId = branch.adminId ??
                      (branch as Branch & { admin_id?: string | null }).admin_id
                    const assignedAdmin = users.find(
                      (candidate) => String(candidate.id) === String(adminId)
                    )

                    return (
                      <TableRow key={branch.id}>
                        <TableCell className="font-medium">
                          <div className="flex items-center gap-2">
                            {branch.name}
                            {branch.id === 'branch_main' && (
                              <Badge variant="secondary" className="text-xs">
                                HQ
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                            <Calendar className="w-3.5 h-3.5" />
                            {formatDate(branch.createdAt)}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5 text-sm">
                            <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
                            {branch.location}
                          </div>
                        </TableCell>
                        <TableCell>
                          {assignedAdmin?.email || branch.contactEmail ? (
                            <div className="flex items-center gap-1.5 text-sm">
                              <Mail className="w-3.5 h-3.5 text-muted-foreground" />
                              {assignedAdmin?.email || branch.contactEmail}
                            </div>
                          ) : (
                            <span className="text-muted-foreground text-sm">Not assigned</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5 font-medium">
                            <Users className="w-3.5 h-3.5 text-muted-foreground" />
                            {memberCounts[branch.id] ?? branch.memberCount ?? 0}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={branch.isActive ? 'default' : 'secondary'}
                            className={
                              branch.isActive
                                ? 'bg-green-100 text-green-800 hover:bg-green-100'
                                : 'bg-gray-100 text-gray-600'
                            }
                          >
                            {branch.isActive ? 'Active' : 'Inactive'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger
                              className={buttonVariants({ variant: 'ghost', size: 'icon', className: 'h-8 w-8' })}
                            >
                              <MoreHorizontal className="h-4 w-4" />
                              <span className="sr-only">Open menu</span>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => handleEdit(branch)}>
                                <Pencil className="mr-2 h-4 w-4" />
                                Edit
                              </DropdownMenuItem>

                              {adminId ? (
                                <DropdownMenuItem
                                  className="text-destructive focus:text-destructive"
                                  onClick={() => handleRemoveAdmin(branch)}
                                >
                                  <UserMinus className="mr-2 h-4 w-4" />
                                  Remove Admin
                                </DropdownMenuItem>
                              ) : (
                                <DropdownMenuItem onClick={() => handleAssignAdmin(branch)}>
                                  <UserPlus className="mr-2 h-4 w-4" />
                                  Assign Admin
                                </DropdownMenuItem>
                              )}

                              <DropdownMenuItem onClick={() => {
                                branch.isActive && setIsActivating(true)
                                handleToggleActive(branch.id)
                              }}
                              >
                                <Power className="mr-2 h-4 w-4" />
                                {branch.isActive ? 'Deactivate' : 'Activate'}
                              </DropdownMenuItem>

                              <DropdownMenuSeparator />

                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onClick={() => { handleRemove(branch.id) }}
                                disabled={branch.id === 'branch_main'}
                              >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Remove
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create / Edit Branch Modal */}
      <AddBranchModal
        open={showAddModal}
        onOpenChange={(open) => {
          setShowAddModal(open)
          if (!open) setEditingBranch(null)
        }}
        editingBranch={editingBranch}
        onSubmit={async (branch) => {
          setIsLoading(true)
          try {
            const supabase = getSupabaseBrowserClient()
            if (!supabase) throw new Error('Supabase is not configured.')
            if (editingBranch) {
              console.log("1", editingBranch)
              const updated = branches.find((b) => b.id === editingBranch.id)
              const editedInfo = await updateBranch(supabase, branch.id, branch)
              console.log("2", branch)
              if (editedInfo) {
                setBranches((prevBranches) => prevBranches.map((b) => (b.id === branch.id ? branch : b)))
                toast.success("Branch updated successfully")
              } else toast.error("Could not invoke activation")

            } else {
              const newBranch = await createBranch(supabase, branch);
              if (newBranch) {
                recordActivityLog('Create', `Created new branch - ${branch.name}`, user?.id, user?.name, ip!)
                toast.success("New branch created successful")
                setBranches((prevBranches) => [...prevBranches, branch])
              } else {
                toast.error("Could not create new branch")
              }
            }
          } finally {
            setIsLoading(false)
            setShowAddModal(false)
            setEditingBranch(null)
            await fetchBranches();
          }
        }}
        isLoading={isLoading}
      />

      {/* Assign Admin Modal */}
      <AssignBranchAdminModal
        open={showAssignModal}
        onOpenChange={(open) => {
          setShowAssignModal(open)
          if (!open) setAssigningBranch(null)
        }}
        branch={assigningBranch}
        branches={branches}
        users={users} //Pass the users list 
        onSubmit={async (updatedBranch, admin) => {
          setIsLoading(true)
          try {
            const supabase = getSupabaseBrowserClient()
            if (!supabase) throw new Error('Supabase is not configured.')
            const assignedResult = await assignBranchAdmin(supabase, updatedBranch.id, admin.id);
            console.log(assignedResult)
            if (assignedResult) {
              setBranches((prevBranches) =>
                prevBranches.map((b) =>
                  b.id === updatedBranch.id
                    ? { ...b, adminId: admin.id, admin: admin }
                    : b
                )
              );
              recordActivityLog(
                'Assign Admin',
                `Assigned ${admin.full_name} as admin to branch ${updatedBranch.name}`,
                user?.id,
                user?.name,
                ip!
              );
              toast.success("Branch admin assigned successfully.");

              const { data: { session }, error: sessionError } = await supabase.auth.getSession();
              if (sessionError) throw sessionError;

            } else {
              toast.error("Failed to assign branch admin.");
            }
            setShowAssignModal(false);
            setAssigningBranch(null);
          } finally {
            setIsLoading(false)
          }
        }}
        isLoading={isLoading}
      />

      <FullScreenLoader isLoading={isSettingStatus || isDeleting || isRemovingAdmin} />
    </div>
  )
}