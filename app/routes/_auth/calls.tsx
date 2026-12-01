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
  Sparkles,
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
import { Input } from '~/components/ui/input'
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
          (item): item is string => typeof item === 'string' && item.trim().length > 0,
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

  // Realtime subscription to call_records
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
    <main className="max-w-[1120px] mx-auto w-full px-4 pt-4 pb-24 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-semibold tracking-tight">
            Phone Calls
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Work phone AI call recordings, transcripts, A2UI summaries, and
            auto-linked Control Tower tasks.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            className="glass-card border-border/70 min-h-[38px] rounded-xl px-3.5 gap-1.5 text-sm font-medium"
            onClick={() => setWebhookDialogOpen(true)}
          >
            <Webhook className="h-4 w-4 text-primary" />
            <span>Webhook Setup</span>
          </Button>
          <Button
            type="button"
            className="bg-primary text-primary-foreground hover:bg-primary/90 min-h-[38px] rounded-xl px-3.5 gap-1.5 text-sm font-medium transition-all glow-accent"
            onClick={() => setManualModalOpen(true)}
          >
            <Plus className="h-4 w-4" />
            <span>Log / Upload Call</span>
          </Button>
        </div>
      </div>

      {/* A2UI v1.0 KPI Summary Strip */}
      <MaisonA2uiSurface
        messages={kpiMessages}
        onAction={handleSurfaceAction}
      />

      {/* Filter & Search Bar */}
      <div className="glass-card rounded-2xl p-3 border border-border/60 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="inline-flex items-center gap-1 rounded-xl bg-secondary/40 p-1 shrink-0">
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
                'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                directionFilter === opt.id
                  ? 'bg-primary/20 text-primary'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Filter by processing status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="h-9 rounded-xl border border-input bg-background/60 px-3 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="all">All statuses</option>
            {Object.values(CALL_PROCESSING_STATUS).map((status) => (
              <option key={status} value={status}>
                {CALL_PROCESSING_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </div>

        <div className="relative flex-1 min-w-0">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search caller, phone, summary, or transcript..."
            className="pl-9 pr-8 h-9 rounded-xl bg-background/60"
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

        {hasActiveFilters && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={clearFilters}
            className="text-xs text-primary hover:text-primary/80 shrink-0"
          >
            Clear filters
          </Button>
        )}
      </div>

      {/* Call Feed */}
      {calls.length === 0 ? (
        <div className="glass-card rounded-2xl border border-border/60 py-16 px-4 flex flex-col items-center text-center">
          <div className="h-14 w-14 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center mb-4">
            <PhoneCall className="h-7 w-7 text-primary" />
          </div>
          <h2 className="font-heading text-xl font-semibold tracking-tight text-foreground">
            No phone calls recorded yet
          </h2>
          <p className="text-sm text-muted-foreground mt-1.5 max-w-md">
            Connect your work-phone AI agent webhook or log a sample call to see
            automatic A2UI summaries, customer matching, and Control Tower task
            creation.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 mt-5">
            <Button
              type="button"
              className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-xl glow-accent gap-1.5"
              onClick={() => setManualModalOpen(true)}
            >
              <Plus className="h-4 w-4" />
              Log / Upload Call
            </Button>
            <Button
              type="button"
              variant="outline"
              className="rounded-xl gap-1.5"
              onClick={() => setWebhookDialogOpen(true)}
            >
              <Webhook className="h-4 w-4" />
              Webhook Setup
            </Button>
          </div>
        </div>
      ) : filteredCalls.length === 0 ? (
        <div className="glass-card rounded-2xl border border-border/60 py-16 px-4 flex flex-col items-center text-center">
          <div className="h-12 w-12 rounded-2xl bg-secondary/60 flex items-center justify-center mb-3">
            <SearchX className="h-6 w-6 text-muted-foreground/60" />
          </div>
          <h2 className="font-heading text-lg font-semibold text-foreground/80">
            No matching calls
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Try adjusting your direction, status, or search filter.
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-4 text-sm font-medium text-primary hover:text-primary/80 transition-colors cursor-pointer"
          >
            Clear all filters
          </button>
        </div>
      ) : (
        <div className="space-y-4">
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
                className="glass-card card-elevated rounded-2xl p-4 border border-border/60 space-y-3"
              >
                {/* Top A2UI v1.0 Call Summary Surface */}
                <MaisonA2uiSurface
                  messages={surfaceMessages}
                  onAction={handleSurfaceAction}
                />

                {/* Audio Recording Player */}
                {audioUrl && (
                  <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-background/50 px-3 py-2">
                    <div className="h-8 w-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <Headphones className="h-4 w-4" />
                    </div>
                    <audio
                      controls
                      preload="none"
                      src={audioUrl}
                      className="w-full h-8"
                    />
                  </div>
                )}

                {/* Extracted Metadata & Action Items */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-muted-foreground tabular-nums">
                    {formatRecordedAt(call.recorded_at)}
                  </span>

                  {extracted?.request_type && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-secondary/50 px-2 py-0.5 text-foreground/90">
                      <Tag className="h-3 w-3 text-primary" />
                      {REQUEST_TYPE_LABELS[extracted.request_type] ??
                        extracted.request_type}
                    </span>
                  )}

                  {extracted?.service && (
                    <span className="rounded-md border border-primary/25 bg-primary/10 px-2 py-0.5 text-primary font-medium">
                      {extracted.service}
                    </span>
                  )}

                  {extracted?.preferred_datetime && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-amber-300">
                      <CalendarClock className="h-3 w-3" />
                      {extracted.preferred_datetime}
                    </span>
                  )}

                  {call.task && (
                    <span className="rounded-md border border-border/60 bg-secondary/40 px-2 py-0.5 text-muted-foreground">
                      Task: {TASK_STATUS_LABELS[call.task.status]}
                    </span>
                  )}

                  {hasRemoteA2ui ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-primary">
                      <Sparkles className="h-3 w-3" />
                      Remote A2UI v1.0
                    </span>
                  ) : extracted?.provider ? (
                    <span className="rounded-md bg-secondary/40 px-2 py-0.5 text-muted-foreground">
                      AI: {extracted.provider}
                      {typeof extracted.confidence === 'number'
                        ? ` · ${Math.round(extracted.confidence * 100)}%`
                        : ''}
                    </span>
                  ) : null}
                </div>

                {extracted?.action_items && extracted.action_items.length > 0 && (
                  <div className="rounded-xl border border-border/50 bg-secondary/20 px-3 py-2 text-xs space-y-1">
                    <div className="font-medium text-muted-foreground uppercase tracking-wider text-[10px]">
                      Extracted Action Items
                    </div>
                    <ul className="space-y-0.5 text-foreground/90 list-disc pl-4">
                      {extracted.action_items.map((item, index) => (
                        <li key={index}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {call.error_message && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                    {call.error_message}
                  </div>
                )}

                {/* Expandable Full Transcript & Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2.5">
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
                    className="h-7 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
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
                  <div className="rounded-xl border border-border/60 bg-background/60 p-3 text-xs leading-relaxed text-foreground/90 whitespace-pre-wrap max-h-64 overflow-y-auto">
                    {call.transcript?.trim() ||
                      'No transcript recorded for this call.'}
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}

      {/* Dialogs */}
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
