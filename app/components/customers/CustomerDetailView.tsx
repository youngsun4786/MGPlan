import { useCallback, useMemo, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import type { ActionPayload } from '@a2ui/web_core/v1_0'
import {
  ArrowLeft,
  Pencil,
  Plus,
  Trash2,
  Copy,
  Check,
  Wallet,
  ChevronDown,
  ChevronUp,
} from 'lucide-react'
import type { CustomerDetail } from '~/server/customers'
import type { TaskWithStaff } from '~/components/TaskRow'
import { TaskRow } from '~/components/TaskRow'
import { MaisonA2uiSurface } from '~/components/a2ui/MaisonA2uiSurface'
import {
  buildCallSummarySurface,
  buildCreditAccountSurface,
  buildCustomerBriefSurface,
} from '~/lib/a2ui/surfaces'
import {
  STORE_CREDIT_TX_TYPE_LABELS,
  type TaskStatus,
} from '~/lib/constants'
import { formatCad } from '~/lib/currency'
import { formatPhone } from '~/lib/phone'
import { cn, formatRelativeTime } from '~/lib/utils'
import { Button } from '~/components/ui/button'
import type { CallRecord } from '~/lib/database.types'

interface CustomerDetailViewProps {
  detail: CustomerDetail
  tasks: TaskWithStaff[]
  onEditCustomer: () => void
  onDeleteCustomer: () => void
  onCreateTask: () => void
  onEditTask: (task: TaskWithStaff) => void
  onTaskStatusChange: (taskId: string, newStatus: TaskStatus) => void
}

type TimelineTab = 'all' | 'tasks' | 'calls' | 'credit'

type UnifiedTimelineItem =
  | { kind: 'task'; timestamp: string; task: TaskWithStaff }
  | { kind: 'call'; timestamp: string; call: CallRecord }
  | {
      kind: 'credit_tx'
      timestamp: string
      tx: CustomerDetail['creditTransactions'][number]
    }

function extractIntentFromCall(call: CallRecord): string | null {
  if (!call.extracted_data || typeof call.extracted_data !== 'object') {
    return null
  }
  const record = call.extracted_data as Record<string, unknown>
  if (typeof record.intent === 'string' && record.intent.trim()) {
    return record.intent.trim()
  }
  if (typeof record.request_type === 'string' && record.request_type.trim()) {
    return record.request_type.replace(/_/g, ' ')
  }
  return null
}

function CallTimelineCard({
  call,
  onAction,
}: {
  call: CallRecord
  onAction: (action: ActionPayload) => void
}) {
  const [transcriptOpen, setTranscriptOpen] = useState(false)
  const messages = useMemo(
    () =>
      buildCallSummarySurface({
        id: call.id,
        direction: call.direction,
        caller_name: call.caller_name,
        caller_phone: formatPhone(call.caller_phone) || call.caller_phone,
        duration_seconds: call.duration_seconds,
        summary: call.summary,
        processing_status: call.processing_status,
        intent: extractIntentFromCall(call),
        task_id: call.task_id,
        customer_id: null,
        a2ui_messages: call.a2ui_messages,
      }),
    [call],
  )

  return (
    <div className="bg-card border border-border rounded-md p-4 space-y-2.5">
      <MaisonA2uiSurface messages={messages} onAction={onAction} />
      <div className="flex items-center justify-between pt-2 border-t border-border text-xs text-muted-foreground">
        <span>Recorded {formatRelativeTime(call.recorded_at)}</span>
        {call.transcript && (
          <button
            type="button"
            onClick={() => setTranscriptOpen((prev) => !prev)}
            className="inline-flex items-center gap-1 text-primary hover:underline cursor-pointer"
          >
            {transcriptOpen ? (
              <>
                Hide transcript <ChevronUp className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                View transcript <ChevronDown className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        )}
      </div>
      {transcriptOpen && call.transcript && (
        <div className="rounded-md p-3 bg-[var(--surface-subtle)] border border-border text-xs text-foreground/85 whitespace-pre-wrap leading-relaxed max-w-[75ch]">
          {call.transcript}
        </div>
      )}
    </div>
  )
}

export function CustomerDetailView({
  detail,
  tasks,
  onEditCustomer,
  onDeleteCustomer,
  onCreateTask,
  onEditTask,
  onTaskStatusChange,
}: CustomerDetailViewProps) {
  const { customer, calls, creditAccount, creditTransactions } = detail
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState<TimelineTab>('all')
  const [copiedKey, setCopiedKey] = useState(false)

  const openTasksCount = useMemo(
    () => tasks.filter((t) => t.status !== 'done').length,
    [tasks],
  )

  const customerBriefMessages = useMemo(
    () =>
      buildCustomerBriefSurface({
        id: customer.id,
        name: customer.name,
        phone: formatPhone(customer.phone) || customer.phone,
        email: customer.email,
        identity_key: customer.identity_key,
        openTasksCount,
        totalCallsCount: calls.length,
        creditBalanceCents: creditAccount?.balance_cents ?? 0,
        notes: customer.notes,
      }),
    [customer, openTasksCount, calls.length, creditAccount?.balance_cents],
  )

  const creditAccountMessages = useMemo(() => {
    if (!creditAccount) return []
    const latestTx = creditTransactions[0]
    const lastActivity = latestTx
      ? `${STORE_CREDIT_TX_TYPE_LABELS[latestTx.type]} ${formatCad(latestTx.delta_cents, { showSign: true, showCode: true })} · ${formatRelativeTime(latestTx.occurred_at)}`
      : `Updated ${formatRelativeTime(creditAccount.updated_at)}`

    return buildCreditAccountSurface({
      id: creditAccount.id,
      customerName: customer.name,
      balanceCents: creditAccount.balance_cents,
      status: creditAccount.status,
      lastActivity,
    })
  }, [creditAccount, creditTransactions, customer.name])

  const unifiedTimeline = useMemo<UnifiedTimelineItem[]>(() => {
    const items: UnifiedTimelineItem[] = [
      ...tasks.map((task) => ({
        kind: 'task' as const,
        timestamp: task.created_at,
        task,
      })),
      ...calls.map((call) => ({
        kind: 'call' as const,
        timestamp: call.recorded_at,
        call,
      })),
      ...creditTransactions.map((tx) => ({
        kind: 'credit_tx' as const,
        timestamp: tx.occurred_at,
        tx,
      })),
    ]
    items.sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    return items
  }, [tasks, calls, creditTransactions])

  const handleCallAction = useCallback(
    (action: ActionPayload) => {
      if (action.name === 'open_task') {
        const taskId = action.context?.taskId
        if (typeof taskId === 'string') {
          const found = tasks.find((t) => t.id === taskId)
          if (found) {
            onEditTask(found)
          } else {
            void navigate({ to: '/' })
          }
        }
      }
    },
    [tasks, onEditTask, navigate],
  )

  const handleCreditAction = useCallback(
    (action: ActionPayload) => {
      if (
        action.name === 'add_credit' ||
        action.name === 'redeem_credit' ||
        action.name === 'view_history'
      ) {
        void navigate({ to: '/credits' })
      }
    },
    [navigate],
  )

  async function handleCopyIdentityKey() {
    try {
      await navigator.clipboard.writeText(customer.identity_key)
      setCopiedKey(true)
      setTimeout(() => setCopiedKey(false), 1800)
    } catch {
      // Ignore clipboard permission errors
    }
  }

  return (
    <div className="flex flex-col min-h-full">
      {/* 64px breadcrumb header */}
      <header className="h-16 px-5 lg:px-8 border-b border-border bg-background flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/customers"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Customers</span>
          </Link>
          <span className="text-muted-foreground">/</span>
          <h1 className="text-base font-semibold text-foreground truncate">
            {customer.name}
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            size="sm"
            onClick={onCreateTask}
            className="bg-primary text-primary-foreground hover:bg-primary/90 h-8.5 rounded-md gap-1.5 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            New Request
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={onEditCustomer}
            className="h-8.5 rounded-md gap-1.5 cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={onDeleteCustomer}
            className="h-8.5 rounded-md text-destructive hover:text-destructive hover:bg-[var(--state-danger-bg)] cursor-pointer"
            aria-label="Delete customer"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </header>

      <div className="px-5 lg:px-8 py-6 space-y-5 max-w-[1040px] w-full">
        {/* Declarative A2UI v1.0 360° Customer Brief */}
        <section aria-label="Customer 360 Brief">
          <MaisonA2uiSurface messages={customerBriefMessages} />
        </section>

        {/* Tags & Wallet Identity metadata bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {customer.tags && customer.tags.length > 0 ? (
              customer.tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center rounded border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-foreground/80"
                >
                  {tag}
                </span>
              ))
            ) : (
              <span className="text-xs text-muted-foreground">No tags assigned</span>
            )}
          </div>

          <button
            type="button"
            onClick={handleCopyIdentityKey}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            title="Copy immutable wallet-generator identity_key"
          >
            {copiedKey ? (
              <>
                <Check className="h-3.5 w-3.5 text-[var(--state-success)]" />
                <span>Copied identity key</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span className="font-mono">{customer.identity_key}</span>
              </>
            )}
          </button>
        </div>

        {/* Underline tab bar */}
        <div className="space-y-4">
          <div
            role="tablist"
            aria-label="Customer activity sections"
            className="flex items-center gap-6 border-b border-border"
          >
            {(
              [
                { id: 'all' as const, label: 'All Activity', count: unifiedTimeline.length },
                { id: 'tasks' as const, label: 'Tasks', count: tasks.length },
                { id: 'calls' as const, label: 'Phone Calls', count: calls.length },
                { id: 'credit' as const, label: 'Store Credit', count: creditTransactions.length },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'pb-2.5 -mb-px text-sm font-medium border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5',
                    active
                      ? 'border-primary text-foreground'
                      : 'border-transparent text-muted-foreground hover:text-foreground',
                  )}
                >
                  <span>{tab.label}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {tab.count}
                  </span>
                </button>
              )
            })}
          </div>

          {/* All Activity */}
          {activeTab === 'all' && (
            <div className="space-y-3">
              {unifiedTimeline.length === 0 ? (
                <div className="bg-card border border-border rounded-md p-10 text-center">
                  <p className="text-sm font-medium text-foreground">
                    No activity recorded for {customer.name} yet
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Requests, AI phone calls, and CAD store credit entries will appear here automatically.
                  </p>
                  <Button
                    size="sm"
                    onClick={onCreateTask}
                    className="mt-4 bg-primary text-primary-foreground rounded-md gap-1.5 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    Create Request
                  </Button>
                </div>
              ) : (
                unifiedTimeline.map((item) => {
                  if (item.kind === 'task') {
                    return (
                      <div
                        key={`task-${item.task.id}`}
                        className="border border-border rounded-md overflow-hidden"
                      >
                        <TaskRow
                          task={item.task}
                          onStatusChange={onTaskStatusChange}
                          onEdit={onEditTask}
                        />
                      </div>
                    )
                  }
                  if (item.kind === 'call') {
                    return (
                      <CallTimelineCard
                        key={`call-${item.call.id}`}
                        call={item.call}
                        onAction={handleCallAction}
                      />
                    )
                  }
                  const tx = item.tx
                  const isPositive = tx.delta_cents > 0
                  return (
                    <div
                      key={`tx-${tx.id}`}
                      className="bg-card border border-border rounded-md px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-8 w-8 rounded-md bg-secondary border border-border text-foreground flex items-center justify-center shrink-0">
                          <Wallet className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-foreground truncate">
                            {STORE_CREDIT_TX_TYPE_LABELS[tx.type]} · {tx.reason}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {tx.staff?.display_name ?? 'System'} ·{' '}
                            {formatRelativeTime(tx.occurred_at)}
                            {tx.reference_note ? ` · ${tx.reference_note}` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <div
                          className={cn(
                            'text-sm font-semibold',
                            isPositive
                              ? 'text-[var(--state-success)]'
                              : 'text-[var(--state-danger)]',
                          )}
                        >
                          {formatCad(tx.delta_cents, { showSign: true, showCode: true })}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          Balance {formatCad(tx.balance_after_cents)}
                        </div>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          )}

          {/* Tasks */}
          {activeTab === 'tasks' && (
            <div>
              {tasks.length === 0 ? (
                <div className="bg-card border border-border rounded-md p-10 text-center">
                  <p className="text-sm font-medium text-foreground">No linked requests yet</p>
                  <Button
                    size="sm"
                    onClick={onCreateTask}
                    className="mt-3 bg-primary text-primary-foreground rounded-md gap-1.5 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    New Request
                  </Button>
                </div>
              ) : (
                <div className="border border-border rounded-md divide-y divide-border overflow-hidden">
                  {tasks.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      onStatusChange={onTaskStatusChange}
                      onEdit={onEditTask}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Phone Calls */}
          {activeTab === 'calls' && (
            <div className="space-y-3">
              {calls.length === 0 ? (
                <div className="bg-card border border-border rounded-md p-10 text-center">
                  <p className="text-sm font-medium text-foreground">
                    No phone calls linked to this customer
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Calls matching {customer.phone ? formatPhone(customer.phone) : 'this customer'} will show A2UI summaries here.
                  </p>
                  <Link
                    to="/calls"
                    className="inline-block mt-3 text-xs font-medium text-primary hover:underline"
                  >
                    Go to Phone Calls →
                  </Link>
                </div>
              ) : (
                calls.map((call) => (
                  <CallTimelineCard
                    key={call.id}
                    call={call}
                    onAction={handleCallAction}
                  />
                ))
              )}
            </div>
          )}

          {/* Store Credit */}
          {activeTab === 'credit' && (
            <div className="space-y-4">
              {creditAccount ? (
                <>
                  <MaisonA2uiSurface
                    messages={creditAccountMessages}
                    onAction={handleCreditAction}
                  />

                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-muted-foreground">
                      Recent CAD Transactions
                    </h3>
                    {creditTransactions.length === 0 ? (
                      <div className="bg-card border border-border rounded-md p-6 text-center text-xs text-muted-foreground">
                        No transactions recorded yet.
                      </div>
                    ) : (
                      <div className="border border-border rounded-md divide-y divide-border bg-card overflow-hidden">
                        {creditTransactions.map((tx) => {
                          const isPositive = tx.delta_cents > 0
                          return (
                            <div
                              key={tx.id}
                              className="px-4 py-3 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-foreground">
                                  {STORE_CREDIT_TX_TYPE_LABELS[tx.type]} · {tx.reason}
                                </div>
                                <div className="text-xs text-muted-foreground mt-0.5">
                                  {tx.staff?.display_name ?? 'System'} ·{' '}
                                  {formatRelativeTime(tx.occurred_at)}
                                  {tx.reference_note ? ` · ${tx.reference_note}` : ''}
                                </div>
                              </div>
                              <div className="text-right shrink-0 tabular-nums">
                                <div
                                  className={cn(
                                    'text-sm font-semibold',
                                    isPositive
                                      ? 'text-[var(--state-success)]'
                                      : 'text-[var(--state-danger)]',
                                  )}
                                >
                                  {formatCad(tx.delta_cents, {
                                    showSign: true,
                                    showCode: true,
                                  })}
                                </div>
                                <div className="text-[11px] text-muted-foreground">
                                  Balance {formatCad(tx.balance_after_cents, { showCode: true })}
                                </div>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="bg-card border border-border rounded-md p-10 text-center">
                  <div className="h-10 w-10 rounded-md border border-border bg-secondary flex items-center justify-center mx-auto mb-3">
                    <Wallet className="h-5 w-5 text-muted-foreground" />
                  </div>
                  <p className="text-sm font-medium text-foreground">
                    No CAD store credit account yet
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Open Store Credits to create a CAD balance or import existing sheet credits.
                  </p>
                  <Link
                    to="/credits"
                    className="inline-block mt-3 text-xs font-medium text-primary hover:underline"
                  >
                    Open Store Credits →
                  </Link>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
