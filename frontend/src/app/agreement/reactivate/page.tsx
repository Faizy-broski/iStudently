'use client'

import { useState, FormEvent, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { requestReaccept, confirmReaccept } from '@/lib/api/user-agreement'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { FileText, Loader2, CheckCircle2, ArrowLeft } from 'lucide-react'
import Link from 'next/link'

export default function ReactivatePage() {
  return (
    <Suspense fallback={null}>
      <ReactivateContent />
    </Suspense>
  )
}

function ReactivateContent() {
  const token = useSearchParams().get('token') || ''
  const [confirmed, setConfirmed] = useState(false)
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!token && !email.trim()) return

    setLoading(true)
    setError('')

    try {
      const res = token ? await confirmReaccept(token) : await requestReaccept(email.trim())
      if (res.success) {
        if (token) setConfirmed(true)
        setDone(true)
      } else {
        setError(res.error || 'Something went wrong. Please try again.')
      }
    } catch {
      setError('Network error. Please check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 p-4">
      <div className="w-full max-w-md space-y-4">
        {/* Back to login */}
        <Link
          href="/auth/login"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to login
        </Link>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-3 mb-1">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600">
                <FileText className="h-5 w-5 text-white" />
              </div>
              <CardTitle>Restore Account Access</CardTitle>
            </div>
            <CardDescription>
              If your account was deactivated because you rejected the school agreement, enter your email below and we will send you a link to restore access. You will need to review and accept the agreement on your next login.
            </CardDescription>
          </CardHeader>

          <CardContent>
            {done && !confirmed ? (
              <div className="flex flex-col items-center gap-3 py-6 text-center">
                <CheckCircle2 className="h-12 w-12 text-green-500" />
                <p className="font-semibold text-gray-900 dark:text-white">Check your email</p>
                <p className="text-sm text-muted-foreground">
                  If that account was deactivated because of a rejected agreement, we have sent a link to its email address. The link is valid for 1 hour.
                </p>
              </div>
            ) : done ? (
              <div className="flex flex-col items-center gap-3 py-6 text-center">
                <CheckCircle2 className="h-12 w-12 text-green-500" />
                <p className="font-semibold text-gray-900 dark:text-white">Account Reactivated</p>
                <p className="text-sm text-muted-foreground">
                  Your account has been reactivated. Please log in — you will be asked to review and accept the school agreement before proceeding.
                </p>
                <Link href="/auth/login">
                  <Button className="mt-2">Go to Login</Button>
                </Link>
              </div>
            ) : token ? (
              <form onSubmit={handleSubmit} className="space-y-4">
                {error && (
                  <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
                )}
                <Button type="submit" disabled={loading} className="w-full">
                  {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Confirm and restore access
                </Button>
              </form>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="email">Your Email Address</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="name@school.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    disabled={loading}
                    autoFocus
                  />
                </div>

                {error && (
                  <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
                )}

                <Button
                  type="submit"
                  disabled={loading || !email.trim()}
                  className="w-full"
                >
                  {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Send restore link
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
