import type { ProcessableMessage } from '@a2ui/web_core/v1_0'
import { MAISON_CATALOG_ID } from './catalog'
import { formatCad } from '~/lib/currency'
import {
  CALL_PROCESSING_STATUS_LABELS,
  EMAIL_CATEGORY_LABELS,
  EMAIL_SWEEP_STATUS_LABELS,
  EMAIL_TRIAGE_STATUS_LABELS,
  STORE_CREDIT_STATUS_LABELS,
  type CallDirection,
  type CallProcessingStatus,
  type EmailCategory,
  type EmailSweepStatus,
  type EmailTriageStatus,
  type StoreCreditStatus,
} from '~/lib/constants'

export interface ControlTowerKpiMetrics {
  openTasks: number
  inProgressTasks: number
  aiCallsToday: number
  pendingCreditRequests: number
  totalActiveCreditsCents: number
}

export function buildControlTowerKpiSurface(
  metrics: ControlTowerKpiMetrics,
): ProcessableMessage[] {
  const surfaceId = 'control-tower-kpis'
  return [
    {
      version: '1.0',
      createSurface: {
        surfaceId,
        catalogId: MAISON_CATALOG_ID,
      },
    },
    {
      version: '1.0',
      updateComponents: {
        surfaceId,
        components: [
          {
            id: 'root',
            component: 'KpiGrid',
            columns: 4,
            children: ['kpi_open', 'kpi_calls', 'kpi_credit_req', 'kpi_credit_cad'],
          },
          {
            id: 'kpi_open',
            component: 'KpiMetricCard',
            label: 'Open Requests',
            value: { '@path': '/openTasks' },
            sublabel: { '@path': '/inProgressLabel' },
            tone: 'amber',
            onSelect: { event: { name: 'navigate', context: { to: '/' } } },
          },
          {
            id: 'kpi_calls',
            component: 'KpiMetricCard',
            label: 'AI Calls Today',
            value: { '@path': '/aiCallsToday' },
            sublabel: 'Recorded & summarized',
            tone: 'teal',
            onSelect: { event: { name: 'navigate', context: { to: '/calls' } } },
          },
          {
            id: 'kpi_credit_req',
            component: 'KpiMetricCard',
            label: 'Credit Requests',
            value: { '@path': '/pendingCreditRequests' },
            sublabel: 'Awaiting onboarding',
            tone: 'default',
            onSelect: { event: { name: 'navigate', context: { to: '/credits' } } },
          },
          {
            id: 'kpi_credit_cad',
            component: 'KpiMetricCard',
            label: 'Active Credits',
            value: { '@path': '/totalCreditsCad' },
            sublabel: 'Total liability (CAD)',
            tone: 'teal',
            onSelect: { event: { name: 'navigate', context: { to: '/credits' } } },
          },
        ],
      },
    },
    {
      version: '1.0',
      updateDataModel: {
        surfaceId,
        path: '/',
        value: {
          openTasks: String(metrics.openTasks),
          inProgressLabel: `${metrics.inProgressTasks} in progress`,
          aiCallsToday: String(metrics.aiCallsToday),
          pendingCreditRequests: String(metrics.pendingCreditRequests),
          totalCreditsCad: formatCad(metrics.totalActiveCreditsCents),
        },
      },
    },
  ]
}

export interface CallSummarySurfaceInput {
  id: string
  direction: CallDirection
  caller_name?: string | null
  caller_phone: string
  duration_seconds?: number | null
  summary?: string | null
  processing_status: CallProcessingStatus
  intent?: string | null
  task_id?: string | null
  customer_id?: string | null
  a2ui_messages?: unknown
}

function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) return ''
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`
}

export function buildCallSummarySurface(
  call: CallSummarySurfaceInput,
): ProcessableMessage[] {
  // If a remote phone AI agent already delivered valid A2UI v1.0 messages, pass them through
  if (Array.isArray(call.a2ui_messages) && call.a2ui_messages.length > 0) {
    return call.a2ui_messages as ProcessableMessage[]
  }

  const surfaceId = `call-summary-${call.id}`
  const card: Record<string, unknown> = {
    id: 'root',
    component: 'CallSummaryCard',
    direction: call.direction,
    callerName: { '@path': '/callerName' },
    callerPhone: { '@path': '/callerPhone' },
    durationLabel: { '@path': '/durationLabel' },
    summary: { '@path': '/summary' },
    intent: { '@path': '/intent' },
    status: { '@path': '/status' },
  }

  if (call.task_id) {
    card.onOpenTask = {
      event: { name: 'open_task', context: { taskId: call.task_id } },
    }
  }
  if (call.customer_id) {
    card.onOpenCustomer = {
      event: { name: 'open_customer', context: { customerId: call.customer_id } },
    }
  }

  return [
    {
      version: '1.0',
      createSurface: {
        surfaceId,
        catalogId: MAISON_CATALOG_ID,
      },
    },
    {
      version: '1.0',
      updateComponents: {
        surfaceId,
        components: [card],
      },
    },
    {
      version: '1.0',
      updateDataModel: {
        surfaceId,
        path: '/',
        value: {
          callerName: call.caller_name ?? call.caller_phone,
          callerPhone: call.caller_phone,
          durationLabel: formatDuration(call.duration_seconds),
          summary:
            call.summary ?? 'Call recorded. AI summary is pending or unavailable.',
          intent: call.intent ?? '',
          status: CALL_PROCESSING_STATUS_LABELS[call.processing_status],
        },
      },
    },
  ]
}

export interface CustomerBriefSurfaceInput {
  id: string
  name: string
  phone?: string | null
  email?: string | null
  identity_key: string
  openTasksCount: number
  totalCallsCount: number
  creditBalanceCents: number
  notes?: string | null
}

export function buildCustomerBriefSurface(
  brief: CustomerBriefSurfaceInput,
): ProcessableMessage[] {
  const surfaceId = `customer-brief-${brief.id}`
  return [
    {
      version: '1.0',
      createSurface: {
        surfaceId,
        catalogId: MAISON_CATALOG_ID,
      },
    },
    {
      version: '1.0',
      updateComponents: {
        surfaceId,
        components: [
          {
            id: 'root',
            component: 'CustomerBriefCard',
            customerName: { '@path': '/name' },
            phone: { '@path': '/phone' },
            email: { '@path': '/email' },
            identityKey: { '@path': '/identityKey' },
            openTasksCount: { '@path': '/openTasksCount' },
            totalCallsCount: { '@path': '/totalCallsCount' },
            creditBalanceFormatted: { '@path': '/creditBalanceFormatted' },
            notes: { '@path': '/notes' },
          },
        ],
      },
    },
    {
      version: '1.0',
      updateDataModel: {
        surfaceId,
        path: '/',
        value: {
          name: brief.name,
          phone: brief.phone ?? '',
          email: brief.email ?? '',
          identityKey: brief.identity_key,
          openTasksCount: String(brief.openTasksCount),
          totalCallsCount: String(brief.totalCallsCount),
          creditBalanceFormatted: formatCad(brief.creditBalanceCents),
          notes: brief.notes ?? '',
        },
      },
    },
  ]
}

export interface StoreCreditsKpiInput {
  totalBalanceCents: number
  requestedCount: number
  activeCount: number
  totalAccounts: number
}

export function buildStoreCreditsKpiSurface(
  stats: StoreCreditsKpiInput,
): ProcessableMessage[] {
  const surfaceId = 'store-credits-kpis'
  return [
    {
      version: '1.0',
      createSurface: {
        surfaceId,
        catalogId: MAISON_CATALOG_ID,
      },
    },
    {
      version: '1.0',
      updateComponents: {
        surfaceId,
        components: [
          {
            id: 'root',
            component: 'KpiGrid',
            columns: 4,
            children: ['sc_total', 'sc_requested', 'sc_active', 'sc_all'],
          },
          {
            id: 'sc_total',
            component: 'KpiMetricCard',
            label: 'Total Credit Balance',
            value: { '@path': '/totalBalance' },
            sublabel: 'Combined CAD liability',
            tone: 'teal',
          },
          {
            id: 'sc_requested',
            component: 'KpiMetricCard',
            label: 'Requested Setup',
            value: { '@path': '/requestedCount' },
            sublabel: 'Awaiting onboarding / pass',
            tone: 'amber',
            onSelect: {
              event: { name: 'filter_status', context: { status: 'requested' } },
            },
          },
          {
            id: 'sc_active',
            component: 'KpiMetricCard',
            label: 'Active Accounts',
            value: { '@path': '/activeCount' },
            sublabel: 'Positive CAD balance',
            tone: 'default',
            onSelect: {
              event: { name: 'filter_status', context: { status: 'active' } },
            },
          },
          {
            id: 'sc_all',
            component: 'KpiMetricCard',
            label: 'Total Customers',
            value: { '@path': '/totalAccounts' },
            sublabel: 'Migrated + in-app',
            tone: 'default',
            onSelect: {
              event: { name: 'filter_status', context: { status: 'all' } },
            },
          },
        ],
      },
    },
    {
      version: '1.0',
      updateDataModel: {
        surfaceId,
        path: '/',
        value: {
          totalBalance: formatCad(stats.totalBalanceCents, { showCode: true }),
          requestedCount: String(stats.requestedCount),
          activeCount: String(stats.activeCount),
          totalAccounts: String(stats.totalAccounts),
        },
      },
    },
  ]
}

export interface CreditAccountSurfaceInput {
  id: string
  customerName: string
  balanceCents: number
  status: StoreCreditStatus
  lastActivity?: string | null
}

export function buildCreditAccountSurface(
  account: CreditAccountSurfaceInput,
): ProcessableMessage[] {
  const surfaceId = `credit-account-${account.id}`
  return [
    {
      version: '1.0',
      createSurface: {
        surfaceId,
        catalogId: MAISON_CATALOG_ID,
      },
    },
    {
      version: '1.0',
      updateComponents: {
        surfaceId,
        components: [
          {
            id: 'root',
            component: 'CreditBalanceCard',
            customerName: { '@path': '/customerName' },
            balanceFormatted: { '@path': '/balanceFormatted' },
            status: account.status,
            statusLabel: { '@path': '/statusLabel' },
            lastActivity: { '@path': '/lastActivity' },
            onAddCredit: {
              event: { name: 'add_credit', context: { accountId: account.id } },
            },
            onRedeemCredit: {
              event: { name: 'redeem_credit', context: { accountId: account.id } },
            },
            onViewHistory: {
              event: { name: 'view_history', context: { accountId: account.id } },
            },
          },
        ],
      },
    },
    {
      version: '1.0',
      updateDataModel: {
        surfaceId,
        path: '/',
        value: {
          customerName: account.customerName,
          balanceFormatted: formatCad(account.balanceCents, { showCode: true }),
          statusLabel: STORE_CREDIT_STATUS_LABELS[account.status],
          lastActivity: account.lastActivity ?? '',
        },
      },
    },
  ]
}

export interface EmailSweepsKpiInput {
  sweptToday: number
  tasksCreatedToday: number
  skippedToday: number
  lastSweepLabel: string
  lastSweepStatus: EmailSweepStatus | null
}

export function buildEmailSweepsKpiSurface(
  stats: EmailSweepsKpiInput,
): ProcessableMessage[] {
  const surfaceId = 'email-sweeps-kpis'
  const lastSweepSub = stats.lastSweepStatus
    ? `Status: ${EMAIL_SWEEP_STATUS_LABELS[stats.lastSweepStatus]}`
    : 'Scheduled every 30 min'

  return [
    {
      version: '1.0',
      createSurface: {
        surfaceId,
        catalogId: MAISON_CATALOG_ID,
      },
    },
    {
      version: '1.0',
      updateComponents: {
        surfaceId,
        components: [
          {
            id: 'root',
            component: 'KpiGrid',
            columns: 4,
            children: ['em_swept', 'em_created', 'em_skipped', 'em_last'],
          },
          {
            id: 'em_swept',
            component: 'KpiMetricCard',
            label: 'Swept Today',
            value: { '@path': '/sweptToday' },
            sublabel: 'Gmail messages triaged',
            tone: 'default',
            onSelect: {
              event: { name: 'filter_triage', context: { status: 'all' } },
            },
          },
          {
            id: 'em_created',
            component: 'KpiMetricCard',
            label: 'Tasks Created',
            value: { '@path': '/tasksCreatedToday' },
            sublabel: 'Added to Requests Queue',
            tone: 'teal',
            onSelect: {
              event: { name: 'filter_triage', context: { status: 'task_created' } },
            },
          },
          {
            id: 'em_skipped',
            component: 'KpiMetricCard',
            label: 'Skipped Noise',
            value: { '@path': '/skippedToday' },
            sublabel: 'Click to audit or promote',
            tone: 'amber',
            onSelect: {
              event: { name: 'filter_triage', context: { status: 'skipped' } },
            },
          },
          {
            id: 'em_last',
            component: 'KpiMetricCard',
            label: 'Last Sweep',
            value: { '@path': '/lastSweepLabel' },
            sublabel: { '@path': '/lastSweepSub' },
            tone: stats.lastSweepStatus === 'failed' ? 'rose' : 'default',
          },
        ],
      },
    },
    {
      version: '1.0',
      updateDataModel: {
        surfaceId,
        path: '/',
        value: {
          sweptToday: String(stats.sweptToday),
          tasksCreatedToday: String(stats.tasksCreatedToday),
          skippedToday: String(stats.skippedToday),
          lastSweepLabel: stats.lastSweepLabel,
          lastSweepSub,
        },
      },
    },
  ]
}

export interface EmailSummarySurfaceInput {
  id: string
  sender_name?: string | null
  sender_email: string
  subject: string
  received_label?: string | null
  category: EmailCategory
  triage_status: EmailTriageStatus
  summary?: string | null
  relevance_reason?: string | null
  confidence?: number | null
  task_id?: string | null
  customer_id?: string | null
}

export function buildEmailSummarySurface(
  record: EmailSummarySurfaceInput,
): ProcessableMessage[] {
  const surfaceId = `email-summary-${record.id}`
  const card: Record<string, unknown> = {
    id: 'root',
    component: 'EmailSummaryCard',
    senderName: { '@path': '/senderName' },
    senderEmail: { '@path': '/senderEmail' },
    subject: { '@path': '/subject' },
    receivedLabel: { '@path': '/receivedLabel' },
    categoryLabel: { '@path': '/categoryLabel' },
    triageStatus: record.triage_status,
    triageLabel: { '@path': '/triageLabel' },
    summary: { '@path': '/summary' },
    relevanceReason: { '@path': '/relevanceReason' },
    confidenceLabel: { '@path': '/confidenceLabel' },
  }

  if (record.task_id) {
    card.onOpenTask = {
      event: { name: 'open_task', context: { taskId: record.task_id } },
    }
  } else {
    card.onPromoteToTask = {
      event: { name: 'promote_to_task', context: { emailRecordId: record.id } },
    }
  }

  if (record.customer_id) {
    card.onOpenCustomer = {
      event: { name: 'open_customer', context: { customerId: record.customer_id } },
    }
  }

  const confidenceLabel =
    typeof record.confidence === 'number' && Number.isFinite(record.confidence)
      ? `${Math.round(record.confidence * 100)}%`
      : ''

  return [
    {
      version: '1.0',
      createSurface: {
        surfaceId,
        catalogId: MAISON_CATALOG_ID,
      },
    },
    {
      version: '1.0',
      updateComponents: {
        surfaceId,
        components: [card],
      },
    },
    {
      version: '1.0',
      updateDataModel: {
        surfaceId,
        path: '/',
        value: {
          senderName: record.sender_name ?? '',
          senderEmail: record.sender_email,
          subject: record.subject || '(No Subject)',
          receivedLabel: record.received_label ?? '',
          categoryLabel: EMAIL_CATEGORY_LABELS[record.category],
          triageLabel: EMAIL_TRIAGE_STATUS_LABELS[record.triage_status],
          summary: record.summary || record.subject || 'Email triaged by Maison Gmail sweep.',
          relevanceReason: record.relevance_reason ?? '',
          confidenceLabel,
        },
      },
    },
  ]
}
