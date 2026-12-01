import { z } from 'zod'
import {
  createComponentImplementation,
  type ReactCatalogComponent,
} from '@a2ui/react'
import { Catalog, CommonSchemas } from '@a2ui/web_core/v1_0'
import {
  PhoneIncoming,
  PhoneOutgoing,
  Sparkles,
  Wallet,
  User,
  Info,
  AlertTriangle,
  CheckCircle2,
  XCircle,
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
      <div className={cn('grid gap-3 w-full', gridClass)}>
        {props.children?.map((ref) => {
          if (typeof ref === 'string') {
            return <div key={ref}>{buildChild(ref)}</div>
          }
          return (
            <div key={`${ref.id}:${ref.basePath}`}>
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

const KPI_TONE_STYLES: Record<string, string> = {
  default: 'border-border/60',
  teal: 'border-primary/30 bg-primary/5',
  amber: 'border-amber-500/30 bg-amber-500/5',
  rose: 'border-rose-500/30 bg-rose-500/5',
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
          'glass-card rounded-xl p-3.5 border transition-all',
          KPI_TONE_STYLES[tone],
          clickable && 'card-elevated cursor-pointer hover:border-primary/40',
        )}
      >
        <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          {String(props.label ?? '')}
        </div>
        <div className="mt-1 font-heading text-2xl font-semibold tracking-tight text-foreground tabular-nums">
          {String(props.value ?? '')}
        </div>
        {props.sublabel ? (
          <div className="mt-0.5 text-xs text-muted-foreground/80 truncate">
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
  open: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  in_progress: 'bg-primary/15 text-primary border-primary/30',
  done: 'bg-muted/60 text-muted-foreground border-border',
  info: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  warning: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  success: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  danger: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
}

export const MaisonStatusBadgeComponent = createComponentImplementation(
  MaisonStatusBadgeApi,
  ({ props }) => (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium',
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
      <div className="glass-card rounded-xl p-4 border border-border/60 space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={cn(
                'h-8 w-8 rounded-lg flex items-center justify-center shrink-0',
                isInbound
                  ? 'bg-primary/15 text-primary'
                  : 'bg-sky-500/15 text-sky-400',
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
              <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                <Sparkles className="h-3 w-3" />
                {String(props.intent)}
              </span>
            ) : null}
            {props.status ? (
              <span className="rounded-md bg-secondary/70 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                {String(props.status)}
              </span>
            ) : null}
          </div>
        </div>

        <p className="text-sm text-foreground/90 leading-relaxed">
          {String(props.summary ?? '')}
        </p>

        {(props.onOpenTask || props.onOpenCustomer) && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {props.onOpenTask && (
              <button
                type="button"
                onClick={() => void props.onOpenTask?.()}
                className="text-xs font-medium text-primary hover:text-primary/80 transition-colors cursor-pointer"
              >
                View linked task →
              </button>
            )}
            {props.onOpenCustomer && (
              <button
                type="button"
                onClick={() => void props.onOpenCustomer?.()}
                className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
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
  requested: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  onboarding: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  active: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  paused: 'bg-secondary text-muted-foreground border-border',
  depleted: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
}

export const CreditBalanceCardComponent = createComponentImplementation(
  CreditBalanceCardApi,
  ({ props }) => (
    <div className="glass-card rounded-xl p-4 border border-border/60 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
            <Wallet className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-foreground truncate">
              {String(props.customerName ?? '')}
            </div>
            <div className="font-heading text-xl font-bold text-primary tabular-nums">
              {String(props.balanceFormatted ?? '$0.00 CAD')}
            </div>
          </div>
        </div>
        <span
          className={cn(
            'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium shrink-0',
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
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {props.onAddCredit && (
            <button
              type="button"
              onClick={() => void props.onAddCredit?.()}
              className="rounded-lg bg-primary/15 hover:bg-primary/25 text-primary px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer"
            >
              + Add CAD
            </button>
          )}
          {props.onRedeemCredit && (
            <button
              type="button"
              onClick={() => void props.onRedeemCredit?.()}
              className="rounded-lg bg-secondary hover:bg-secondary/80 text-foreground px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer"
            >
              − Redeem
            </button>
          )}
          {props.onViewHistory && (
            <button
              type="button"
              onClick={() => void props.onViewHistory?.()}
              className="text-xs font-medium text-muted-foreground hover:text-foreground ml-auto cursor-pointer"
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
    <div className="glass-card rounded-2xl p-5 border border-border/60 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
            <User className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-heading text-xl font-semibold tracking-tight text-foreground">
              {String(props.customerName ?? '')}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground mt-0.5">
              {props.phone ? <span className="tabular-nums">{String(props.phone)}</span> : null}
              {props.email ? <span>· {String(props.email)}</span> : null}
              <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-secondary/60">
                {String(props.identityKey ?? '')}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 text-right">
          <div className="rounded-lg bg-secondary/40 px-3 py-1.5">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Open Tasks
            </div>
            <div className="font-heading text-base font-semibold tabular-nums">
              {String(props.openTasksCount ?? '0')}
            </div>
          </div>
          <div className="rounded-lg bg-secondary/40 px-3 py-1.5">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
              AI Calls
            </div>
            <div className="font-heading text-base font-semibold tabular-nums">
              {String(props.totalCallsCount ?? '0')}
            </div>
          </div>
          <div className="rounded-lg bg-primary/10 px-3 py-1.5 border border-primary/20">
            <div className="text-[10px] uppercase tracking-wider text-primary/80">
              Credit (CAD)
            </div>
            <div className="font-heading text-base font-semibold text-primary tabular-nums">
              {String(props.creditBalanceFormatted ?? '$0.00')}
            </div>
          </div>
        </div>
      </div>

      {props.notes ? (
        <p className="text-sm text-muted-foreground leading-relaxed border-t border-border/50 pt-3">
          {String(props.notes)}
        </p>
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
        ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
        : tone === 'success'
          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
          : tone === 'danger'
            ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
            : 'border-primary/30 bg-primary/10 text-foreground'

    return (
      <div className={cn('rounded-xl border p-3.5 flex items-start gap-2.5', toneStyle)}>
        <Icon className="h-4 w-4 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <div className="text-sm font-semibold">{String(props.title ?? '')}</div>
          <div className="text-xs opacity-90 mt-0.5">{String(props.message ?? '')}</div>
        </div>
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
  ],
)
