import { useEffect, useMemo, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { formatCad, parseCadToCents } from '~/lib/currency'
import {
  recordStoreCreditTransaction,
  type StoreCreditAccountWithCustomer,
} from '~/server/credits'
import { toast } from 'sonner'
import { ArrowDownLeft, ArrowUpRight, SlidersHorizontal } from 'lucide-react'

export type CreditTransactionMode = 'credit_add' | 'credit_redeem' | 'adjustment'

interface CreditTransactionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  account: StoreCreditAccountWithCustomer | null
  initialMode: CreditTransactionMode
  onSuccess: () => void | Promise<void>
}

const QUICK_ADD_CENTS = [5000, 10000, 20000, 50000]
const QUICK_REDEEM_CENTS = [5000, 10000, 15000]

export function CreditTransactionDialog({
  open,
  onOpenChange,
  account,
  initialMode,
  onSuccess,
}: CreditTransactionDialogProps) {
  const [mode, setMode] = useState<CreditTransactionMode>(initialMode)
  const [amountInput, setAmountInput] = useState('')
  const [reason, setReason] = useState('')
  const [referenceNote, setReferenceNote] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (open) {
      setMode(initialMode)
      setAmountInput('')
      setReason('')
      setReferenceNote('')
      setErrorMessage(null)
    }
  }, [open, initialMode, account?.id])

  const parsedInputCents = useMemo(() => {
    if (!amountInput.trim()) return null
    return parseCadToCents(amountInput)
  }, [amountInput])

  const deltaCents = useMemo(() => {
    if (parsedInputCents === null || parsedInputCents === 0) return null
    if (mode === 'credit_add') {
      return parsedInputCents > 0 ? parsedInputCents : null
    }
    if (mode === 'credit_redeem') {
      return -Math.abs(parsedInputCents)
    }
    // adjustment supports positive or negative CAD delta
    return parsedInputCents
  }, [mode, parsedInputCents])

  const currentBalanceCents = account?.balance_cents ?? 0
  const resultingBalanceCents =
    deltaCents !== null ? currentBalanceCents + deltaCents : currentBalanceCents
  const isInsufficient = deltaCents !== null && resultingBalanceCents < 0

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!account) return
    setErrorMessage(null)

    if (deltaCents === null || deltaCents === 0) {
      setErrorMessage(
        mode === 'adjustment'
          ? 'Enter a non-zero CAD adjustment (e.g. +25.00 or -15.00).'
          : 'Enter a valid positive CAD dollar amount (e.g. 100.00).',
      )
      return
    }
    if (resultingBalanceCents < 0) {
      setErrorMessage(
        `Insufficient balance. Available balance is ${formatCad(currentBalanceCents, { showCode: true })}.`,
      )
      return
    }
    if (!reason.trim()) {
      setErrorMessage('A reason is required for the audit ledger.')
      return
    }

    setIsSubmitting(true)
    try {
      await recordStoreCreditTransaction({
        data: {
          account_id: account.id,
          type: mode,
          delta_cents: deltaCents,
          reason: reason.trim(),
          reference_note: referenceNote.trim() || null,
          expected_version: account.version,
        },
      })

      toast.success(
        `Recorded ${formatCad(deltaCents, { showCode: true, showSign: true })} for ${account.customer?.name ?? 'customer'}.`,
      )
      onOpenChange(false)
      await onSuccess()
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to record CAD transaction.'
      setErrorMessage(msg)
      toast.error(msg)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-card border border-border">
        <DialogHeader>
          <DialogTitle>
            {mode === 'credit_add'
              ? 'Add CAD Store Credit'
              : mode === 'credit_redeem'
                ? 'Redeem CAD Store Credit'
                : 'Adjust CAD Balance'}
          </DialogTitle>
          <DialogDescription>
            {account?.customer?.name ?? 'Customer'} · Current balance{' '}
            <span className="font-semibold text-foreground tabular-nums">
              {formatCad(currentBalanceCents, { showCode: true })}
            </span>
          </DialogDescription>
        </DialogHeader>

        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-secondary/50 border border-border/50">
          <button
            type="button"
            onClick={() => {
              setMode('credit_add')
              setErrorMessage(null)
            }}
            className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              mode === 'credit_add'
                ? 'bg-[var(--state-success-bg)] text-[var(--state-success)] border border-[var(--state-success-border)]'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <ArrowDownLeft className="h-3.5 w-3.5" />
            Add
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('credit_redeem')
              setErrorMessage(null)
            }}
            className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              mode === 'credit_redeem'
                ? 'bg-[var(--state-danger-bg)] text-[var(--state-danger)] border border-[var(--state-danger-border)]'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
            Redeem
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('adjustment')
              setErrorMessage(null)
            }}
            className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              mode === 'adjustment'
                ? 'bg-primary/20 text-primary border border-primary/30'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Adjust
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="space-y-1.5">
            <Label htmlFor="tx-amount-cad">
              Amount (CAD $) <span className="text-destructive">*</span>
            </Label>
            <Input
              id="tx-amount-cad"
              inputMode="decimal"
              placeholder={
                mode === 'adjustment' ? 'e.g. 25.00 or -15.00' : 'e.g. 100.00'
              }
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value)
                setErrorMessage(null)
              }}
              autoFocus
            />

            {/* Quick Presets */}
            {mode === 'credit_add' && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {QUICK_ADD_CENTS.map((cents) => (
                  <button
                    key={cents}
                    type="button"
                    onClick={() => setAmountInput((cents / 100).toFixed(2))}
                    className="rounded-md bg-secondary/70 hover:bg-secondary px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer tabular-nums"
                  >
                    +{formatCad(cents)}
                  </button>
                ))}
              </div>
            )}

            {mode === 'credit_redeem' && currentBalanceCents > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {QUICK_REDEEM_CENTS.filter((c) => c <= currentBalanceCents).map(
                  (cents) => (
                    <button
                      key={cents}
                      type="button"
                      onClick={() => setAmountInput((cents / 100).toFixed(2))}
                      className="rounded-md bg-secondary/70 hover:bg-secondary px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer tabular-nums"
                    >
                      -{formatCad(cents)}
                    </button>
                  ),
                )}
                <button
                  type="button"
                  onClick={() =>
                    setAmountInput((currentBalanceCents / 100).toFixed(2))
                  }
                  className="rounded-md bg-[var(--state-danger-bg)] border border-[var(--state-danger-border)] px-2 py-0.5 text-xs text-[var(--state-danger)] transition-colors cursor-pointer tabular-nums"
                >
                  Full ({formatCad(currentBalanceCents)})
                </button>
              </div>
            )}
          </div>

          {/* Live Resulting CAD Preview */}
          <div className="rounded-xl border border-border/60 bg-secondary/30 p-3 space-y-1.5 text-xs">
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Current Balance</span>
              <span className="tabular-nums">
                {formatCad(currentBalanceCents, { showCode: true })}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Transaction Delta</span>
              <span
                className={`font-medium tabular-nums ${
                  deltaCents === null
                    ? 'text-muted-foreground'
                    : deltaCents > 0
                      ? 'text-[var(--state-success)]'
                      : 'text-[var(--state-danger)]'
                }`}
              >
                {deltaCents === null
                  ? '—'
                  : formatCad(deltaCents, { showCode: true, showSign: true })}
              </span>
            </div>
            <div className="border-t border-border/50 pt-1.5 flex items-center justify-between text-sm font-semibold">
              <span>Resulting Balance</span>
              <span
                className={`tabular-nums ${
                  isInsufficient ? 'text-destructive' : 'text-primary'
                }`}
              >
                {formatCad(resultingBalanceCents, { showCode: true })}
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tx-reason">
              Reason <span className="text-destructive">*</span>
            </Label>
            <Input
              id="tx-reason"
              placeholder={
                mode === 'credit_add'
                  ? 'e.g. 5-session package prepayment'
                  : mode === 'credit_redeem'
                    ? 'e.g. 90-min deep tissue massage'
                    : 'e.g. Correction for manual receipt entry'
              }
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tx-reference">Reference Note (optional)</Label>
            <Input
              id="tx-reference"
              placeholder="Receipt #, POS ref, or KakaoTalk timestamp"
              value={referenceNote}
              onChange={(e) => setReferenceNote(e.target.value)}
            />
          </div>

          {errorMessage && (
            <p
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {errorMessage}
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting || deltaCents === null || isInsufficient}
              className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-md cursor-pointer"
            >
              {isSubmitting
                ? 'Saving...'
                : mode === 'credit_add'
                  ? 'Add CAD Credit'
                  : mode === 'credit_redeem'
                    ? 'Redeem CAD Credit'
                    : 'Record Adjustment'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
