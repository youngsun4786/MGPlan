import { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog'
import { Button } from '~/components/ui/button'
import { Label } from '~/components/ui/label'
import {
  STORE_CREDIT_STATUS_LABELS,
  STORE_CREDIT_TX_TYPE_LABELS,
  type StoreCreditStatus,
} from '~/lib/constants'
import { formatCad } from '~/lib/currency'
import { formatPhone } from '~/lib/phone'
import {
  fetchStoreCreditTransactions,
  updateStoreCreditStatus,
  type StoreCreditAccountWithCustomer,
  type StoreCreditTransactionWithStaff,
} from '~/server/credits'
import type { CreditTransactionMode } from './CreditTransactionDialog'
import { toast } from 'sonner'
import {
  Clock,
  FileSpreadsheet,
  Minus,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  User,
} from 'lucide-react'

interface CreditLedgerDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  account: StoreCreditAccountWithCustomer | null
  refreshKey?: number
  onOpenTransaction: (
    account: StoreCreditAccountWithCustomer,
    mode: CreditTransactionMode,
  ) => void
  onAccountUpdated: () => void | Promise<void>
}

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

export function CreditLedgerDrawer({
  open,
  onOpenChange,
  account,
  refreshKey = 0,
  onOpenTransaction,
  onAccountUpdated,
}: CreditLedgerDrawerProps) {
  const [transactions, setTransactions] = useState<StoreCreditTransactionWithStaff[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [status, setStatus] = useState<StoreCreditStatus>('requested')
  const [notes, setNotes] = useState('')
  const [isSavingStatus, setIsSavingStatus] = useState(false)

  useEffect(() => {
    if (account) {
      setStatus(account.status)
      setNotes(account.notes ?? '')
    }
  }, [account])

  useEffect(() => {
    if (!open || !account) return

    let cancelled = false
    setIsLoading(true)
    setLoadError(null)

    fetchStoreCreditTransactions({ data: { account_id: account.id } })
      .then((rows) => {
        if (!cancelled) {
          setTransactions(rows)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : 'Failed to load ledger history.',
          )
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [open, account?.id, account?.version, refreshKey])

  async function handleSaveStatus(e: React.FormEvent) {
    e.preventDefault()
    if (!account) return

    setIsSavingStatus(true)
    try {
      await updateStoreCreditStatus({
        data: {
          account_id: account.id,
          status,
          notes: notes.trim() || null,
        },
      })
      toast.success('Store credit status & notes updated.')
      await onAccountUpdated()
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to update status.',
      )
    } finally {
      setIsSavingStatus(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="fixed top-0 right-0 left-auto bottom-0 translate-x-0 translate-y-0 h-full max-h-screen w-full sm:max-w-xl rounded-none sm:rounded-l-2xl flex flex-col overflow-hidden border-l border-border/80 bg-popover p-0 gap-0">
        {account && (
          <>
            <div className="p-5 border-b border-border/60 space-y-4 shrink-0">
              <DialogHeader>
                <DialogTitle className="text-lg font-heading">
                  {account.customer?.name ?? 'Unknown Customer'}
                </DialogTitle>
                <DialogDescription className="flex flex-wrap items-center gap-2 text-xs">
                  {account.customer?.phone && (
                    <span className="tabular-nums">
                      {formatPhone(account.customer.phone)}
                    </span>
                  )}
                  {account.customer?.identity_key && (
                    <span className="font-mono text-[11px] rounded bg-secondary/70 px-1.5 py-0.5">
                      {account.customer.identity_key}
                    </span>
                  )}
                  {account.external_sheet_row_id && (
                    <span className="inline-flex items-center gap-1 rounded bg-primary/10 text-primary px-1.5 py-0.5 text-[11px]">
                      <FileSpreadsheet className="h-3 w-3" />
                      {account.external_sheet_row_id}
                    </span>
                  )}
                </DialogDescription>
              </DialogHeader>

              {/* Balance Card + Quick Actions */}
              <div className="bg-[var(--surface-subtle)] rounded-md p-4 border border-border flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    Current CAD Balance · v{account.version}
                  </div>
                  <div className="font-heading text-2xl font-bold text-primary tabular-nums mt-0.5">
                    {formatCad(account.balance_cents, { showCode: true })}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => onOpenTransaction(account, 'credit_add')}
                    className="bg-primary text-primary-foreground hover:bg-primary/90 gap-1"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add CAD
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => onOpenTransaction(account, 'credit_redeem')}
                    className="gap-1"
                  >
                    <Minus className="h-3.5 w-3.5" />
                    Redeem
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => onOpenTransaction(account, 'adjustment')}
                    title="Manual Adjustment"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              {/* Status Workflow Switcher + Notes */}
              <form onSubmit={handleSaveStatus} className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2 items-end">
                  <div className="space-y-1">
                    <Label htmlFor="drawer-status" className="text-xs">
                      Workflow Status
                    </Label>
                    <select
                      id="drawer-status"
                      value={status}
                      onChange={(e) =>
                        setStatus(e.target.value as StoreCreditStatus)
                      }
                      className="flex h-8 w-full rounded-lg border border-input bg-secondary/40 px-2.5 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                    >
                      {(
                        Object.entries(STORE_CREDIT_STATUS_LABELS) as [
                          StoreCreditStatus,
                          string,
                        ][]
                      ).map(([val, label]) => (
                        <option key={val} value={val}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <Button
                    type="submit"
                    size="sm"
                    variant="outline"
                    disabled={isSavingStatus}
                  >
                    {isSavingStatus ? 'Saving...' : 'Save Status'}
                  </Button>
                </div>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Internal notes on onboarding, package terms, or wallet pass status..."
                  className="flex w-full rounded-lg border border-input bg-secondary/20 px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 resize-none"
                />
              </form>
            </div>

            {/* Transaction Ledger List */}
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  CAD Transaction Ledger ({transactions.length})
                </h3>
                {isLoading && (
                  <RefreshCw className="h-3.5 w-3.5 text-muted-foreground animate-spin" />
                )}
              </div>

              {loadError && (
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                  {loadError}
                </div>
              )}

              {!isLoading && !loadError && transactions.length === 0 && (
                <div className="rounded-xl border border-dashed border-border/70 p-6 text-center text-xs text-muted-foreground">
                  No CAD transactions recorded yet. Use <strong>+ Add CAD</strong> to
                  post an opening deposit.
                </div>
              )}

              <div className="space-y-2">
                {transactions.map((tx) => {
                  const isPositive = tx.delta_cents > 0
                  return (
                    <div
                      key={tx.id}
                      className="bg-card rounded-md p-3.5 border border-border space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="rounded-md bg-secondary px-2 py-0.5 text-[11px] font-medium text-foreground">
                            {STORE_CREDIT_TX_TYPE_LABELS[tx.type]}
                          </span>
                          <span className="text-[11px] text-muted-foreground font-mono">
                            v{tx.balance_version}
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <div
                            className={`font-heading text-sm font-bold tabular-nums ${
                              isPositive ? 'text-[var(--state-success)]' : 'text-[var(--state-danger)]'
                            }`}
                          >
                            {formatCad(tx.delta_cents, {
                              showCode: true,
                              showSign: true,
                            })}
                          </div>
                          <div className="text-[11px] text-muted-foreground tabular-nums">
                            Balance:{' '}
                            {formatCad(tx.balance_after_cents, { showCode: true })}
                          </div>
                        </div>
                      </div>

                      <div className="text-xs text-foreground/90">{tx.reason}</div>

                      {tx.reference_note && (
                        <div className="text-[11px] text-muted-foreground">
                          Ref: {tx.reference_note}
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[11px] text-muted-foreground/80 pt-1 border-t border-border/40">
                        <span className="inline-flex items-center gap-1">
                          <User className="h-3 w-3" />
                          {tx.staff?.display_name ?? 'Staff'}
                        </span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="h-3 w-3" />
                          {formatDateTime(tx.occurred_at)}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
