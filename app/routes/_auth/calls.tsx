import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import type { ActionPayload } from '@a2ui/web_core/v1_0'
import {
  CalendarClock,
  ChevronDown,
  ChevronUp,
  FileText,
  Headphones,
  Loader2,
  PhoneCall,
  Plus,
  RefreshCw,
  Search,
  SearchX,
  Tag,
  Webhook,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { MaisonA2uiSurface } from '~/components/a2ui/MaisonA2uiSurface'
import { buildCallSummarySurface } from '~/lib/a2ui/surfaces'
import { buildCallsKpiSurface } from '~/components/calls/calls-kpi-surface'
import { ManualCallModal } from '~/components/calls/ManualCallModal'
import { WebhookSetupDialog } from '~/components/calls/WebhookSetupDialog'
import { Button } from '~/components/ui/button'
import { supabaseBrowserClient } from '~/lib/supabase.browser'
import {
  CALL_PROCESSING_STATUS,
  CALL_PROCESSING_STATUS_LABELS,
  REQUEST_TYPE_LABELS,
  TASK_STATUS_LABELS,
  type CallDirection,
  type CallProcessingStatus,
  type RequestType,
} from '~/lib/constants'
import { formatPhone } from '~/lib/phone'
import { cn } from '~/lib/utils'
import {
  fetchCallRecords,
  reanalyzeCallRecord,
  type CallRecordWithRelations,
} from '~/server/calls'

export const Route = createFileRoute('/_auth/calls')({
  loader: async () => {
    const calls = await fetchCallRecords()
    return { calls }
  },
  component: CallsPage,
})

interface ExtractedCallMetadata {
  request_type?: RequestType
  service?: string | null
  preferred_datetime?: string | null
  intent?: string | null
  action_items?: string[]
  confidence?: number
  provider?: string
}

function parseExtractedData(raw: unknown): ExtractedCallMetadata | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const obj = raw as Record<string, unknown>
  return {
    request_type:
      typeof obj.request_type === 'string'
        ? (obj.request_type as RequestType)
        : undefined,
    service: typeof obj.service === 'string' ? obj.service : null,
    preferred_datetime:
      typeof obj.preferred_datetime === 'string'
        ? obj.preferred_datetime
        : null,
    intent: typeof obj.intent === 'string' ? obj.intent : null,
    action_items: Array.isArray(obj.action_items)
      ? obj.action_items.filter(
          (item): item is string =>
            typeof item === 'string' && item.trim().length > 0,
        )
      : undefined,
    confidence:
      typeof obj.confidence === 'number' && Number.isFinite(obj.confidence)
        ? obj.confidence
        : undefined,
    provider: typeof obj.provider === 'string' ? obj.provider : undefined,
  }
}

function formatRecordedAt(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('en-CA', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

type DirectionFilter = 'all' | CallDirection
type StatusFilter = 'all' | CallProcessingStatus

function CallsPage() {
  const { calls: initialCalls } = Route.useLoaderData()
  const navigate = useNavigate()

  const [calls, setCalls] = useState<CallRecordWithRelations[]>(initialCalls)
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [search, setSearch] = useState('')

  const [manualModalOpen, setManualModalOpen] = useState(false)
  const [webhookDialogOpen, setWebhookDialogOpen] = useState(false)
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const [reanalyzingId, setReanalyzingId] = useState<string | null>(null)

  const refreshTimerRef = useRef<number | null>(null)

  useEffect(() => {
    setCalls(initialCalls)
  }, [initialCalls])

  const refreshCalls = useCallback(async () => {
    try {
      const latest = await fetchCallRecords()
      setCalls(latest)
    } catch (err) {
      console.error('[calls] Failed to refresh calls:', err)
    }
  }, [])

  useEffect(() => {
    const channel = supabaseBrowserClient
      .channel('call_records:all')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'call_records' },
        () => {
          if (refreshTimerRef.current !== null) {
            window.clearTimeout(refreshTimerRef.current)
          }
          refreshTimerRef.current = window.setTimeout(() => {
            refreshTimerRef.current = null
            void refreshCalls()
          }, 250)
        },
      )
      .subscribe()

    return () => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current)
      }
      supabaseBrowserClient.removeChannel(channel)
    }
  }, [refreshCalls])

  const kpiMetrics = useMemo(() => {
    let inboundCalls = 0
    let outboundCalls = 0
    let linkedTasks = 0
    for (const call of calls) {
      if (call.direction === 'inbound') inboundCalls += 1
      if (call.direction === 'outbound') outboundCalls += 1
      if (call.task_id) linkedTasks += 1
    }
    return {
      totalCalls: calls.length,
      inboundCalls,
      outboundCalls,
      linkedTasks,
    }
  }, [calls])

  const kpiMessages = useMemo(
    () => buildCallsKpiSurface(kpiMetrics),
    [kpiMetrics],
  )

  const filteredCalls = useMemo(() => {
    const query = search.trim().toLowerCase()
    return calls.filter((call) => {
      if (directionFilter !== 'all' && call.direction !== directionFilter) {
        return false
      }
      if (statusFilter !== 'all' && call.processing_status !== statusFilter) {
        return false
      }
      if (!query) return true

      const extracted = parseExtractedData(call.extracted_data)
      const haystack = [
        call.caller_name,
        call.caller_phone,
        formatPhone(call.caller_phone),
        call.customer?.name,
        call.summary,
        call.transcript,
        extracted?.service,
        extracted?.intent,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()

      return haystack.includes(query)
    })
  }, [calls, directionFilter, statusFilter, search])

  const hasActiveFilters =
    directionFilter !== 'all' ||
    statusFilter !== 'all' ||
    search.trim().length > 0

  function clearFilters() {
    setDirectionFilter('all')
    setStatusFilter('all')
    setSearch('')
  }

  function handleSurfaceAction(action: ActionPayload) {
    if (action.name === 'filter_direction') {
      const nextDirection = action.context?.direction
      if (
        nextDirection === 'all' ||
        nextDirection === 'inbound' ||
        nextDirection === 'outbound'
      ) {
        setDirectionFilter(nextDirection)
      }
      return
    }

    if (action.name === 'open_task') {
      void navigate({ to: '/' })
      return
    }

    if (action.name === 'open_customer') {
      const customerId = action.context?.customerId
      if (typeof customerId === 'string' && customerId.trim()) {
        void navigate({
          to: '/customers/$customerId' as never,
          params: { customerId } as never,
        })
      }
      return
    }

    if (action.name === 'navigate') {
      const to = action.context?.to
      if (typeof to === 'string' && to.startsWith('/')) {
        void navigate({ to: to as never })
      }
    }
  }

  function handleCallIngested(created: CallRecordWithRelations) {
    setCalls((prev) => {
      const deduped = prev.filter((item) => item.id !== created.id)
      return [created, ...deduped]
    })
  }

  async function handleReanalyze(callId: string) {
    setReanalyzingId(callId)
    try {
      const updated = await reanalyzeCallRecord({ data: { id: callId } })
      setCalls((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      )
      toast.success('AI summary and extracted fields refreshed.')
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to re-analyze call.'
      toast.error(msg)
    } finally {
      setReanalyzingId(null)
    }
  }

  function toggleTranscript(callId: string) {
    setExpandedIds((prev) => ({ ...prev, [callId]: !prev[callId] }))
  }

  return (
    <main className="flex flex-col min-h-full">
      {/* 64px header */}
      <header className="h-16 px-5 lg:px-8 border-b border-border bg-background flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Phone Calls
        </h1>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            className="h-9 rounded-md px-3 gap-1.5 text-sm font-medium cursor-pointer"
            onClick={() => setWebhookDialogOpen(true)}
          >
            <Webhook className="h-4 w-4 text-muted-foreground" />
            <span>Webhook Setup</span>
          </Button>
          <Button
            type="button"
            className="bg-primary text-primary-foreground hover:bg-primary/90 h-9 rounded-md px-3.5 gap-1.5 text-sm font-medium cursor-pointer"
            onClick={() => setManualModalOpen(true)}
          >
            <Plus className="h-4 w-4" />
            <span>Log / Upload Call</span>
          </Button>
        </div>
      </header>

      {/* Flush A2UI v1.0 KPI strip */}
      <section aria-label="Phone call summary metrics">
        <MaisonA2uiSurface
          messages={kpiMessages}
          onAction={handleSurfaceAction}
        />
      </section>

      {/* Compact single-row filter bar */}
      <div className="px-5 lg:px-8 py-3 border-b border-border bg-background flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-[340px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search caller, phone, summary, or transcript..."
            className="w-full h-8.5 text-sm pl-8.5 pr-8 rounded-md bg-card border border-input text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary transition-colors"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="inline-flex rounded-md border border-input bg-card divide-x divide-border overflow-hidden">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'inbound', label: 'Incoming' },
              { id: 'outbound', label: 'Outgoing' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setDirectionFilter(opt.id)}
              className={cn(
                'px-3 h-8.5 text-xs font-medium transition-colors cursor-pointer',
                directionFilter === opt.id
                  ? 'bg-foreground text-background'
                  : 'text-muted-foreground hover:text-foreground hover:bg-secondary/60',
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter by processing status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
          className="h-8.5 rounded-md border border-input bg-card px-2.5 text-xs font-medium text-foreground focus:outline-none focus:border-primary"
        >
          <option value="all">All statuses</option>
          {Object.values(CALL_PROCESSING_STATUS).map((status) => (
            <option key={status} value={status}>
              {CALL_PROCESSING_STATUS_LABELS[status]}
            </option>
          ))}
        </select>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="ml-auto inline-flex items-center gap-1 h-8.5 px-2.5 rounded-md text-xs font-medium text-destructive hover:bg-[var(--state-danger-bg)] transition-colors cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            Clear
          </button>
        )}
      </div>

      {/* Call Feed */}
      {calls.length === 0 ? (
        <div className="py-20 px-4 flex flex-col items-center text-center">
          <div className="h-11 w-11 rounded-md border border-border bg-card flex items-center justify-center mb-3">
            <PhoneCall className="h-5 w-5 text-muted-foreground" />
          </div>
          <h2 className="text-base font-semibold tracking-tight text-foreground">
            No phone calls recorded yet
          </h2>
          <p className="text-sm text-muted-foreground mt-1 max-w-md">
            Connect your work-phone AI webhook or upload a recording to generate A2UI call summaries, customer links, and tasks automatically.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 mt-5">
            <Button
              type="button"
              className="bg-primary text-primary-foreground hover:bg-primary/90 h-9 rounded-md gap-1.5 cursor-pointer"
              onClick={() => setManualModalOpen(true)}
            >
              <Plus className="h-4 w-4" />
              Log / Upload Call
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-9 rounded-md gap-1.5 cursor-pointer"
              onClick={() => setWebhookDialogOpen(true)}
            >
              <Webhook className="h-4 w-4" />
              Webhook Setup
            </Button>
          </div>
        </div>
      ) : filteredCalls.length === 0 ? (
        <div className="py-20 px-4 flex flex-col items-center text-center">
          <div className="h-11 w-11 rounded-md border border-border bg-card flex items-center justify-center mb-3">
            <SearchX className="h-5 w-5 text-muted-foreground" />
          </div>
          <h2 className="text-base font-semibold text-foreground">No matching calls</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Try adjusting your direction, status, or search query.
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-4 text-sm font-medium text-primary hover:underline cursor-pointer"
          >
            Clear all filters
          </button>
        </div>
      ) : (
        <div className="divide-y divide-border bg-card border-b border-border pb-16">
          {filteredCalls.map((call) => {
            const extracted = parseExtractedData(call.extracted_data)
            const audioUrl = call.signed_audio_url || call.audio_url
            const isExpanded = Boolean(expandedIds[call.id])
            const isReanalyzing = reanalyzingId === call.id
            const hasRemoteA2ui =
              Array.isArray(call.a2ui_messages) && call.a2ui_messages.length > 0

            const surfaceMessages = buildCallSummarySurface({
              id: call.id,
              direction: call.direction,
              caller_name:
                call.customer?.name ||
                call.caller_name ||
                formatPhone(call.caller_phone) ||
                call.caller_phone,
              caller_phone: formatPhone(call.caller_phone) || call.caller_phone,
              duration_seconds: call.duration_seconds,
              summary: call.summary,
              processing_status: call.processing_status,
              intent:
                extracted?.intent ||
                (extracted?.request_type
                  ? REQUEST_TYPE_LABELS[extracted.request_type]
                  : null),
              task_id: call.task_id,
              customer_id: call.customer_id,
              a2ui_messages: call.a2ui_messages,
            })

            return (
              <article
                key={call.id}
                className="px-5 lg:px-8 py-5 bg-card even:bg-[var(--surface-row-alt)] space-y-3"
              >
                {/* A2UI v1.0 Call Summary Surface */}
                <MaisonA2uiSurface
                  messages={surfaceMessages}
                  onAction={handleSurfaceAction}
                />

                {/* Audio Recording Player */}
                {audioUrl && (
                  <div className="flex items-center gap-3 rounded-md border border-border bg-[var(--surface-subtle)] px-3 py-2 max-w-xl">
                    <Headphones className="h-4 w-4 text-muted-foreground shrink-0" />
                    <audio
                      controls
                      preload="none"
                      src={audioUrl}
                      className="w-full h-8"
                    />
                  </div>
                )}

                {/* Extracted Metadata */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-muted-foreground tabular-nums">
                    {formatRecordedAt(call.recorded_at)}
                  </span>

                  {extracted?.request_type && (
                    <span className="inline-flex items-center gap-1 rounded border border-border bg-secondary px-2 py-0.5 text-foreground">
                      <Tag className="h-3 w-3 text-muted-foreground" />
                      {REQUEST_TYPE_LABELS[extracted.request_type] ??
                        extracted.request_type}
                    </span>
                  )}

                  {extracted?.service && (
                    <span className="rounded border border-[var(--state-progress-border)] bg-[var(--state-progress-bg)] px-2 py-0.5 text-[var(--state-progress)] font-medium">
                      {extracted.service}
                    </span>
                  )}

                  {extracted?.preferred_datetime && (
                    <span className="inline-flex items-center gap-1 rounded border border-[var(--state-open-border)] bg-[var(--state-open-bg)] px-2 py-0.5 text-[var(--state-open)]">
                      <CalendarClock className="h-3 w-3" />
                      {extracted.preferred_datetime}
                    </span>
                  )}

                  {call.task && (
                    <span className="rounded border border-border bg-card px-2 py-0.5 text-muted-foreground">
                      Task: {TASK_STATUS_LABELS[call.task.status]}
                    </span>
                  )}

                  {hasRemoteA2ui ? (
                    <span className="rounded border border-border bg-secondary px-2 py-0.5 text-foreground font-medium">
                      Remote A2UI v1.0
                    </span>
                  ) : extracted?.provider ? (
                    <span className="rounded border border-border bg-card px-2 py-0.5 text-muted-foreground tabular-nums">
                      AI: {extracted.provider}
                      {typeof extracted.confidence === 'number'
                        ? ` · ${Math.round(extracted.confidence * 100)}%`
                        : ''}
                    </span>
                  ) : null}
                </div>

                {extracted?.action_items && extracted.action_items.length > 0 && (
                  <div className="rounded-md border border-border bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs space-y-1 max-w-[72ch]">
                    <div className="font-medium text-muted-foreground">
                      Action items
                    </div>
                    <ul className="space-y-0.5 text-foreground list-disc pl-4">
                      {extracted.action_items.map((item, index) => (
                        <li key={index}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {call.error_message && (
                  <div className="rounded-md border border-[var(--state-open-border)] bg-[var(--state-open-bg)] px-3 py-2 text-xs text-[var(--state-open)]">
                    {call.error_message}
                  </div>
                )}

                {/* Transcript toggle & Re-analyze */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => toggleTranscript(call.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>
                      {isExpanded ? 'Hide full transcript' : 'View full transcript'}
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isReanalyzing}
                    onClick={() => void handleReanalyze(call.id)}
                    className="h-7 gap-1.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {isReanalyzing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    Re-analyze
                  </Button>
                </div>

                {isExpanded && (
                  <div className="rounded-md border border-border bg-[var(--surface-subtle)] p-3.5 text-xs leading-relaxed text-foreground whitespace-pre-wrap max-h-64 overflow-y-auto max-w-[75ch]">
                    {call.transcript?.trim() ||
                      'No transcript recorded for this call.'}
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}

      <ManualCallModal
        open={manualModalOpen}
        onOpenChange={setManualModalOpen}
        onCallIngested={handleCallIngested}
      />
      <WebhookSetupDialog
        open={webhookDialogOpen}
        onOpenChange={setWebhookDialogOpen}
      />
    </main>
  )
}
