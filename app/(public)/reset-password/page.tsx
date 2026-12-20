'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2, LockKeyhole } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'

export default function ResetPasswordPage() {
  const router = useRouter()
  const verificationStarted = useRef(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [verified, setVerified] = useState(false)
  const [success, setSuccess] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [error, setError] = useState('')


  useEffect(() => {
    if (verificationStarted.current) return
    verificationStarted.current = true

    const verifyRecovery = async () => {
      try {
        const supabase = getSupabaseBrowserClient()

        if (!supabase) {
          throw new Error('Supabase is not configured.')
        }

        const url = new URL(window.location.href)
        const params = url.searchParams

        // Password successfully updated
        if (params.get('updated') === '1') {
          setSuccess(true)
          return
        }

        // Capture the code before Supabase potentially removes it
        const hasRecoveryCode = params.has('code')

        // Check for authentication errors
        const hashParams = new URLSearchParams(
          url.hash.substring(1)
        )

        const authError =
          params.get('error_description') ||
          hashParams.get('error_description')

        if (authError) {
          throw new Error(authError)
        }

        // Accept either a new recovery callback or an already
        // verified recovery session.
        const isVerifiedCallback = params.get('verified') === '1'

        if (!hasRecoveryCode && !isVerifiedCallback) {
          throw new Error(
            'This password reset link is invalid or has expired. Request a new one to continue.'
          )
        }

        // The @supabase/ssr browser client automatically handles
        // the PKCE code exchange during auth initialization.
        // getSession() waits for that initialization.
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession()

        if (sessionError || !session) {
          throw new Error(
            sessionError?.message ||
            'Unable to verify this password reset link. Request a new one.'
          )
        }

        // Remove the authentication code from the URL
        window.history.replaceState(
          {},
          '',
          '/reset-password?verified=1'
        )

        setVerified(true)

      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to verify this password reset link.'
        )
      } finally {
        setLoading(false)
      }
    }

    void verifyRecovery()
  }, [])


  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    if (password.length < 8) { setError('Your password must contain at least 8 characters.'); return }
    if (password !== confirmPassword) { setError('Your passwords do not match.'); return }

    try {
      setSaving(true)
      const supabase = getSupabaseBrowserClient()
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) throw updateError
      setSuccess(true)
      await supabase.auth.signOut()
      window.history.replaceState({}, '', '/reset-password?updated=1')
      window.setTimeout(() => router.replace('/login?passwordReset=1'), 1800)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update your password.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-background to-accent/5 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-2">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary"><LockKeyhole className="h-6 w-6" /></div>
          <CardTitle className="text-2xl">Choose a new password</CardTitle>
          <CardDescription>Use at least 8 characters for your new password.</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Verifying your reset link...</div>
          ) : success ? (
            <div className="space-y-4">
              <Alert><CheckCircle2 className="h-4 w-4" /><AlertDescription>Your password has been updated. Redirecting you to sign in...</AlertDescription></Alert>
              <Button asChild variant="outline" className="w-full"><Link href="/login">Go to sign in</Link></Button>
            </div>
          ) : !verified ? (
            <div className="space-y-4">
              <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertDescription>{error}</AlertDescription></Alert>
              <Button asChild className="w-full"><Link href="/forgot-password">Request a new reset link</Link></Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertDescription>{error}</AlertDescription></Alert>}
              <div className="space-y-2">
                <Label htmlFor="password">New password</Label>
                <div className="relative"><Input id="password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required disabled={saving} className="pr-11" /><button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirm-password">Confirm new password</Label>
                <div className="relative"><Input id="confirm-password" type={showConfirmPassword ? 'text' : 'password'} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required disabled={saving} className="pr-11" /><button type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}>{showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div>
              </div>
              <Button type="submit" className="w-full" disabled={saving}>{saving ? 'Updating password...' : 'Update password'}</Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
