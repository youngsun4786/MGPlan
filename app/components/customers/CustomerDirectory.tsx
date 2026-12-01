import { useMemo, useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  Search,
  Users,
  Phone,
  Mail,
  Tag,
  ChevronRight,
  Wallet,
  ClipboardList,
  PhoneCall,
  X,
  Plus,
} from 'lucide-react'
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
    <div className="space-y-4">
      {/* Summary metrics strip */}
      <div className="grid grid-cols-3 gap-3">
        <div className="glass-card rounded-xl p-3.5 border border-border/60">
          <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Customers
          </div>
          <div className="mt-1 font-heading text-2xl font-semibold tabular-nums">
            {stats.total}
          </div>
        </div>
        <div className="glass-card rounded-xl p-3.5 border border-amber-500/25 bg-amber-500/5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Active Requests
          </div>
          <div className="mt-1 font-heading text-2xl font-semibold tabular-nums">
            {stats.withOpenTasks}
          </div>
        </div>
        <div className="glass-card rounded-xl p-3.5 border border-primary/25 bg-primary/5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Total Credits
          </div>
          <div className="mt-1 font-heading text-2xl font-semibold text-primary tabular-nums">
            {formatCad(stats.totalCreditCents)}
          </div>
        </div>
      </div>

      {/* Search & filter bar */}
      <div className="glass-card rounded-2xl p-3.5 border border-border/60 space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/50 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, phone, email, or identity key..."
            aria-label="Search customers"
            className="w-full text-sm sm:text-base pl-9 pr-3 py-2.5 rounded-xl bg-secondary/50 border border-border/40 text-foreground placeholder:text-muted-foreground/45 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary/30 transition-all"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Quick customer filters" className="flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All Customers' },
                { id: 'open_tasks', label: 'Open Tasks' },
                { id: 'has_credit', label: 'Has CAD Credit' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={quickFilter === item.id}
                onClick={() => setQuickFilter(item.id)}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-xs font-medium border transition-all',
                  quickFilter === item.id
                    ? 'bg-primary/20 text-primary border-primary/35'
                    : 'bg-transparent text-muted-foreground border-border/40 hover:border-border',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          {allTags.length > 0 && (
            <>
              <div className="h-4 w-px bg-border/40" />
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
                        'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition-all',
                        active
                          ? 'bg-foreground text-background border-foreground'
                          : 'bg-secondary/30 text-muted-foreground border-border/40 hover:border-border',
                      )}
                    >
                      <Tag className="h-3 w-3" />
                      {tag}
                    </button>
                  )
                })}
              </div>
            </>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs text-destructive/80 hover:text-destructive hover:bg-destructive/10 transition-colors"
            >
              <X className="h-3 w-3" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Empty states or customer list */}
      {customers.length === 0 ? (
        <div className="glass-card rounded-2xl p-12 text-center border border-border/50">
          <div className="h-12 w-12 rounded-2xl bg-secondary/60 flex items-center justify-center mx-auto mb-3">
            <Users className="h-6 w-6 text-muted-foreground/50" />
          </div>
          <h2 className="font-heading text-lg font-semibold">No customers yet</h2>
          <p className="text-sm text-muted-foreground mt-1 max-w-sm mx-auto">
            Add your first customer profile, or create a request in Control Tower to auto-create CRM records by phone number.
          </p>
          <Button
            onClick={onCreateClick}
            className="mt-4 bg-primary text-primary-foreground hover:bg-primary/90 rounded-xl gap-1.5 glow-accent"
          >
            <Plus className="h-4 w-4" />
            New Customer
          </Button>
        </div>
      ) : filteredCustomers.length === 0 ? (
        <div className="glass-card rounded-2xl p-10 text-center border border-border/50">
          <h2 className="font-heading text-lg font-semibold text-foreground/80">
            No matching customers
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Try another name, phone number, email, tag, or identity key.
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-4 text-sm font-medium text-primary hover:text-primary/80 transition-colors"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredCustomers.map((customer) => (
            <Link
              key={customer.id}
              to="/customers/$customerId"
              params={{ customerId: customer.id }}
              className="block glass-card card-elevated rounded-xl p-4 border border-border/60 hover:border-primary/35 transition-all"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-heading text-base font-semibold text-foreground truncate">
                      {customer.name}
                    </span>
                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-secondary/60 text-muted-foreground">
                      {customer.identity_key}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {customer.phone && (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Phone className="h-3 w-3 text-muted-foreground/60" />
                        {formatPhone(customer.phone)}
                      </span>
                    )}
                    {customer.email && (
                      <span className="inline-flex items-center gap-1 truncate">
                        <Mail className="h-3 w-3 text-muted-foreground/60" />
                        {customer.email}
                      </span>
                    )}
                  </div>

                  {customer.tags && customer.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {customer.tags.map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium tabular-nums',
                        customer.open_tasks_count > 0
                          ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                          : 'border-border/50 bg-secondary/40 text-muted-foreground',
                      )}
                    >
                      <ClipboardList className="h-3.5 w-3.5" />
                      {customer.open_tasks_count} open
                    </span>

                    <span className="hidden md:inline-flex items-center gap-1 rounded-lg border border-border/50 bg-secondary/40 px-2.5 py-1 text-xs font-medium text-muted-foreground tabular-nums">
                      <PhoneCall className="h-3.5 w-3.5" />
                      {customer.total_calls_count}
                    </span>

                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums',
                        customer.credit_balance_cents > 0
                          ? 'border-primary/30 bg-primary/10 text-primary'
                          : 'border-border/50 bg-secondary/40 text-muted-foreground',
                      )}
                    >
                      <Wallet className="h-3.5 w-3.5" />
                      {formatCad(customer.credit_balance_cents)}
                    </span>
                  </div>

                  <ChevronRight className="h-4 w-4 text-muted-foreground/50 shrink-0" />
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
