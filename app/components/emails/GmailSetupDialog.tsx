import { useState } from 'react'
import { Check, Copy, Mail, Terminal } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '~/components/ui/dialog'
import { Button } from '~/components/ui/button'

interface GmailSetupDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  isConfigured: boolean
}

const OAUTH_SCRIPT_CMD = `GMAIL_CLIENT_ID="your-client-id.apps.googleusercontent.com" \\
GMAIL_CLIENT_SECRET="GOCSPX-your-client-secret" \\
node scripts/gmail-oauth-setup.mjs`

const PG_CRON_SQL = `CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DELETE FROM vault.secrets WHERE name IN ('maison_app_url', 'maison_cron_secret');
SELECT vault.create_secret('https://your-maison-app.vercel.app', 'maison_app_url');
SELECT vault.create_secret('replace-with-your-cron-secret', 'maison_cron_secret');

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'maison-gmail-sweep-30m';

SELECT cron.schedule(
  'maison-gmail-sweep-30m',
  '*/30 * * * *',
  $$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'maison_app_url') || '/api/cron/gmail-sweep',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'maison_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
  $$
);`

export function GmailSetupDialog({
  open,
  onOpenChange,
  isConfigured,
}: GmailSetupDialogProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://your-maison-app.vercel.app'

  const curlSnippet = `curl -X POST "${origin}/api/cron/gmail-sweep" \\
  -H "Authorization: Bearer $CRON_SECRET" \\
  -H "Content-Type: application/json"`

  async function handleCopy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      setTimeout(() => setCopiedKey(null), 1800)
    } catch {
      // Ignore clipboard failure in restricted contexts
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border sm:max-w-2xl max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-primary" />
            <DialogTitle className="text-base font-semibold text-foreground">
              Gmail Sweep Setup (OAuth2 + Supabase pg_cron)
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-muted-foreground">
            Connect Maison&apos;s work Gmail once and run a 30-minute sweep via Supabase pg_cron
            (compatible with Vercel Hobby).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-xs">
          {/* Status indicator */}
          <div
            className={
              isConfigured
                ? 'rounded-md border border-[var(--state-success-border)] bg-[var(--state-success-bg)] px-3 py-2 text-[var(--state-success)] font-medium'
                : 'rounded-md border border-[var(--state-open-border)] bg-[var(--state-open-bg)] px-3 py-2 text-[var(--state-open)] font-medium'
            }
          >
            {isConfigured
              ? 'Gmail OAuth2 credentials are configured on this server.'
              : 'Gmail OAuth2 credentials are not set yet. Complete Steps 1–2 below.'}
          </div>

          {/* Step 1 */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-foreground">
                1. Obtain a Gmail OAuth2 Refresh Token
              </span>
              <button
                type="button"
                onClick={() => void handleCopy('oauth', OAUTH_SCRIPT_CMD)}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary px-2 py-1 text-[11px] font-medium text-foreground hover:bg-accent cursor-pointer"
              >
                {copiedKey === 'oauth' ? (
                  <>
                    <Check className="h-3 w-3 text-[var(--state-success)]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <p className="text-muted-foreground">
              Enable the Gmail API in Google Cloud Console, create an OAuth Client ID with redirect
              URI <code className="font-mono text-foreground">http://127.0.0.1:42813/oauth2callback</code>,
              then run locally:
            </p>
            <pre className="rounded-md border border-border bg-[var(--surface-subtle)] p-3 font-mono text-[11px] text-foreground overflow-x-auto">
              {OAUTH_SCRIPT_CMD}
            </pre>
          </div>

          {/* Step 2 */}
          <div className="space-y-1.5">
            <span className="font-semibold text-foreground block">
              2. Add Server-Only Environment Variables (Vercel + .env.local)
            </span>
            <p className="text-muted-foreground">
              Never prefix these with <code className="font-mono text-foreground">VITE_</code>:
            </p>
            <pre className="rounded-md border border-border bg-[var(--surface-subtle)] p-3 font-mono text-[11px] text-foreground overflow-x-auto">
{`CRON_SECRET=<strong-random-secret>
GMAIL_CLIENT_ID=<google-oauth-client-id>
GMAIL_CLIENT_SECRET=<google-oauth-client-secret>
GMAIL_REFRESH_TOKEN=<refresh-token-from-step-1>
GMAIL_USER_EMAIL=info@maisonglow.ca
ANTHROPIC_API_KEY=<optional-for-claude-classification>`}
            </pre>
          </div>

          {/* Step 3 */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-foreground">
                3. Schedule Every 30 Minutes via Supabase pg_cron + Vault
              </span>
              <button
                type="button"
                onClick={() => void handleCopy('sql', PG_CRON_SQL)}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary px-2 py-1 text-[11px] font-medium text-foreground hover:bg-accent cursor-pointer"
              >
                {copiedKey === 'sql' ? (
                  <>
                    <Check className="h-3 w-3 text-[var(--state-success)]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copy SQL
                  </>
                )}
              </button>
            </div>
            <p className="text-muted-foreground">
              Run once in Supabase SQL Editor (also saved in{' '}
              <code className="font-mono text-foreground">supabase/gmail-pg-cron.sql</code>):
            </p>
            <pre className="rounded-md border border-border bg-[var(--surface-subtle)] p-3 font-mono text-[11px] text-foreground overflow-x-auto max-h-52">
              {PG_CRON_SQL}
            </pre>
          </div>

          {/* Step 4 */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-foreground inline-flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5 text-muted-foreground" />
                4. Verify Cron Endpoint Manually
              </span>
              <button
                type="button"
                onClick={() => void handleCopy('curl', curlSnippet)}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary px-2 py-1 text-[11px] font-medium text-foreground hover:bg-accent cursor-pointer"
              >
                {copiedKey === 'curl' ? (
                  <>
                    <Check className="h-3 w-3 text-[var(--state-success)]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copy curl
                  </>
                )}
              </button>
            </div>
            <pre className="rounded-md border border-border bg-[var(--surface-subtle)] p-3 font-mono text-[11px] text-foreground overflow-x-auto">
              {curlSnippet}
            </pre>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="h-9 rounded-md text-xs cursor-pointer"
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
