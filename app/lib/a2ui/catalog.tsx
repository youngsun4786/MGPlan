import { z } from 'zod'
import {
  createComponentImplementation,
  type ReactCatalogComponent,
} from '@a2ui/react'
import { Catalog, CommonSchemas } from '@a2ui/web_core/v1_0'
import {
  PhoneIncoming,
  PhoneOutgoing,
  Wallet,
  User,
  Info,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Mail,
} from 'lucide-react'
import { cn } from '~/lib/utils'

export const MAISON_CATALOG_ID =
  'https://maison.local/catalogs/control-tower/v1/catalog.json'

const KpiGridApi = {
  name: 'KpiGrid',
  schema: z.object({
    columns: z.number().int().min(1).max(4).optional(),
    children: CommonSchemas.ChildList,
  }),
}

/**
 * Flush architectural status strip divided by 1px hairlines rather than
 * floating boxed hero-metric cards.
 */
export const KpiGridComponent = createComponentImplementation(
  KpiGridApi,
  ({ props, buildChild }) => {
    const cols = props.columns ?? 4
    const gridClass =
      cols === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : cols === 3
          ? 'grid-cols-1 sm:grid-cols-3'
          : 'grid-cols-2 lg:grid-cols-4'

    return (
      <div
        className={cn(
          'grid w-full bg-card border-b border-border divide-y sm:divide-y-0 sm:divide-x divide-border',
          gridClass,
        )}
      >
        {props.children?.map((ref) => {
          if (typeof ref === 'string') {
            return (
              <div key={ref} className="min-w-0">
                {buildChild(ref)}
              </div>
            )
          }
          return (
            <div key={`${ref.id}:${ref.basePath}`} className="min-w-0">
              {buildChild(ref.id, ref.basePath)}
            </div>
          )
        })}
      </div>
    )
  },
)

const KpiMetricCardApi = {
  name: 'KpiMetricCard',
  schema: z.object({
    label: CommonSchemas.DynamicString,
    value: CommonSchemas.DynamicString,
    sublabel: CommonSchemas.DynamicString.optional(),
    tone: z.enum(['default', 'teal', 'amber', 'rose']).optional(),
    onSelect: CommonSchemas.Action.optional(),
  }),
}

const KPI_VALUE_TONE: Record<string, string> = {
  default: 'text-foreground',
  teal: 'text-primary',
  amber: 'text-[var(--state-open)]',
  rose: 'text-[var(--state-danger)]',
}

export const KpiMetricCardComponent = createComponentImplementation(
  KpiMetricCardApi,
  ({ props }) => {
    const tone = props.tone ?? 'default'
    const clickable = typeof props.onSelect === 'function'

    return (
      <div
        role={clickable ? 'button' : undefined}
        tabIndex={clickable ? 0 : undefined}
        onClick={clickable ? () => void props.onSelect?.() : undefined}
        onKeyDown={
          clickable
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  void props.onSelect?.()
                }
              }
            : undefined
        }
        className={cn(
          'px-5 py-4 lg:px-7 transition-colors duration-150 h-full',
          clickable && 'cursor-pointer hover:bg-[var(--surface-subtle)]',
        )}
      >
        <div className="text-xs font-medium text-muted-foreground">
          {String(props.label ?? '')}
        </div>
        <div
          className={cn(
            'mt-1 text-2xl font-semibold tracking-tight tabular-nums leading-tight',
            KPI_VALUE_TONE[tone],
          )}
        >
          {String(props.value ?? '')}
        </div>
        {props.sublabel ? (
          <div className="mt-0.5 text-xs text-muted-foreground truncate">
            {String(props.sublabel)}
          </div>
        ) : null}
      </div>
    )
  },
)

const MaisonStatusBadgeApi = {
  name: 'MaisonStatusBadge',
  schema: z.object({
    label: CommonSchemas.DynamicString,
    tone: z.enum([
      'open',
      'in_progress',
      'done',
      'info',
      'warning',
      'success',
      'danger',
    ]),
  }),
}

const BADGE_TONE_STYLES: Record<string, string> = {
  open: 'bg-[var(--state-open-bg)] text-[var(--state-open)] border-[var(--state-open-border)]',
  in_progress:
    'bg-[var(--state-progress-bg)] text-[var(--state-progress)] border-[var(--state-progress-border)]',
  done: 'bg-[var(--state-done-bg)] text-[var(--state-done)] border-[var(--state-done-border)]',
  info: 'bg-[var(--state-progress-bg)] text-[var(--state-progress)] border-[var(--state-progress-border)]',
  warning:
    'bg-[var(--state-open-bg)] text-[var(--state-open)] border-[var(--state-open-border)]',
  success:
    'bg-[var(--state-success-bg)] text-[var(--state-success)] border-[var(--state-success-border)]',
  danger:
    'bg-[var(--state-danger-bg)] text-[var(--state-danger)] border-[var(--state-danger-border)]',
}

export const MaisonStatusBadgeComponent = createComponentImplementation(
  MaisonStatusBadgeApi,
  ({ props }) => (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium',
        BADGE_TONE_STYLES[props.tone ?? 'info'],
      )}
    >
      {String(props.label ?? '')}
    </span>
  ),
)

const CallSummaryCardApi = {
  name: 'CallSummaryCard',
  schema: z.object({
    direction: z.enum(['inbound', 'outbound']),
    callerName: CommonSchemas.DynamicString.optional(),
    callerPhone: CommonSchemas.DynamicString,
    durationLabel: CommonSchemas.DynamicString.optional(),
    summary: CommonSchemas.DynamicString,
    intent: CommonSchemas.DynamicString.optional(),
    status: CommonSchemas.DynamicString.optional(),
    onOpenTask: CommonSchemas.Action.optional(),
    onOpenCustomer: CommonSchemas.Action.optional(),
  }),
}

export const CallSummaryCardComponent = createComponentImplementation(
  CallSummaryCardApi,
  ({ props }) => {
    const isInbound = props.direction === 'inbound'
    const DirectionIcon = isInbound ? PhoneIncoming : PhoneOutgoing

    return (
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={cn(
                'h-8 w-8 rounded-md border flex items-center justify-center shrink-0',
                isInbound
                  ? 'bg-[var(--state-progress-bg)] border-[var(--state-progress-border)] text-[var(--state-progress)]'
                  : 'bg-secondary border-border text-foreground',
              )}
            >
              <DirectionIcon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-foreground truncate">
                {String(props.callerName || props.callerPhone || 'Unknown Caller')}
              </div>
              <div className="text-xs text-muted-foreground tabular-nums">
                {String(props.callerPhone ?? '')}
                {props.durationLabel ? ` · ${String(props.durationLabel)}` : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {props.intent ? (
              <span className="inline-flex items-center rounded-md border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-foreground">
                {String(props.intent)}
              </span>
            ) : null}
            {props.status ? (
              <span className="inline-flex items-center rounded-md border border-border bg-card px-2 py-0.5 text-xs font-medium text-muted-foreground">
                {String(props.status)}
              </span>
            ) : null}
          </div>
        </div>

        <p className="text-sm text-foreground leading-relaxed max-w-[72ch]">
          {String(props.summary ?? '')}
        </p>

        {(props.onOpenTask || props.onOpenCustomer) && (
          <div className="flex flex-wrap items-center gap-4 pt-1">
            {props.onOpenTask && (
              <button
                type="button"
                onClick={() => void props.onOpenTask?.()}
                className="text-xs font-medium text-primary hover:underline cursor-pointer"
              >
                View linked task →
              </button>
            )}
            {props.onOpenCustomer && (
              <button
                type="button"
                onClick={() => void props.onOpenCustomer?.()}
                className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline cursor-pointer"
              >
                Open customer profile →
              </button>
            )}
          </div>
        )}
      </div>
    )
  },
)

const CreditBalanceCardApi = {
  name: 'CreditBalanceCard',
  schema: z.object({
    customerName: CommonSchemas.DynamicString,
    balanceFormatted: CommonSchemas.DynamicString,
    status: z.enum(['requested', 'onboarding', 'active', 'paused', 'depleted']),
    statusLabel: CommonSchemas.DynamicString,
    lastActivity: CommonSchemas.DynamicString.optional(),
    onAddCredit: CommonSchemas.Action.optional(),
    onRedeemCredit: CommonSchemas.Action.optional(),
    onViewHistory: CommonSchemas.Action.optional(),
  }),
}

const CREDIT_STATUS_STYLE: Record<string, string> = {
  requested:
    'bg-[var(--state-open-bg)] text-[var(--state-open)] border-[var(--state-open-border)]',
  onboarding:
    'bg-[var(--state-progress-bg)] text-[var(--state-progress)] border-[var(--state-progress-border)]',
  active:
    'bg-[var(--state-success-bg)] text-[var(--state-success)] border-[var(--state-success-border)]',
  paused:
    'bg-[var(--state-done-bg)] text-[var(--state-done)] border-[var(--state-done-border)]',
  depleted:
    'bg-[var(--state-danger-bg)] text-[var(--state-danger)] border-[var(--state-danger-border)]',
}

export const CreditBalanceCardComponent = createComponentImplementation(
  CreditBalanceCardApi,
  ({ props }) => (
    <div className="bg-card border border-border rounded-md p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-md bg-secondary border border-border text-foreground flex items-center justify-center shrink-0">
            <Wallet className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-foreground truncate">
              {String(props.customerName ?? '')}
            </div>
            <div className="text-lg font-semibold text-foreground tabular-nums tracking-tight">
              {String(props.balanceFormatted ?? '$0.00 CAD')}
            </div>
          </div>
        </div>
        <span
          className={cn(
            'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium shrink-0',
            CREDIT_STATUS_STYLE[props.status ?? 'requested'],
          )}
        >
          {String(props.statusLabel ?? props.status ?? '')}
        </span>
      </div>

      {props.lastActivity ? (
        <div className="text-xs text-muted-foreground">
          {String(props.lastActivity)}
        </div>
      ) : null}

      {(props.onAddCredit || props.onRedeemCredit || props.onViewHistory) && (
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
          {props.onAddCredit && (
            <button
              type="button"
              onClick={() => void props.onAddCredit?.()}
              className="rounded-md bg-primary hover:bg-primary/90 text-primary-foreground px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer"
            >
              + Add CAD
            </button>
          )}
          {props.onRedeemCredit && (
            <button
              type="button"
              onClick={() => void props.onRedeemCredit?.()}
              className="rounded-md border border-border bg-card hover:bg-secondary text-foreground px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer"
            >
              − Redeem
            </button>
          )}
          {props.onViewHistory && (
            <button
              type="button"
              onClick={() => void props.onViewHistory?.()}
              className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline ml-auto cursor-pointer"
            >
              Ledger →
            </button>
          )}
        </div>
      )}
    </div>
  ),
)

const CustomerBriefCardApi = {
  name: 'CustomerBriefCard',
  schema: z.object({
    customerName: CommonSchemas.DynamicString,
    phone: CommonSchemas.DynamicString.optional(),
    email: CommonSchemas.DynamicString.optional(),
    identityKey: CommonSchemas.DynamicString,
    openTasksCount: CommonSchemas.DynamicString.optional(),
    totalCallsCount: CommonSchemas.DynamicString.optional(),
    creditBalanceFormatted: CommonSchemas.DynamicString.optional(),
    notes: CommonSchemas.DynamicString.optional(),
  }),
}

export const CustomerBriefCardComponent = createComponentImplementation(
  CustomerBriefCardApi,
  ({ props }) => (
    <div className="bg-card border border-border rounded-md overflow-hidden">
      <div className="p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-md bg-secondary border border-border text-foreground flex items-center justify-center shrink-0">
            <User className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-foreground">
              {String(props.customerName ?? '')}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground mt-0.5">
              {props.phone ? (
                <span className="tabular-nums text-foreground/80">
                  {String(props.phone)}
                </span>
              ) : null}
              {props.email ? <span>· {String(props.email)}</span> : null}
              <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-secondary border border-border text-muted-foreground">
                {String(props.identityKey ?? '')}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 border border-border rounded-md divide-x divide-border bg-[var(--surface-subtle)]">
          <div className="px-3.5 py-2 text-right">
            <div className="text-[11px] font-medium text-muted-foreground">
              Open Tasks
            </div>
            <div className="text-base font-semibold tabular-nums text-foreground">
              {String(props.openTasksCount ?? '0')}
            </div>
          </div>
          <div className="px-3.5 py-2 text-right">
            <div className="text-[11px] font-medium text-muted-foreground">
              Phone AI
            </div>
            <div className="text-base font-semibold tabular-nums text-foreground">
              {String(props.totalCallsCount ?? '0')}
            </div>
          </div>
          <div className="px-3.5 py-2 text-right">
            <div className="text-[11px] font-medium text-muted-foreground">
              Credit (CAD)
            </div>
            <div className="text-base font-semibold text-primary tabular-nums">
              {String(props.creditBalanceFormatted ?? '$0.00')}
            </div>
          </div>
        </div>
      </div>

      {props.notes ? (
        <div className="px-5 py-3 border-t border-border bg-[var(--surface-subtle)]">
          <p className="text-sm text-muted-foreground leading-relaxed max-w-[75ch]">
            {String(props.notes)}
          </p>
        </div>
      ) : null}
    </div>
  ),
)

const ActionNoticeApi = {
  name: 'ActionNotice',
  schema: z.object({
    title: CommonSchemas.DynamicString,
    message: CommonSchemas.DynamicString,
    tone: z.enum(['info', 'warning', 'success', 'danger']).optional(),
  }),
}

export const ActionNoticeComponent = createComponentImplementation(
  ActionNoticeApi,
  ({ props }) => {
    const tone = props.tone ?? 'info'
    const Icon =
      tone === 'warning'
        ? AlertTriangle
        : tone === 'success'
          ? CheckCircle2
          : tone === 'danger'
            ? XCircle
            : Info
    const toneStyle =
      tone === 'warning'
        ? 'border-[var(--state-open-border)] bg-[var(--state-open-bg)] text-[var(--state-open)]'
        : tone === 'success'
          ? 'border-[var(--state-success-border)] bg-[var(--state-success-bg)] text-[var(--state-success)]'
          : tone === 'danger'
            ? 'border-[var(--state-danger-border)] bg-[var(--state-danger-bg)] text-[var(--state-danger)]'
            : 'border-border bg-[var(--surface-subtle)] text-foreground'

    return (
      <div className={cn('rounded-md border px-4 py-3 flex items-start gap-2.5', toneStyle)}>
        <Icon className="h-4 w-4 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <div className="text-sm font-medium">{String(props.title ?? '')}</div>
          <div className="text-xs text-muted-foreground mt-0.5">
            {String(props.message ?? '')}
          </div>
        </div>
      </div>
    )
  },
)

const EmailSummaryCardApi = {
  name: 'EmailSummaryCard',
  schema: z.object({
    senderName: CommonSchemas.DynamicString.optional(),
    senderEmail: CommonSchemas.DynamicString,
    subject: CommonSchemas.DynamicString,
    receivedLabel: CommonSchemas.DynamicString.optional(),
    categoryLabel: CommonSchemas.DynamicString.optional(),
    triageStatus: z.enum(['task_created', 'skipped', 'promoted', 'failed']),
    triageLabel: CommonSchemas.DynamicString.optional(),
    summary: CommonSchemas.DynamicString,
    relevanceReason: CommonSchemas.DynamicString.optional(),
    confidenceLabel: CommonSchemas.DynamicString.optional(),
    onOpenTask: CommonSchemas.Action.optional(),
    onPromoteToTask: CommonSchemas.Action.optional(),
    onOpenCustomer: CommonSchemas.Action.optional(),
  }),
}

const EMAIL_TRIAGE_BADGE_STYLE: Record<string, string> = {
  task_created:
    'bg-[var(--state-success-bg)] text-[var(--state-success)] border-[var(--state-success-border)]',
  promoted:
    'bg-[var(--state-progress-bg)] text-[var(--state-progress)] border-[var(--state-progress-border)]',
  skipped:
    'bg-[var(--state-done-bg)] text-[var(--state-done)] border-[var(--state-done-border)]',
  failed:
    'bg-[var(--state-danger-bg)] text-[var(--state-danger)] border-[var(--state-danger-border)]',
}

export const EmailSummaryCardComponent = createComponentImplementation(
  EmailSummaryCardApi,
  ({ props }) => {
    const status = props.triageStatus ?? 'skipped'
    const isTask = status === 'task_created' || status === 'promoted'

    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div
              className={cn(
                'h-8 w-8 rounded-md border flex items-center justify-center shrink-0 mt-0.5',
                isTask
                  ? 'bg-[var(--state-progress-bg)] border-[var(--state-progress-border)] text-[var(--state-progress)]'
                  : 'bg-secondary border-border text-muted-foreground',
              )}
            >
              <Mail className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-foreground truncate">
                {String(props.subject || '(No Subject)')}
              </div>
              <div className="text-xs text-muted-foreground truncate">
                <span className="font-medium text-foreground/80">
                  {String(props.senderName || props.senderEmail || 'Unknown Sender')}
                </span>
                {props.senderName && props.senderEmail ? (
                  <span> · {String(props.senderEmail)}</span>
                ) : null}
                {props.receivedLabel ? (
                  <span className="tabular-nums"> · {String(props.receivedLabel)}</span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {props.categoryLabel ? (
              <span className="inline-flex items-center rounded-md border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-foreground">
                {String(props.categoryLabel)}
              </span>
            ) : null}
            <span
              className={cn(
                'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium',
                EMAIL_TRIAGE_BADGE_STYLE[status] ?? EMAIL_TRIAGE_BADGE_STYLE.skipped,
              )}
            >
              {String(props.triageLabel || status)}
            </span>
            {props.confidenceLabel ? (
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {String(props.confidenceLabel)}
              </span>
            ) : null}
          </div>
        </div>

        <p className="text-sm text-foreground leading-relaxed max-w-[72ch]">
          {String(props.summary ?? '')}
        </p>

        {props.relevanceReason ? (
          <p className="text-xs text-muted-foreground max-w-[72ch]">
            {String(props.relevanceReason)}
          </p>
        ) : null}

        {(props.onOpenTask || props.onPromoteToTask || props.onOpenCustomer) && (
          <div className="flex flex-wrap items-center gap-4 pt-1">
            {props.onOpenTask && (
              <button
                type="button"
                onClick={() => void props.onOpenTask?.()}
                className="text-xs font-medium text-primary hover:underline cursor-pointer"
              >
                Open in queue →
              </button>
            )}
            {props.onPromoteToTask && (
              <button
                type="button"
                onClick={() => void props.onPromoteToTask?.()}
                className="rounded-md border border-border bg-card hover:bg-secondary text-foreground px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer"
              >
                + Promote to Request
              </button>
            )}
            {props.onOpenCustomer && (
              <button
                type="button"
                onClick={() => void props.onOpenCustomer?.()}
                className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline cursor-pointer"
              >
                Open customer profile →
              </button>
            )}
          </div>
        )}
      </div>
    )
  },
)

export const maisonCatalog = new Catalog<ReactCatalogComponent>(
  MAISON_CATALOG_ID,
  '1.0',
  [
    KpiGridComponent,
    KpiMetricCardComponent,
    MaisonStatusBadgeComponent,
    CallSummaryCardComponent,
    CreditBalanceCardComponent,
    CustomerBriefCardComponent,
    ActionNoticeComponent,
    EmailSummaryCardComponent,
  ],
)
