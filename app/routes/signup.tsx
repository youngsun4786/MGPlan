import { useState } from 'react'
import { createFileRoute, redirect, Link } from '@tanstack/react-router'
import { Mail } from 'lucide-react'
import { getCurrentUser, signUpUser } from '~/server/auth'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'

export const Route = createFileRoute('/signup')({
  beforeLoad: async () => {
    const user = await getCurrentUser()
    if (user) throw redirect({ to: '/' })
  },
  component: SignupPage,
})

function SignupPage() {
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)

  async function handleSignup(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const formData = new FormData(e.currentTarget)
    const firstName = (formData.get('firstName') as string).trim()
    const lastName = (formData.get('lastName') as string).trim()
    const email = (formData.get('email') as string).trim()
    const password = formData.get('password') as string
    const confirmPassword = formData.get('confirmPassword') as string

    if (password !== confirmPassword) {
      setError('Passwords do not match')
      setLoading(false)
      return
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters')
      setLoading(false)
      return
    }

    const result = await signUpUser({
      data: { email, password, firstName, lastName },
    })

    if (!result.success) {
      setError(result.error)
      setLoading(false)
      return
    }

    setSuccess(true)
    setLoading(false)
  }

  if (success) {
    return (
      <div className="min-h-screen bg-sidebar flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-[400px] bg-card border border-border rounded-md p-8 text-center">
          <div className="mx-auto h-11 w-11 rounded-md border border-border bg-secondary flex items-center justify-center mb-4">
            <Mail className="h-5 w-5 text-primary" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Check your email
          </h1>
          <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
            We sent a confirmation link to your email address. Open it to activate your staff account.
          </p>
          <Link
            to="/login"
            search={{ expired: undefined }}
            className="mt-6 inline-flex items-center text-sm font-medium text-primary hover:underline"
          >
            Back to Sign In
          </Link>
        </div>
      </div>
    )
  }

  const inputClasses = 'h-10 bg-card border-input rounded-md'

  return (
    <div className="min-h-screen bg-sidebar flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-[420px] bg-card border border-border rounded-md p-8">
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
          Create a staff account
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Sign up with an authorized Maison team email address.
        </p>

        <form onSubmit={handleSignup} className="mt-6 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="signup-first" className="text-xs font-medium text-foreground">
                First name
              </label>
              <Input
                id="signup-first"
                name="firstName"
                type="text"
                placeholder="Jane"
                required
                className={inputClasses}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="signup-last" className="text-xs font-medium text-foreground">
                Last name
              </label>
              <Input
                id="signup-last"
                name="lastName"
                type="text"
                placeholder="Kim"
                required
                className={inputClasses}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="signup-email" className="text-xs font-medium text-foreground">
              Email
            </label>
            <Input
              id="signup-email"
              name="email"
              type="email"
              placeholder="staff@maison.ca"
              required
              className={inputClasses}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="signup-password" className="text-xs font-medium text-foreground">
              Password
            </label>
            <Input
              id="signup-password"
              name="password"
              type="password"
              placeholder="••••••••"
              required
              minLength={6}
              className={inputClasses}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="signup-confirm" className="text-xs font-medium text-foreground">
              Confirm password
            </label>
            <Input
              id="signup-confirm"
              name="confirmPassword"
              type="password"
              placeholder="••••••••"
              required
              minLength={6}
              className={inputClasses}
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
            {loading ? 'Creating account...' : 'Create Account'}
          </Button>
        </form>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Already have an account?{' '}
          <Link
            to="/login"
            search={{ expired: undefined }}
            className="font-medium text-primary hover:underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  )
}
