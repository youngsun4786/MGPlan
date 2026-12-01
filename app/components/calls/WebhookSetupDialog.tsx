import { useMemo, useState } from 'react'
import { Check, Copy, KeyRound, Terminal, Webhook } from 'lucide-react'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog'
import { Button } from '~/components/ui/button'
import { MAISON_CATALOG_ID } from '~/lib/a2ui/catalog'
import { cn } from '~/lib/utils'

interface WebhookSetupDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

type ExampleTab = 'json' | 'multipart' | 'a2ui'

export function WebhookSetupDialog({
  open,
  onOpenChange,
}: WebhookSetupDialogProps) {
  const [activeTab, setActiveTab] = useState<ExampleTab>('json')
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const webhookUrl = useMemo(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}/api/webhooks/calls`
    }
    return '/api/webhooks/calls'
  }, [])

  const jsonCurlExample = useMemo(
    () =>
      `curl -X POST "${webhookUrl}" \\
  -H "Authorization: Bearer $PHONE_AGENT_WEBHOOK_SECRET" \\
  -H "Content-Type: application/json" \\
  -d '{
    "external_call_id": "phone-agent-call-001",
    "direction": "inbound",
    "caller_phone": "+14165550199",
    "caller_name": "Mina Park",
    "duration_seconds": 135,
    "transcript": "Hi, this is Mina Park. Could I book a 90-minute deep tissue massage this Friday afternoon?",
    "create_task": true
  }'`,
    [webhookUrl],
  )

  const multipartCurlExample = useMemo(
    () =>
      `curl -X POST "${webhookUrl}" \\
  -H "X-Webhook-Secret: $PHONE_AGENT_WEBHOOK_SECRET" \\
  -F "audio=@./recording.m4a;type=audio/mp4" \\
  -F "external_call_id=phone-agent-call-002" \\
  -F "direction=inbound" \\
  -F "caller_phone=+14165550199" \\
  -F "duration_seconds=92" \\
  -F "create_task=true"`,
    [webhookUrl],
  )

  const a2uiPayloadExample = useMemo(
    () =>
      JSON.stringify(
        {
          external_call_id: 'phone-agent-a2ui-003',
          direction: 'inbound',
          caller_phone: '+14165550199',
          caller_name: 'Mina Park',
          summary:
            'Requested a 90-minute deep tissue massage on Friday afternoon.',
          create_task: true,
          a2ui_messages: [
            {
              version: '1.0',
              createSurface: {
                surfaceId: 'remote_call_003',
                catalogId: MAISON_CATALOG_ID,
              },
            },
            {
              version: '1.0',
              updateComponents: {
                surfaceId: 'remote_call_003',
                components: [
                  {
                    id: 'root',
                    component: 'CallSummaryCard',
                    direction: 'inbound',
                    callerName: { '@path': '/callerName' },
                    callerPhone: { '@path': '/callerPhone' },
                    summary: { '@path': '/summary' },
                    intent: { '@path': '/intent' },
                    status: 'Completed',
                  },
                ],
              },
            },
            {
              version: '1.0',
              updateDataModel: {
                surfaceId: 'remote_call_003',
                path: '/',
                value: {
                  callerName: 'Mina Park',
                  callerPhone: '(416) 555-0199',
                  summary:
                    'Requested a 90-minute deep tissue massage on Friday afternoon.',
                  intent: 'New Booking',
                },
              },
            },
          ],
        },
        null,
        2,
      ),
    [],
  )

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      toast.success('Copied to clipboard')
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current))
      }, 2000)
    } catch {
      toast.error('Unable to copy to clipboard')
    }
  }

  const activeSnippet =
    activeTab === 'json'
      ? jsonCurlExample
      : activeTab === 'multipart'
        ? multipartCurlExample
        : a2uiPayloadExample

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl bg-card border border-border max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Webhook className="h-4 w-4 text-primary" />
            Work Phone AI Webhook Setup
          </DialogTitle>
          <DialogDescription>
            Point your personal work-phone AI agent to this endpoint to
            automatically transcribe, summarize, match customers, and create
            Control Tower tasks.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Webhook Endpoint (POST)
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-border/70 bg-background/70 px-3 py-2">
              <span className="rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-primary">
                POST
              </span>
              <code className="flex-1 truncate font-mono text-xs text-foreground">
                {webhookUrl}
              </code>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 gap-1 text-xs"
                onClick={() => copyText('url', webhookUrl)}
              >
                {copiedKey === 'url' ? (
                  <Check className="h-3.5 w-3.5 text-[var(--state-success)]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                Copy
              </Button>
            </div>
          </div>

          <div className="rounded-xl border border-border/60 bg-secondary/20 p-3 space-y-2 text-xs">
            <div className="flex items-center gap-1.5 font-medium text-foreground">
              <KeyRound className="h-3.5 w-3.5 text-primary" />
              Authentication &amp; Idempotency
            </div>
            <ul className="space-y-1 text-muted-foreground list-disc pl-4">
              <li>
                Send either{' '}
                <code className="font-mono text-foreground">
                  Authorization: Bearer &lt;PHONE_AGENT_WEBHOOK_SECRET&gt;
                </code>{' '}
                or{' '}
                <code className="font-mono text-foreground">
                  X-Webhook-Secret: &lt;PHONE_AGENT_WEBHOOK_SECRET&gt;
                </code>
                .
              </li>
              <li>
                Include a stable{' '}
                <code className="font-mono text-foreground">external_call_id</code>{' '}
                for idempotent retries (replays return HTTP 200 without creating
                duplicate tasks).
              </li>
              <li>
                Configure optional server-only{' '}
                <code className="font-mono text-foreground">OPENAI_API_KEY</code>{' '}
                (Whisper) and{' '}
                <code className="font-mono text-foreground">ANTHROPIC_API_KEY</code>{' '}
                (Claude); heuristic summarization runs automatically as fallback.
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 rounded-xl border border-border/60 bg-secondary/30 p-1">
                {(
                  [
                    { id: 'json', label: 'JSON Transcript' },
                    { id: 'multipart', label: 'Multipart Audio' },
                    { id: 'a2ui', label: 'Native A2UI v1.0' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      'rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                      activeTab === tab.id
                        ? 'bg-primary/20 text-primary'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1.5 text-xs"
                onClick={() => copyText(activeTab, activeSnippet)}
              >
                {copiedKey === activeTab ? (
                  <Check className="h-3.5 w-3.5 text-[var(--state-success)]" />
                ) : (
                  <Terminal className="h-3.5 w-3.5" />
                )}
                Copy snippet
              </Button>
            </div>

            <pre className="overflow-x-auto rounded-xl border border-border/70 bg-background/80 p-3.5 font-mono text-[11px] leading-relaxed text-foreground/90">
              <code>{activeSnippet}</code>
            </pre>
          </div>
        </div>

        <DialogFooter showCloseButton />
      </DialogContent>
    </Dialog>
  )
}
