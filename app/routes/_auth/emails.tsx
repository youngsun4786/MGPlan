import { useCallback, useEffect, useMemo, useState } from 'react'
import { createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'
import type { ActionPayload } from '@a2ui/web_core/v1_0'
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Mail,
  Paperclip,
  RefreshCw,
  Search,
  Settings2,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  fetchEmailDashboard,
  promoteEmailToTask,
  triggerManualGmailSweep,
  type EmailRecordWithLinks,
} from '~/server/emails'
import {
  buildEmailSummarySurface,
  buildEmailSweepsKpiSurface,
} from '~/lib/a2ui/surfaces'
import { MaisonA2uiSurface } from '~/components/a2ui/MaisonA2uiSurface'
import { GmailSetupDialog } from '~/components/emails/GmailSetupDialog'
import { Button } from '~/components/ui/button'
import {
  EMAIL_CATEGORY_LABELS,
  EMAIL_SWEEP_STATUS_LABELS,
  EMAIL_TRIAGE_STATUS_LABELS,
  type EmailCategory,
  type EmailTriageStatus,
} from '~/lib/constants'
import { supabaseBrowserClient } from '~/lib/supabase.browser'
import { cn, formatRelativeTime } from '~/lib/utils'

export const Route = createFileRoute('/_auth/emails')({
  loader: async () => {
    return fetchEmailDashboard()
  },
  component: EmailsPage,
})

type TriageFilter = 'all' | EmailTriageStatus

const TRIAGE_TABS: Array<{ value: TriageFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'task_created', label: 'Tasks Created' },
  { value: 'promoted', label: 'Promoted' },
  { value: 'skipped', label: 'Skipped' },
  { value: 'failed', label: 'Failed' },
]

function EmailsPage() {
  const { records, runs, kpis, isConfigured } = Route.useLoaderData()
  const navigate = useNavigate()
  const router = useRouter()

  const [search, setSearch] = useState('')
  const [triageFilter, setTriageFilter] = useState<TriageFilter>('all')
  const [categoryFilter, setCategoryFilter] = useState<'all' | EmailCategory>('all')
  const [runsOpen, setRunsOpen] = useState(false)
  const [setupOpen, setSetupOpen] = useState(false)
  const [sweeping, setSweeping] = useState(false)
  const [promotingId, setPromotingId] = useState<string | null>(null)
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set())

  // Live updates when pg_cron or another staff member runs a sweep
  useEffect(() => {
    const channel = supabaseBrowserClient
      .channel('maison-email-sweeps')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'email_records' },
        () => void router.invalidate(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'email_sweep_runs' },
        () => void router.invalidate(),
      )
      .subscribe()

    return () => {
      void supabaseBrowserClient.removeChannel(channel)
    }
  }, [router])

  const kpiMessages = useMemo(() => buildEmailSweepsKpiSurface(kpis), [kpis])

  const handleKpiAction = useCallback((action: ActionPayload) => {
    if (action.name !== 'filter_triage') return
    const nextStatus = action.context?.status
    if (
      nextStatus === 'all' ||
      nextStatus === 'task_created' ||
      nextStatus === 'skipped' ||
      nextStatus === 'promoted' ||
      nextStatus === 'failed'
    ) {
      setTriageFilter(nextStatus)
    }
  }, [])

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase()
    return records.filter((rec) => {
      if (triageFilter !== 'all' && rec.triage_status !== triageFilter) {
        return false
      }
      if (categoryFilter !== 'all' && rec.category !== categoryFilter) {
        return false
      }
      if (q) {
        const hay = [
          rec.subject,
          rec.sender_name ?? '',
          rec.sender_email,
          rec.summary ?? '',
          rec.relevance_reason ?? '',
        ]
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [records, triageFilter, categoryFilter, search])

  async function handleManualSweep() {
    setSweeping(true)
    try {
      const result = await triggerManualGmailSweep({ data: {} })
      if (result.skippedBecauseRunning) {
        toast.info('A Gmail sweep is already in progress.')
      } else if (result.run.status === 'failed') {
        toast.error(result.run.error_message || 'Gmail sweep failed.')
      } else {
        toast.success(
          `Swept ${result.run.messages_scanned} email(s): ${result.run.tasks_created} task(s) created, ${result.run.skipped_count} skipped.`,
        )
      }
      void router.invalidate()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to sweep Gmail'
      toast.error(msg)
    } finally {
      setSweeping(false)
    }
  }

  const handlePromote = useCallback(
    async (emailRecordId: string) => {
      setPromotingId(emailRecordId)
      try {
        const res = await promoteEmailToTask({ data: { emailRecordId } })
        if (res.deduplicated) {
          toast.info('This email is already linked to a request.')
        } else {
          toast.success('Promoted email to Requests Queue.')
        }
        void router.invalidate()
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to promote email'
        toast.error(msg)
      } finally {
        setPromotingId(null)
      }
    },
    [router],
  )

  const handleEmailAction = useCallback(
    (action: ActionPayload) => {
      if (action.name === 'open_task') {
        void navigate({ to: '/' })
      } else if (action.name === 'open_customer') {
        const customerId = action.context?.customerId
        if (typeof customerId === 'string' && customerId) {
          void navigate({
            to: '/customers/$customerId',
            params: { customerId },
          })
        }
      } else if (action.name === 'promote_to_task') {
        const emailRecordId = action.context?.emailRecordId
        if (typeof emailRecordId === 'string' && emailRecordId) {
          void handlePromote(emailRecordId)
        }
      }
    },
    [navigate, handlePromote],
  )

  function toggleExpanded(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <main className="flex flex-col min-h-full">
      {/* 64px architectural header */}
      <header className="h-16 px-5 lg:px-8 border-b border-border bg-background flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Email Sweeps
        </h1>
        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => setSetupOpen(true)}
            className="h-9 rounded-md px-3 gap-1.5 text-xs font-medium bg-card border-input cursor-pointer"
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Setup Guide</span>
          </Button>
          <Button
            type="button"
            disabled={sweeping}
            onClick={() => void handleManualSweep()}
            className="bg-primary text-primary-foreground hover:bg-primary/90 h-9 rounded-md px-3.5 gap-1.5 text-sm font-medium cursor-pointer"
          >
            <RefreshCw className={cn('h-4 w-4', sweeping && 'animate-spin')} />
            <span>{sweeping ? 'Sweeping...' : 'Sweep Gmail Now'}</span>
          </Button>
        </div>
      </header>

      {/* Flush 4-column A2UI v1.0 status strip */}
      <section aria-label="Email Sweep KPIs">
        <MaisonA2uiSurface messages={kpiMessages} onAction={handleKpiAction} />
      </section>

      {!isConfigured && (
        <div className="px-5 lg:px-8 py-3 border-b border-border bg-[var(--state-open-bg)] flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[var(--state-open)] font-medium">
            Gmail OAuth2 credentials are not configured yet. Connect the work Gmail inbox to enable
            30-minute automatic sweeps.
          </div>
          <button
            type="button"
            onClick={() => setSetupOpen(true)}
            className="text-xs font-semibold text-[var(--state-open)] underline cursor-pointer"
          >
            Open Setup Guide
          </button>
        </div>
      )}

      {/* Compact single-row filter bar */}
      <div className="sticky top-14 md:top-0 z-[5] bg-background border-b border-border">
        <div className="px-5 lg:px-8 py-3 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-[320px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search sender, subject, or summary..."
                aria-label="Search swept emails"
                className="w-full h-8.5 text-sm pl-8.5 pr-3 rounded-md bg-card border border-input text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary transition-colors"
              />
            </div>

            <div
              role="group"
              aria-label="Filter by triage status"
              className="inline-flex flex-wrap rounded-md border border-input bg-card divide-x divide-border overflow-hidden"
            >
              {TRIAGE_TABS.map((tab) => {
                const active = triageFilter === tab.value
                return (
                  <button
                    key={tab.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTriageFilter(tab.value)}
                    className={cn(
                      'px-2.5 h-8.5 text-xs font-medium transition-colors cursor-pointer',
                      active
                        ? 'bg-foreground text-background'
                        : 'text-muted-foreground hover:text-foreground hover:bg-secondary/60',
                    )}
                  >
                    {tab.label}
                  </button>
                )
              })}
            </div>

            <select
              aria-label="Filter by email category"
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as 'all' | EmailCategory)
              }
              className="h-8.5 px-2.5 rounded-md border border-input bg-card text-xs font-medium text-foreground"
            >
              <option value="all">All Categories</option>
              {(Object.keys(EMAIL_CATEGORY_LABELS) as EmailCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {EMAIL_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setRunsOpen((v) => !v)}
              aria-expanded={runsOpen}
              className={cn(
                'ml-auto inline-flex items-center gap-1.5 h-8.5 px-2.5 rounded-md border text-xs font-medium transition-colors cursor-pointer',
                runsOpen
                  ? 'border-foreground bg-secondary text-foreground'
                  : 'border-input bg-card text-muted-foreground hover:text-foreground',
              )}
            >
              <Clock className="h-3.5 w-3.5" />
              <span>Sweep History ({runs.length})</span>
            </button>
          </div>

          {/* Collapsible recent sweep runs log */}
          {runsOpen && (
            <div className="pt-2.5 border-t border-border overflow-x-auto">
              {runs.length === 0 ? (
                <p className="text-xs text-muted-foreground py-1">
                  No sweep runs recorded yet.
                </p>
              ) : (
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th className="py-1.5 pr-4 font-medium">Started</th>
                      <th className="py-1.5 pr-4 font-medium">Trigger</th>
                      <th className="py-1.5 pr-4 font-medium">Status</th>
                      <th className="py-1.5 pr-4 font-medium text-right">Scanned</th>
                      <th className="py-1.5 pr-4 font-medium text-right">Tasks</th>
                      <th className="py-1.5 pr-4 font-medium text-right">Skipped</th>
                      <th className="py-1.5 font-medium">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {runs.map((run) => (
                      <tr key={run.id} className="text-foreground">
                        <td className="py-1.5 pr-4 tabular-nums whitespace-nowrap">
                          {formatRelativeTime(run.started_at)}
                        </td>
                        <td className="py-1.5 pr-4 capitalize">{run.trigger_type}</td>
                        <td className="py-1.5 pr-4">
                          {EMAIL_SWEEP_STATUS_LABELS[run.status]}
                        </td>
                        <td className="py-1.5 pr-4 text-right tabular-nums">
                          {run.messages_scanned}
                        </td>
                        <td className="py-1.5 pr-4 text-right tabular-nums font-medium text-primary">
                          {run.tasks_created}
                        </td>
                        <td className="py-1.5 pr-4 text-right tabular-nums text-muted-foreground">
                          {run.skipped_count}
                        </td>
                        <td className="py-1.5 text-muted-foreground truncate max-w-[260px]">
                          {run.error_message || run.query_used}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Hairline-divided A2UI Email Triage Feed */}
      <div className="flex-1">
        {filteredRecords.length === 0 ? (
          <div className="px-5 lg:px-8 py-14 text-center">
            <div className="mx-auto h-10 w-10 rounded-md border border-border bg-secondary flex items-center justify-center mb-3">
              <Mail className="h-5 w-5 text-muted-foreground" />
            </div>
            <h2 className="text-sm font-semibold text-foreground">
              {records.length === 0 ? 'No swept emails yet' : 'No emails match your filters'}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground max-w-md mx-auto">
              {records.length === 0
                ? 'Run a manual Gmail sweep or enable the 30-minute Supabase pg_cron schedule to triage GoDaddy website forms, customer emails, and purchase orders automatically.'
                : 'Try clearing the search query or switching triage status.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border border-b border-border">
            {filteredRecords.map((record) => (
              <EmailRecordRow
                key={record.id}
                record={record}
                expanded={expandedIds.has(record.id)}
                promoting={promotingId === record.id}
                onToggleExpand={() => toggleExpanded(record.id)}
                onAction={handleEmailAction}
              />
            ))}
          </div>
        )}
      </div>

      <GmailSetupDialog
        open={setupOpen}
        onOpenChange={setSetupOpen}
        isConfigured={isConfigured}
      />
    </main>
  )
}

function EmailRecordRow({
  record,
  expanded,
  promoting,
  onToggleExpand,
  onAction,
}: {
  record: EmailRecordWithLinks
  expanded: boolean
  promoting: boolean
  onToggleExpand: () => void
  onAction: (action: ActionPayload) => void
}) {
  const messages = useMemo(
    () =>
      buildEmailSummarySurface({
        id: record.id,
        sender_name: record.sender_name,
        sender_email: record.sender_email,
        subject: record.subject,
        received_label: formatRelativeTime(record.received_at),
        category: record.category,
        triage_status: record.triage_status,
        summary: record.summary,
        relevance_reason: record.relevance_reason,
        confidence: record.confidence,
        task_id: record.task_id,
        customer_id: record.customer_id,
      }),
    [record],
  )

  return (
    <article
      className={cn(
        'px-5 lg:px-8 py-4 bg-card even:bg-[var(--surface-row-alt)] transition-colors',
        promoting && 'opacity-60 pointer-events-none',
      )}
    >
      <MaisonA2uiSurface messages={messages} onAction={onAction} />

      <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground cursor-pointer"
        >
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
          <span>{expanded ? 'Hide email excerpt' : 'Inspect email excerpt'}</span>
        </button>

        {record.attachment_names.length > 0 && (
          <span className="inline-flex items-center gap-1">
            <Paperclip className="h-3 w-3" />
            <span>{record.attachment_names.join(', ')}</span>
          </span>
        )}

        {record.error_message && (
          <span className="text-[var(--state-danger)] font-medium">
            {EMAIL_TRIAGE_STATUS_LABELS[record.triage_status]}: {record.error_message}
          </span>
        )}
      </div>

      {expanded && (
        <div className="mt-2.5 rounded-md border border-border bg-[var(--surface-subtle)] p-3 text-xs text-foreground/90 whitespace-pre-wrap leading-relaxed max-w-[75ch] max-h-60 overflow-y-auto">
          {record.body_text || record.snippet || 'No email body available.'}
        </div>
      )}
    </article>
  )
}
