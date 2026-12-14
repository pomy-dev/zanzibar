'use client'

import { useState, useEffect } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { Member } from '@/lib/types'
import { getAllBranches } from '@/services/branch-service'
import { useAuth } from '@/lib/auth-context'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'

interface AddMemberModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (member: Omit<Member, 'id' | 'join_date'> & { dob?: string }) => void | Promise<void>
  isLoading?: boolean
  branchId?: string
  availableBranches?: { id: string; name: string }[]
  affiliateId?: string
}

export function AddMemberModal({ open, onOpenChange, onSubmit, isLoading, branchId, availableBranches, affiliateId }: AddMemberModalProps) {
  const { user } = useAuth()
  const [loadedBranches, setLoadedBranches] = useState<{ id: string; name: string }[]>([])
  const branches = availableBranches ?? loadedBranches

  const [formData, setFormData] = useState({
    memberId: '',
    name: '',
    email: '',
    phone: '',
    gender: '',
    dob: new Date().toISOString().split('T')[0],
    workplace: '',
    address: '',
    nextOfKinName: '',
    nextOfKinPhone: '',
    selectedBranch: ''
  })

  useEffect(() => {
    void fetchBranches().catch((error: unknown) => {
      console.error('Unable to load branches:', error)
    })

    if (user && (user.role.toLowerCase().replaceAll('_', ' ').includes('branch admin') || user.role.toLowerCase().replaceAll('_', ' ').includes('branch secretary')) && user.branchId) {
      setFormData(prev => ({
        ...prev,
        selectedBranch: user.branchId
      }))
    }
  }, [user, open, availableBranches])

  const fetchBranches = async () => {
    if (availableBranches) return
    try {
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
      setLoadedBranches(normalized)
    } catch (error) {
      console.error('Error fetching branches:', error)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.name || !formData.email || !formData.phone) {
      alert('Please fill in required fields')
      return
    }
    if (!formData.selectedBranch && !affiliateId) {
      alert('Please select a branch')
      return
    }

    await onSubmit({
      member_id: formData.memberId,
      name: formData.name,
      email: formData.email,
      phone: formData.phone,
      gender: formData.gender as 'Male' | 'Female' | 'Other',
      dob: formData.dob,
      workplace: formData.workplace,
      branch_id: user && (user.role.toLowerCase().replaceAll('_', ' ').includes('branch admin') || user.role.toLowerCase().replaceAll('_', ' ').includes('branch secretary')) ? user.branchId ?? branchId : formData.selectedBranch,
      ...(affiliateId ? { affiliate_id: affiliateId } : {}),
      address: formData.address,
      next_of_kin: formData.nextOfKinName,
      next_of_kin_phone: formData.nextOfKinPhone
    })

    setFormData({
      memberId: '',
      name: '',
      email: '',
      phone: '',
      gender: '',
      dob: new Date().toISOString().split('T')[0],
      workplace: '',
      address: '',
      nextOfKinName: '',
      nextOfKinPhone: '',
      selectedBranch: ''
    })
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Register As New Member</DialogTitle>
          <DialogDescription>Add a new member profile in the union</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="name">Name *</Label>
            <Input
              id="name"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="Full name"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="email">Email *</Label>
              <Input
                id="email"
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="email@example.com"
                required
              />
            </div>

            <div>
              <Label htmlFor="phone">Phone *</Label>
              <Input
                id="phone"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder="+268-XXX-XXXX"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="gender">Gender</Label>
              <select
                id="gender"
                value={formData.gender}
                onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-md text-sm 
                    focus:outline-none focus:ring-2 focus:ring-ring focus:border-primary appearance-none"
              >
                <option value="">Select</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <Label htmlFor="age">Date Of Birth</Label>
              <Input
                id="dob"
                type="date"
                value={formData.dob}
                onChange={(e) => setFormData({ ...formData, dob: e.target.value })}
                placeholder="01/01/1999"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="nextOfKin">Next Of Kin</Label>
              <Input
                id="nextOfKin"
                type="text"
                value={formData.nextOfKinName}
                onChange={(e) => setFormData({ ...formData, nextOfKinName: e.target.value })}
                placeholder="John Doe"
              />
            </div>

            <div>
              <Label htmlFor="age">Phone</Label>
              <Input
                id="nextOfKinPhone"
                type="tel"
                value={formData.nextOfKinPhone}
                onChange={(e) => setFormData({ ...formData, nextOfKinPhone: e.target.value })}
                placeholder="+268 XXXX-XXXX"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="workplace">Workplace</Label>
              <Input
                id="workplace"
                value={formData.workplace}
                onChange={(e) => setFormData({ ...formData, workplace: e.target.value })}
                placeholder="Company/Organization"
              />
            </div>

            <div>
              <Label htmlFor="address">Physical Address</Label>
              <Input
                id="address"
                value={formData.address}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                placeholder="123 street"
              />
            </div>
          </div>

          {/* select branch */}
          {!affiliateId && <div>
            <Label htmlFor="branch">Branch *</Label>
            {user && (user.role.toLowerCase().replaceAll('_', ' ').includes('branch admin') || user.role.toLowerCase().replaceAll('_', ' ').includes('branch secretary')) ? (
              <div className="px-3 py-2 border border-border rounded-md text-sm bg-muted">
                {branches.find(b => b.id === user.branchId)?.name ?? 'Selected Branch'}
              </div>
            ) : (
              <select value={formData.selectedBranch} onChange={(e) => setFormData({ ...formData, selectedBranch: e.target.value })}
                className="w-full px-3 py-2 border border-border bg-background text-foreground rounded-md text-sm 
                focus:outline-none focus:ring-2 focus:ring-ring focus:border-primary appearance-none"
              >
                <option value=''>Select a branch</option>
                {branches.map(branch => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            )}
          </div>}

          <div className="flex gap-2 justify-end pt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading} className="gap-2">
              {isLoading && <Spinner className="w-4 h-4" />}
              Add Member
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
