import { useState } from 'react'
import { createFileRoute, redirect, useSearch, Link } from '@tanstack/react-router'
import { supabaseBrowserClient } from '~/lib/supabase.browser'
import { getCurrentUser } from '~/server/auth'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'

export const Route = createFileRoute('/login')({
  validateSearch: (search: Record<string, unknown>) => ({
    expired: search.expired === 'true' ? ('true' as const) : undefined,
  }),
  beforeLoad: async () => {
    const user = await getCurrentUser()
    if (user) throw redirect({ to: '/' })
  },
  component: LoginPage,
})

function LoginPage() {
  const { expired } = useSearch({ from: '/login' })
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    const formData = new FormData(e.currentTarget)
    const email = formData.get('email') as string
    const password = formData.get('password') as string

    const { error: authError } = await supabaseBrowserClient.auth.signInWithPassword({
      email,
      password,
    })

    if (authError) {
      setError('Invalid email or password')
      setLoading(false)
      return
    }

    window.location.href = '/'
  }

  return (
    <div className="min-h-screen bg-sidebar flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-[400px] bg-card border border-border rounded-md p-8">
        <div className="flex items-center justify-between pb-6 border-b border-border">
          <div className="flex items-center gap-2">
            <img
              src="/maison-logo.png"
              alt=""
              aria-hidden="true"
              width={26}
              height={26}
              decoding="async"
              className="h-6.5 w-6.5 shrink-0 object-contain"
            />
            <span className="text-lg font-semibold tracking-tight text-foreground">
              Maison
            </span>
          </div>
          <span className="text-xs text-muted-foreground">Studio Desk</span>
        </div>

        <h1 className="mt-6 text-xl font-semibold tracking-tight text-foreground">
          Sign in
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Access customer requests, phone call logs, and CAD store credits.
        </p>

        {expired === 'true' && (
          <div className="mt-4 rounded-md bg-[var(--state-danger-bg)] border border-[var(--state-danger-border)] px-3 py-2">
            <p className="text-xs font-medium text-[var(--state-danger)]">
              Your session expired. Please sign in again.
            </p>
          </div>
        )}

        <form onSubmit={handleLogin} className="mt-6 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="login-email" className="text-xs font-medium text-foreground">
              Email
            </label>
            <Input
              id="login-email"
              name="email"
              type="email"
              placeholder="staff@maison.ca"
              required
              className="h-10 bg-card border-input rounded-md"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="login-password" className="text-xs font-medium text-foreground">
              Password
            </label>
            <Input
              id="login-password"
              name="password"
              type="password"
              placeholder="••••••••"
              required
              className="h-10 bg-card border-input rounded-md"
            />
          </div>

          {error && (
            <div className="rounded-md bg-[var(--state-danger-bg)] border border-[var(--state-danger-border)] px-3 py-2">
              <p className="text-xs font-medium text-[var(--state-danger)]">{error}</p>
            </div>
          )}

          <Button
            type="submit"
            disabled={loading}
            className="h-10 w-full rounded-md bg-primary text-primary-foreground font-medium hover:bg-primary/90 cursor-pointer"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </Button>
        </form>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Need a staff account?{' '}
          <Link to="/signup" className="font-medium text-primary hover:underline">
            Create one
          </Link>
        </p>
      </div>
    </div>
  )
}
