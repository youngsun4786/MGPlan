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
import {
  STORE_CREDIT_STATUS,
  STORE_CREDIT_STATUS_LABELS,
  type StoreCreditStatus,
} from '~/lib/constants'
import { formatCad, parseCadToCents } from '~/lib/currency'
import { formatPhone } from '~/lib/phone'
import {
  createStoreCreditAccount,
  type StoreCreditCustomerSummary,
} from '~/server/credits'
import { toast } from 'sonner'
import { UserPlus, Users } from 'lucide-react'

interface NewCreditRequestDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  customers: StoreCreditCustomerSummary[]
  existingCustomerIds: Set<string>
  onCreated: () => void | Promise<void>
}

export function NewCreditRequestDialog({
  open,
  onOpenChange,
  customers,
  existingCustomerIds,
  onCreated,
}: NewCreditRequestDialogProps) {
  const [customerMode, setCustomerMode] = useState<'new' | 'existing'>('new')
  const [selectedCustomerId, setSelectedCustomerId] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [status, setStatus] = useState<StoreCreditStatus>(
    STORE_CREDIT_STATUS.REQUESTED,
  )
  const [initialDeposit, setInitialDeposit] = useState('')
  const [notes, setNotes] = useState('')
  const [createLinkedTask, setCreateLinkedTask] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const availableCustomers = useMemo(
    () => customers.filter((c) => !existingCustomerIds.has(c.id)),
    [customers, existingCustomerIds],
  )

  useEffect(() => {
    if (open) {
      setCustomerMode(availableCustomers.length > 0 ? 'new' : 'new')
      setSelectedCustomerId('')
      setCustomerName('')
      setCustomerPhone('')
      setStatus(STORE_CREDIT_STATUS.REQUESTED)
      setInitialDeposit('')
      setNotes('')
      setCreateLinkedTask(true)
      setErrorMessage(null)
    }
  }, [open, availableCustomers.length])

  const parsedInitialCents = useMemo(() => {
    if (!initialDeposit.trim()) return 0
    return parseCadToCents(initialDeposit)
  }, [initialDeposit])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErrorMessage(null)

    if (customerMode === 'existing' && !selectedCustomerId) {
      setErrorMessage('Please select an existing customer.')
      return
    }
    if (customerMode === 'new' && !customerName.trim()) {
      setErrorMessage('Customer name is required.')
      return
    }
    if (parsedInitialCents === null || parsedInitialCents < 0) {
      setErrorMessage('Initial deposit must be a valid non-negative CAD amount.')
      return
    }

    setIsSubmitting(true)
    try {
      await createStoreCreditAccount({
        data: {
          customer_id:
            customerMode === 'existing' ? selectedCustomerId : undefined,
          customer_name:
            customerMode === 'new' ? customerName.trim() : undefined,
          customer_phone:
            customerMode === 'new' ? customerPhone.trim() || undefined : undefined,
          status,
          initial_balance_cents: parsedInitialCents,
          notes: notes.trim() || null,
          create_task: status === STORE_CREDIT_STATUS.REQUESTED && createLinkedTask,
        },
      })
      toast.success('CAD store credit account created.')
      onOpenChange(false)
      await onCreated()
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to create store credit account.'
      setErrorMessage(msg)
      toast.error(msg)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg bg-card border border-border">
        <DialogHeader>
          <DialogTitle>New CAD Store Credit Request</DialogTitle>
          <DialogDescription>
            Track a customer requesting CAD store credits, optionally record an opening
            deposit, and create a setup task.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* New vs Existing Customer Toggle */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-secondary/50 border border-border/50">
            <button
              type="button"
              onClick={() => setCustomerMode('new')}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                customerMode === 'new'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              New / By Phone
            </button>
            <button
              type="button"
              onClick={() => setCustomerMode('existing')}
              disabled={availableCustomers.length === 0}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                customerMode === 'existing'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Existing Customer ({availableCustomers.length})
            </button>
          </div>

          {customerMode === 'existing' ? (
            <div className="space-y-1.5">
              <Label htmlFor="credit-existing-customer">
                Customer <span className="text-destructive">*</span>
              </Label>
              <select
                id="credit-existing-customer"
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="flex h-9 w-full rounded-lg border border-input bg-secondary/40 px-3 py-1.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <option value="">Select a customer...</option>
                {availableCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.phone ? ` · ${formatPhone(c.phone)}` : ''}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="credit-customer-name">
                  Customer Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="credit-customer-name"
                  placeholder="e.g. Mina Park"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="credit-customer-phone">Phone Number</Label>
                <Input
                  id="credit-customer-phone"
                  type="tel"
                  placeholder="(416) 555-0199"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="credit-status">Workflow Status</Label>
              <select
                id="credit-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as StoreCreditStatus)}
                className="flex h-9 w-full rounded-lg border border-input bg-secondary/40 px-3 py-1.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                {(
                  Object.entries(STORE_CREDIT_STATUS_LABELS) as [
                    StoreCreditStatus,
                    string,
                  ][]
                ).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="credit-initial-deposit">
                Initial Deposit (CAD $)
              </Label>
              <Input
                id="credit-initial-deposit"
                inputMode="decimal"
                placeholder="0.00"
                value={initialDeposit}
                onChange={(e) => setInitialDeposit(e.target.value)}
              />
              {initialDeposit.trim() !== '' && (
                <p
                  className={`text-xs ${
                    parsedInitialCents === null || parsedInitialCents < 0
                      ? 'text-destructive'
                      : 'text-primary'
                  }`}
                >
                  {parsedInitialCents === null || parsedInitialCents < 0
                    ? 'Enter a valid non-negative CAD amount (e.g. 200.00)'
                    : `Opening deposit: ${formatCad(parsedInitialCents, { showCode: true })}`}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="credit-notes">Notes</Label>
            <textarea
              id="credit-notes"
              rows={2}
              placeholder="Package preference, referral note, or Google Sheet reference..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="flex w-full rounded-lg border border-input bg-secondary/30 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 resize-none"
            />
          </div>

          {status === STORE_CREDIT_STATUS.REQUESTED && (
            <label className="flex items-start gap-2.5 rounded-lg border border-border/60 bg-secondary/20 p-2.5 text-xs text-muted-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={createLinkedTask}
                onChange={(e) => setCreateLinkedTask(e.target.checked)}
                className="mt-0.5 rounded border-border accent-primary"
              />
              <span>
                Create a linked <strong className="text-foreground">Store Credit</strong>{' '}
                setup task on the Control Tower board so front-desk staff follow up.
              </span>
            </label>
          )}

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
              disabled={isSubmitting}
              className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-md cursor-pointer"
            >
              {isSubmitting ? 'Creating...' : 'Create Credit Account'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
