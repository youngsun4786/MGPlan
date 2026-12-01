import { useCallback, useEffect, useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import type { ActionPayload, ProcessableMessage } from '@a2ui/web_core/v1_0'
import {
  FileSpreadsheet,
  LayoutGrid,
  List,
  Plus,
  Search,
  Wallet,
  X,
} from 'lucide-react'
import { MaisonA2uiSurface } from '~/components/a2ui/MaisonA2uiSurface'
import { MAISON_CATALOG_ID } from '~/lib/a2ui/catalog'
import {
  buildCreditAccountSurface,
  buildStoreCreditsKpiSurface,
} from '~/lib/a2ui/surfaces'
import {
  STORE_CREDIT_STATUS,
  STORE_CREDIT_STATUS_LABELS,
  type StoreCreditStatus,
} from '~/lib/constants'
import { formatCad } from '~/lib/currency'
import { formatPhone } from '~/lib/phone'
import { supabaseBrowserClient } from '~/lib/supabase.browser'
import {
  computeStoreCreditsKpis,
  fetchCustomersForCreditPicker,
  fetchStoreCreditAccounts,
  type StoreCreditAccountWithCustomer,
  type StoreCreditCustomerSummary,
  type StoreCreditsKpiStats,
} from '~/server/credits'
import { Button } from '~/components/ui/button'
import { NewCreditRequestDialog } from '~/components/credits/NewCreditRequestDialog'
import {
  CreditTransactionDialog,
  type CreditTransactionMode,
} from '~/components/credits/CreditTransactionDialog'
import { CreditLedgerDrawer } from '~/components/credits/CreditLedgerDrawer'
import { SheetImportDialog } from '~/components/credits/SheetImportDialog'

export const Route = createFileRoute('/_auth/credits')({
  loader: async () => {
    const [creditsData, customers] = await Promise.all([
      fetchStoreCreditAccounts(),
      fetchCustomersForCreditPicker(),
    ])
    return {
      initialAccounts: creditsData.accounts,
      initialKpis: creditsData.kpis,
      initialCustomers: customers,
    }
  },
  component: CreditsRoutePage,
})

type StatusFilterValue = 'all' | StoreCreditStatus
type ViewMode = 'cards' | 'table'

const STATUS_FILTER_OPTIONS: Array<{ value: StatusFilterValue; label: string }> = [
  { value: 'all', label: 'All' },
  { value: STORE_CREDIT_STATUS.REQUESTED, label: 'Requested' },
  { value: STORE_CREDIT_STATUS.ONBOARDING, label: 'Onboarding' },
  { value: STORE_CREDIT_STATUS.ACTIVE, label: 'Active' },
  { value: STORE_CREDIT_STATUS.PAUSED, label: 'Paused' },
  { value: STORE_CREDIT_STATUS.DEPLETED, label: 'Depleted' },
]

const STATUS_BADGE_CLASS: Record<StoreCreditStatus, string> = {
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

const WALLET_INTEGRATION_NOTICE_MESSAGES: ProcessableMessage[] = [
  {
    version: '1.0',
    createSurface: {
      surfaceId: 'wallet_integration_notice',
      catalogId: MAISON_CATALOG_ID,
    },
  },
  {
    version: '1.0',
    updateComponents: {
      surfaceId: 'wallet_integration_notice',
      components: [
        {
          id: 'root',
          component: 'ActionNotice',
          title: 'Apple & Google Wallet Pass Sync Ready',
          message:
            'Every customer retains an immutable identity_key and CAD integer-cent ledger, ready for upcoming wallet-generator Apple Wallet and Google Wallet pass issuance.',
          tone: 'info',
        },
      ],
    },
  },
]

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      month: 'short',
      day: 'numeric',
    }).format(new Date(iso))
  } catch {
    return ''
  }
}

function buildLastActivityLabel(account: StoreCreditAccountWithCustomer): string {
  const parts: string[] = []
  if (account.customer?.phone) {
    parts.push(formatPhone(account.customer.phone))
  }
  if (account.external_sheet_row_id) {
    parts.push(`Sheet: ${account.external_sheet_row_id}`)
  }
  const updated = formatShortDate(account.updated_at)
  if (updated) {
    parts.push(`Updated ${updated}`)
  }
  parts.push(`v${account.version}`)
  return parts.join(' · ')
}

function CreditAccountA2uiCard({
  account,
  onAction,
}: {
  account: StoreCreditAccountWithCustomer
  onAction: (action: ActionPayload) => void
}) {
  const messages = useMemo(
    () =>
      buildCreditAccountSurface({
        id: account.id,
        customerName: account.customer?.name ?? 'Unknown Customer',
        balanceCents: account.balance_cents,
        status: account.status,
        lastActivity: buildLastActivityLabel(account),
      }),
    [
      account.id,
      account.customer?.name,
      account.customer?.phone,
      account.balance_cents,
      account.status,
      account.external_sheet_row_id,
      account.updated_at,
      account.version,
    ],
  )

  return <MaisonA2uiSurface messages={messages} onAction={onAction} />
}

export interface StoreCreditsViewProps {
  initialAccounts: StoreCreditAccountWithCustomer[]
  initialKpis?: StoreCreditsKpiStats
  initialCustomers?: StoreCreditCustomerSummary[]
  enableRealtime?: boolean
  onRefresh?: () => Promise<{
    accounts: StoreCreditAccountWithCustomer[]
    customers?: StoreCreditCustomerSummary[]
  }>
}

const EMPTY_CUSTOMERS: StoreCreditCustomerSummary[] = []

export function StoreCreditsView({
  initialAccounts,
  initialCustomers = EMPTY_CUSTOMERS,
  enableRealtime = true,
  onRefresh,
}: StoreCreditsViewProps) {
  const [accounts, setAccounts] =
    useState<StoreCreditAccountWithCustomer[]>(initialAccounts)
  const [customers, setCustomers] =
    useState<StoreCreditCustomerSummary[]>(initialCustomers)
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [viewMode, setViewMode] = useState<ViewMode>('cards')

  const [newRequestOpen, setNewRequestOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [txDialogOpen, setTxDialogOpen] = useState(false)
  const [txMode, setTxMode] = useState<CreditTransactionMode>('credit_add')
  const [txAccountId, setTxAccountId] = useState<string | null>(null)
  const [ledgerOpen, setLedgerOpen] = useState(false)
  const [ledgerAccountId, setLedgerAccountId] = useState<string | null>(null)
  const [ledgerRefreshKey, setLedgerRefreshKey] = useState(0)

  useEffect(() => {
    setAccounts(initialAccounts)
  }, [initialAccounts])

  useEffect(() => {
    setCustomers(initialCustomers)
  }, [initialCustomers])

  const refreshAll = useCallback(async () => {
    if (onRefresh) {
      const next = await onRefresh()
      setAccounts(next.accounts)
      if (next.customers) setCustomers(next.customers)
      setLedgerRefreshKey((k) => k + 1)
      return
    }

    const [creditsData, nextCustomers] = await Promise.all([
      fetchStoreCreditAccounts(),
      fetchCustomersForCreditPicker(),
    ])
    setAccounts(creditsData.accounts)
    setCustomers(nextCustomers)
    setLedgerRefreshKey((k) => k + 1)
  }, [onRefresh])

  useEffect(() => {
    if (!enableRealtime) return

    const channel = supabaseBrowserClient
      .channel('store_credit_accounts:all')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'store_credit_accounts',
        },
        () => {
          void refreshAll()
        },
      )
      .subscribe()

    return () => {
      void supabaseBrowserClient.removeChannel(channel)
    }
  }, [enableRealtime, refreshAll])

  const kpis = useMemo(() => computeStoreCreditsKpis(accounts), [accounts])
  const kpiMessages = useMemo(() => buildStoreCreditsKpiSurface(kpis), [kpis])

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilterValue, number> = {
      all: accounts.length,
      requested: 0,
      onboarding: 0,
      active: 0,
      paused: 0,
      depleted: 0,
    }
    for (const acc of accounts) {
      counts[acc.status] += 1
    }
    return counts
  }, [accounts])

  const existingCustomerIds = useMemo(
    () => new Set(accounts.map((a) => a.customer_id)),
    [accounts],
  )

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return accounts.filter((acc) => {
      if (statusFilter !== 'all' && acc.status !== statusFilter) {
        return false
      }
      if (!q) return true
      const haystack = [
        acc.customer?.name ?? '',
        acc.customer?.phone ?? '',
        acc.customer?.phone_normalized ?? '',
        acc.customer?.identity_key ?? '',
        acc.notes ?? '',
        acc.external_sheet_row_id ?? '',
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [accounts, statusFilter, searchQuery])

  const accountById = useMemo(() => {
    const map = new Map<string, StoreCreditAccountWithCustomer>()
    for (const acc of accounts) {
      map.set(acc.id, acc)
    }
    return map
  }, [accounts])

  const activeTxAccount = txAccountId ? (accountById.get(txAccountId) ?? null) : null
  const activeLedgerAccount = ledgerAccountId
    ? (accountById.get(ledgerAccountId) ?? null)
    : null

  function handleKpiAction(action: ActionPayload) {
    if (action.name === 'filter_status') {
      const nextStatus = action.context?.status
      if (
        nextStatus === 'all' ||
        nextStatus === 'requested' ||
        nextStatus === 'onboarding' ||
        nextStatus === 'active' ||
        nextStatus === 'paused' ||
        nextStatus === 'depleted'
      ) {
        setStatusFilter(nextStatus)
      }
    }
  }

  function openTransactionForAccount(
    account: StoreCreditAccountWithCustomer,
    mode: CreditTransactionMode,
  ) {
    setTxAccountId(account.id)
    setTxMode(mode)
    setTxDialogOpen(true)
  }

  function openLedgerForAccount(account: StoreCreditAccountWithCustomer) {
    setLedgerAccountId(account.id)
    setLedgerOpen(true)
  }

  function handleAccountCardAction(action: ActionPayload) {
    const accountId =
      typeof action.context?.accountId === 'string'
        ? action.context.accountId
        : null
    if (!accountId) return
    const acc = accountById.get(accountId)
    if (!acc) return

    if (action.name === 'add_credit') {
      openTransactionForAccount(acc, 'credit_add')
    } else if (action.name === 'redeem_credit') {
      openTransactionForAccount(acc, 'credit_redeem')
    } else if (action.name === 'view_history') {
      openLedgerForAccount(acc)
    }
  }

  return (
    <main className="flex flex-col min-h-full">
      {/* 64px header */}
      <header className="h-16 px-5 lg:px-8 border-b border-border bg-background flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Store Credits
        </h1>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => setImportOpen(true)}
            className="h-9 rounded-md px-3 gap-1.5 text-sm font-medium cursor-pointer"
          >
            <FileSpreadsheet className="h-4 w-4 text-muted-foreground" />
            <span>Import Google Sheet / CSV</span>
          </Button>
          <Button
            type="button"
            onClick={() => setNewRequestOpen(true)}
            className="bg-primary text-primary-foreground hover:bg-primary/90 h-9 rounded-md px-3.5 gap-1.5 text-sm font-medium cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>New Credit Request</span>
          </Button>
        </div>
      </header>

      {/* Flush A2UI v1.0 KPI Strip */}
      <section aria-label="Store credit summary metrics">
        <MaisonA2uiSurface messages={kpiMessages} onAction={handleKpiAction} />
      </section>

      {/* Compact Filter Bar + Search + View Mode */}
      <section className="px-5 lg:px-8 py-3 border-b border-border bg-background space-y-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px] max-w-[340px]">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Search store credit accounts"
              placeholder="Search customer, phone, sheet row, or notes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-8.5 text-sm pl-8.5 pr-8 rounded-md bg-card border border-input text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div
            className="inline-flex flex-wrap rounded-md border border-input bg-card divide-x divide-border overflow-hidden"
            role="tablist"
            aria-label="Filter by status"
          >
            {STATUS_FILTER_OPTIONS.map((opt) => {
              const active = statusFilter === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(opt.value)}
                  className={`inline-flex items-center gap-1.5 px-2.5 h-8.5 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-foreground text-background'
                      : 'text-muted-foreground hover:text-foreground hover:bg-secondary/60'
                  }`}
                >
                  <span>{opt.label}</span>
                  <span className="tabular-nums opacity-75">
                    {statusCounts[opt.value]}
                  </span>
                </button>
              )
            })}
          </div>

          <div
            className="inline-flex rounded-md border border-input bg-card divide-x divide-border overflow-hidden ml-auto"
            role="group"
            aria-label="View mode"
          >
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              aria-pressed={viewMode === 'cards'}
              className={`inline-flex items-center gap-1.5 px-2.5 h-8.5 text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'cards'
                  ? 'bg-foreground text-background'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              A2UI Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-pressed={viewMode === 'table'}
              className={`inline-flex items-center gap-1.5 px-2.5 h-8.5 text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-foreground text-background'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Compact Table
            </button>
          </div>
        </div>
      </section>

      {/* Accounts Listing */}
      {filteredAccounts.length === 0 ? (
        <div className="py-20 px-4 text-center space-y-2">
          <div className="h-11 w-11 rounded-md border border-border bg-card flex items-center justify-center mx-auto mb-3">
            <Wallet className="h-5 w-5 text-muted-foreground" />
          </div>
          <h2 className="text-base font-semibold text-foreground">
            {accounts.length === 0
              ? 'No CAD store credit accounts yet'
              : 'No matching store credit accounts'}
          </h2>
          <p className="text-sm text-muted-foreground max-w-sm mx-auto">
            {accounts.length === 0
              ? 'Create a new credit request or import existing customer balances from Google Sheets.'
              : 'Try switching the status filter or clearing your search query.'}
          </p>
          {accounts.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all')
                setSearchQuery('')
              }}
              className="mt-2 text-sm font-medium text-primary hover:underline cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>
      ) : viewMode === 'cards' ? (
        <section
          aria-label="Store credit accounts grid"
          className="px-5 lg:px-8 py-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {filteredAccounts.map((account) => (
            <div key={account.id}>
              <CreditAccountA2uiCard
                account={account}
                onAction={handleAccountCardAction}
              />
            </div>
          ))}
        </section>
      ) : (
        <section
          aria-label="Store credit accounts table"
          className="w-full overflow-x-auto bg-card border-b border-border"
        >
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--surface-subtle)] text-muted-foreground border-b border-border">
              <tr>
                <th className="px-5 lg:px-8 py-2.5 font-medium">Customer</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium text-right">
                  Balance (CAD)
                </th>
                <th className="px-4 py-2.5 font-medium">Notes / Source</th>
                <th className="px-5 lg:px-8 py-2.5 font-medium text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredAccounts.map((acc) => (
                <tr
                  key={acc.id}
                  className="bg-card even:bg-[var(--surface-row-alt)] hover:bg-[var(--surface-subtle)] transition-colors"
                >
                  <td className="px-5 lg:px-8 py-3.5">
                    <div className="font-semibold text-sm text-foreground">
                      {acc.customer?.name ?? 'Unknown Customer'}
                    </div>
                    <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-2 mt-0.5">
                      {acc.customer?.phone && (
                        <span className="tabular-nums">
                          {formatPhone(acc.customer.phone)}
                        </span>
                      )}
                      {acc.customer?.identity_key && (
                        <span className="font-mono text-[11px]">
                          {acc.customer.identity_key}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <span
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASS[acc.status]}`}
                    >
                      {STORE_CREDIT_STATUS_LABELS[acc.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <div className="text-sm font-semibold text-foreground tabular-nums">
                      {formatCad(acc.balance_cents, { showCode: true })}
                    </div>
                    <div className="text-[11px] text-muted-foreground font-mono">
                      v{acc.version}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 max-w-[260px]">
                    <div className="truncate text-muted-foreground">
                      {acc.notes || '—'}
                    </div>
                    {acc.external_sheet_row_id && (
                      <div className="text-[11px] text-primary font-mono truncate">
                        Sheet: {acc.external_sheet_row_id}
                      </div>
                    )}
                  </td>
                  <td className="px-5 lg:px-8 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openTransactionForAccount(acc, 'credit_add')}
                        className="rounded-md bg-primary hover:bg-primary/90 text-primary-foreground px-2.5 py-1 text-xs font-medium cursor-pointer"
                      >
                        + Add
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openTransactionForAccount(acc, 'credit_redeem')
                        }
                        className="rounded-md border border-border bg-card hover:bg-secondary text-foreground px-2.5 py-1 text-xs font-medium cursor-pointer"
                      >
                        − Redeem
                      </button>
                      <button
                        type="button"
                        onClick={() => openLedgerForAccount(acc)}
                        className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline px-1.5 py-1 cursor-pointer"
                      >
                        Ledger →
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* Subtle Wallet-Generator Integration Notice (A2UI v1.0 ActionNotice) */}
      <section aria-label="Wallet pass integration notice" className="px-5 lg:px-8 py-5 pb-20">
        <MaisonA2uiSurface messages={WALLET_INTEGRATION_NOTICE_MESSAGES} />
      </section>

      <NewCreditRequestDialog
        open={newRequestOpen}
        onOpenChange={setNewRequestOpen}
        customers={customers}
        existingCustomerIds={existingCustomerIds}
        onCreated={refreshAll}
      />

      <CreditTransactionDialog
        open={txDialogOpen}
        onOpenChange={setTxDialogOpen}
        account={activeTxAccount}
        initialMode={txMode}
        onSuccess={refreshAll}
      />

      <CreditLedgerDrawer
        open={ledgerOpen}
        onOpenChange={setLedgerOpen}
        account={activeLedgerAccount}
        refreshKey={ledgerRefreshKey}
        onOpenTransaction={openTransactionForAccount}
        onAccountUpdated={refreshAll}
      />

      <SheetImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={refreshAll}
      />
    </main>
  )
}

function CreditsRoutePage() {
  const { initialAccounts, initialKpis, initialCustomers } =
    Route.useLoaderData()
  return (
    <StoreCreditsView
      initialAccounts={initialAccounts}
      initialKpis={initialKpis}
      initialCustomers={initialCustomers}
    />
  )
}
