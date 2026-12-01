import { useMemo, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Search, Users, ChevronRight, X, Plus } from 'lucide-react'
import type { CustomerSummary } from '~/server/customers'
import { formatCad } from '~/lib/currency'
import { formatPhone } from '~/lib/phone'
import { cn } from '~/lib/utils'
import { Button } from '~/components/ui/button'

interface CustomerDirectoryProps {
  customers: CustomerSummary[]
  onCreateClick: () => void
}

type QuickFilter = 'all' | 'open_tasks' | 'has_credit'

export function CustomerDirectory({
  customers,
  onCreateClick,
}: CustomerDirectoryProps) {
  const [search, setSearch] = useState('')
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all')

  const allTags = useMemo(() => {
    const tagSet = new Set<string>()
    for (const c of customers) {
      for (const tag of c.tags ?? []) {
        tagSet.add(tag)
      }
    }
    return Array.from(tagSet).sort((a, b) => a.localeCompare(b))
  }, [customers])

  const stats = useMemo(() => {
    let withOpenTasks = 0
    let totalCreditCents = 0
    for (const c of customers) {
      if (c.open_tasks_count > 0) withOpenTasks += 1
      totalCreditCents += c.credit_balance_cents
    }
    return {
      total: customers.length,
      withOpenTasks,
      totalCreditCents,
    }
  }, [customers])

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase()
    const qDigits = q.replace(/\D/g, '')

    return customers.filter((c) => {
      if (quickFilter === 'open_tasks' && c.open_tasks_count === 0) return false
      if (quickFilter === 'has_credit' && c.credit_balance_cents <= 0) return false
      if (selectedTag && !(c.tags ?? []).includes(selectedTag)) return false

      if (!q) return true

      const inName = c.name.toLowerCase().includes(q)
      const inPhone = (c.phone ?? '').toLowerCase().includes(q)
      const inNormalized =
        qDigits.length > 0 && (c.phone_normalized ?? '').includes(qDigits)
      const inEmail = (c.email ?? '').toLowerCase().includes(q)
      const inIdentity = c.identity_key.toLowerCase().includes(q)
      const inTags = (c.tags ?? []).some((t) => t.toLowerCase().includes(q))

      return inName || inPhone || inNormalized || inEmail || inIdentity || inTags
    })
  }, [customers, search, selectedTag, quickFilter])

  const hasActiveFilters =
    search.trim() !== '' || selectedTag !== null || quickFilter !== 'all'

  function clearFilters() {
    setSearch('')
    setSelectedTag(null)
    setQuickFilter('all')
  }

  return (
    <div className="flex flex-col flex-1">
      {/* Flush hairline summary strip */}
      <div className="grid grid-cols-3 bg-card border-b border-border divide-x divide-border">
        <div className="px-5 lg:px-8 py-4">
          <div className="text-xs font-medium text-muted-foreground">Total Customers</div>
          <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
            {stats.total}
          </div>
        </div>
        <div className="px-5 lg:px-8 py-4">
          <div className="text-xs font-medium text-muted-foreground">With Open Requests</div>
          <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-[var(--state-open)]">
            {stats.withOpenTasks}
          </div>
        </div>
        <div className="px-5 lg:px-8 py-4">
          <div className="text-xs font-medium text-muted-foreground">Combined Credits (CAD)</div>
          <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-primary">
            {formatCad(stats.totalCreditCents)}
          </div>
        </div>
      </div>

      {/* Compact single-row filter toolbar */}
      <div className="px-5 lg:px-8 py-3 border-b border-border bg-background flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-[340px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, email, or identity key..."
            aria-label="Search customers"
            className="w-full h-8.5 text-sm pl-8.5 pr-3 rounded-md bg-card border border-input text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary transition-colors"
          />
        </div>

        <div
          role="group"
          aria-label="Quick customer filters"
          className="inline-flex rounded-md border border-input bg-card divide-x divide-border overflow-hidden"
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'open_tasks', label: 'Open Requests' },
              { id: 'has_credit', label: 'Has Credit' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={quickFilter === item.id}
              onClick={() => setQuickFilter(item.id)}
              className={cn(
                'px-3 h-8.5 text-xs font-medium transition-colors cursor-pointer',
                quickFilter === item.id
                  ? 'bg-foreground text-background'
                  : 'text-muted-foreground hover:text-foreground hover:bg-secondary/60',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        {allTags.length > 0 && (
          <div role="group" aria-label="Filter by tag" className="flex flex-wrap items-center gap-1.5">
            {allTags.map((tag) => {
              const active = selectedTag === tag
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedTag(active ? null : tag)}
                  className={cn(
                    'px-2.5 h-7.5 rounded-md text-xs font-medium border transition-colors cursor-pointer',
                    active
                      ? 'bg-foreground text-background border-foreground'
                      : 'bg-card text-muted-foreground border-input hover:text-foreground',
                  )}
                >
                  {tag}
                </button>
              )
            })}
          </div>
        )}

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

      {/* Directory table / empty states */}
      {customers.length === 0 ? (
        <div className="py-20 px-4 text-center">
          <div className="h-11 w-11 rounded-md border border-border bg-card flex items-center justify-center mx-auto mb-3">
            <Users className="h-5 w-5 text-muted-foreground" />
          </div>
          <h2 className="text-base font-semibold text-foreground">No customers yet</h2>
          <p className="text-sm text-muted-foreground mt-1 max-w-sm mx-auto">
            Add your first customer profile, or log a request in the queue to auto-create CRM records by phone number.
          </p>
          <Button
            onClick={onCreateClick}
            className="mt-4 bg-primary text-primary-foreground hover:bg-primary/90 h-9 rounded-md gap-1.5 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            New Customer
          </Button>
        </div>
      ) : filteredCustomers.length === 0 ? (
        <div className="py-20 px-4 text-center">
          <h2 className="text-base font-semibold text-foreground">No matching customers</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Try another name, phone number, email, tag, or identity key.
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-4 text-sm font-medium text-primary hover:underline cursor-pointer"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="w-full pb-20">
          {/* Desktop column header */}
          <div className="hidden lg:grid lg:grid-cols-[240px_160px_1fr_92px_80px_124px_24px] gap-4 px-5 lg:px-8 py-2.5 border-b border-border bg-[var(--surface-subtle)] text-xs font-medium text-muted-foreground">
            <div>Customer</div>
            <div>Phone</div>
            <div>Email &amp; Tags</div>
            <div className="text-right">Open</div>
            <div className="text-right">Calls</div>
            <div className="text-right">Credit (CAD)</div>
            <div />
          </div>

          <div className="divide-y divide-border bg-card border-b border-border">
            {filteredCustomers.map((customer) => (
              <Link
                key={customer.id}
                to="/customers/$customerId"
                params={{ customerId: customer.id }}
                className="block px-5 lg:px-8 py-3.5 transition-colors duration-150 bg-card even:bg-[var(--surface-row-alt)] hover:bg-[var(--surface-subtle)]"
              >
                <div className="grid grid-cols-1 lg:grid-cols-[240px_160px_1fr_92px_80px_124px_24px] gap-2 lg:gap-4 lg:items-center">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-foreground truncate">
                      {customer.name}
                    </div>
                    <div className="font-mono text-[11px] text-muted-foreground truncate mt-0.5">
                      {customer.identity_key}
                    </div>
                  </div>

                  <div className="text-[13px] text-foreground/85 tabular-nums truncate">
                    {customer.phone ? formatPhone(customer.phone) : '—'}
                  </div>

                  <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                    {customer.email ? (
                      <span className="text-xs text-muted-foreground truncate mr-1">
                        {customer.email}
                      </span>
                    ) : null}
                    {(customer.tags ?? []).map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center rounded border border-border bg-secondary px-1.5 py-0.5 text-[11px] font-medium text-foreground/80"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center gap-4 lg:contents text-xs tabular-nums">
                    <div className="lg:text-right">
                      <span
                        className={cn(
                          'font-medium',
                          customer.open_tasks_count > 0
                            ? 'text-[var(--state-open)]'
                            : 'text-muted-foreground',
                        )}
                      >
                        {customer.open_tasks_count}
                        <span className="lg:hidden"> open</span>
                      </span>
                    </div>

                    <div className="lg:text-right text-muted-foreground">
                      {customer.total_calls_count}
                      <span className="lg:hidden"> calls</span>
                    </div>

                    <div className="lg:text-right font-semibold ml-auto lg:ml-0">
                      <span
                        className={
                          customer.credit_balance_cents > 0
                            ? 'text-primary'
                            : 'text-muted-foreground font-normal'
                        }
                      >
                        {formatCad(customer.credit_balance_cents)}
                      </span>
                    </div>
                  </div>

                  <div className="hidden lg:flex justify-end">
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
