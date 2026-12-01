import { useState } from 'react'
import { cn } from '~/lib/utils'
import { Search, ArrowUpDown, X, SlidersHorizontal } from 'lucide-react'
import {
  TASK_STATUS_LABELS,
  REQUEST_TYPE_LABELS,
  TASK_SOURCE_LABELS,
  type TaskStatus,
  type RequestType,
  type TaskSource,
} from '~/lib/constants'
import type { FilterState } from '~/lib/filters'

interface FilterBarProps {
  filters: FilterState
  toggleStatus: (status: TaskStatus) => void
  toggleRequestType: (type: RequestType) => void
  toggleSource?: (source: TaskSource) => void
  setDateFrom: (date: string | null) => void
  setDateTo: (date: string | null) => void
  setSearch: (query: string) => void
  toggleSort: () => void
  clearAll: () => void
  hasActiveFilters: boolean
}

export function FilterBar({
  filters,
  toggleStatus,
  toggleRequestType,
  toggleSource,
  setDateFrom,
  setDateTo,
  setSearch,
  toggleSort,
  clearAll,
  hasActiveFilters,
}: FilterBarProps) {
  const [moreOpen, setMoreOpen] = useState(false)
  const sortLabel = filters.sortDirection === 'asc' ? 'Oldest first' : 'Newest first'
  const extraCount =
    filters.requestTypes.size +
    (filters.dateFrom ? 1 : 0) +
    (filters.dateTo ? 1 : 0)

  return (
    <div className="sticky top-14 md:top-0 z-[5] bg-background border-b border-border">
      <div className="px-5 lg:px-8 py-3 space-y-2.5">
        {/* Primary single-row toolbar */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Search */}
          <div className="relative flex-1 min-w-[200px] max-w-[320px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search client, phone, or summary..."
              aria-label="Search by client name or phone"
              className="w-full h-8.5 text-sm pl-8.5 pr-3 rounded-md bg-card border border-input text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary transition-colors"
            />
          </div>

          {/* Segmented status filter */}
          <div
            role="group"
            aria-label="Filter by status"
            className="inline-flex rounded-md border border-input bg-card divide-x divide-border overflow-hidden"
          >
            {(Object.keys(TASK_STATUS_LABELS) as TaskStatus[]).map((status) => {
              const isActive = filters.statuses.has(status)
              return (
                <button
                  key={status}
                  type="button"
                  className={cn(
                    'px-2.5 h-8.5 text-xs font-medium transition-colors cursor-pointer',
                    isActive
                      ? 'bg-foreground text-background'
                      : 'text-muted-foreground hover:text-foreground hover:bg-secondary/60',
                  )}
                  aria-pressed={isActive}
                  onClick={() => toggleStatus(status)}
                >
                  {TASK_STATUS_LABELS[status]}
                </button>
              )
            })}
          </div>

          {/* Channel / Source segmented group */}
          {toggleSource && (
            <div
              role="group"
              aria-label="Filter by channel"
              className="inline-flex flex-wrap rounded-md border border-input bg-card divide-x divide-border overflow-hidden"
            >
              {(Object.keys(TASK_SOURCE_LABELS) as TaskSource[]).map((source) => {
                const isActive = filters.sources?.has(source) ?? false
                return (
                  <button
                    key={source}
                    type="button"
                    className={cn(
                      'px-2.5 h-8.5 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer',
                      isActive
                        ? 'bg-foreground text-background'
                        : 'text-muted-foreground hover:text-foreground hover:bg-secondary/60',
                    )}
                    aria-pressed={isActive}
                    onClick={() => toggleSource(source)}
                  >
                    <span
                      className={cn(
                        'h-1.5 w-1.5 rounded-full shrink-0',
                        isActive ? 'bg-background' : `channel-dot-${source}`,
                      )}
                    />
                    <span>{TASK_SOURCE_LABELS[source]}</span>
                  </button>
                )
              })}
            </div>
          )}

          {/* Right-side utility controls */}
          <div className="flex items-center gap-1.5 ml-auto">
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
              className={cn(
                'inline-flex items-center gap-1.5 h-8.5 px-2.5 rounded-md border text-xs font-medium transition-colors cursor-pointer',
                moreOpen || extraCount > 0
                  ? 'border-foreground bg-secondary text-foreground'
                  : 'border-input bg-card text-muted-foreground hover:text-foreground',
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Type &amp; Date</span>
              {extraCount > 0 && (
                <span className="tabular-nums font-semibold text-primary">
                  ({extraCount})
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={toggleSort}
              aria-label={sortLabel}
              className="inline-flex items-center gap-1 h-8.5 px-2.5 rounded-md border border-input bg-card text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{sortLabel}</span>
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAll}
                className="inline-flex items-center gap-1 h-8.5 px-2.5 rounded-md text-xs font-medium text-destructive hover:bg-[var(--state-danger-bg)] transition-colors cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Collapsible secondary filters: Request Type & Date Range */}
        {moreOpen && (
          <div className="flex flex-wrap items-center gap-3 pt-2.5 border-t border-border">
            <div
              role="group"
              aria-label="Filter by request type"
              className="flex flex-wrap items-center gap-1.5"
            >
              {(Object.keys(REQUEST_TYPE_LABELS) as RequestType[]).map((type) => {
                const isActive = filters.requestTypes.has(type)
                return (
                  <button
                    key={type}
                    type="button"
                    className={cn(
                      'px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer',
                      isActive
                        ? 'bg-foreground text-background border-foreground'
                        : 'bg-card text-muted-foreground border-input hover:text-foreground',
                    )}
                    aria-pressed={isActive}
                    onClick={() => toggleRequestType(type)}
                  >
                    {REQUEST_TYPE_LABELS[type]}
                  </button>
                )
              })}
            </div>

            <div className="flex items-center gap-2 text-xs text-muted-foreground ml-auto">
              <label className="flex items-center gap-1.5">
                From
                <input
                  type="date"
                  value={filters.dateFrom ?? ''}
                  onChange={(e) => setDateFrom(e.target.value || null)}
                  aria-label="Filter from date"
                  className="h-7.5 px-2 rounded-md bg-card border border-input text-foreground text-xs tabular-nums"
                />
              </label>
              <label className="flex items-center gap-1.5">
                To
                <input
                  type="date"
                  value={filters.dateTo ?? ''}
                  onChange={(e) => setDateTo(e.target.value || null)}
                  aria-label="Filter to date"
                  className="h-7.5 px-2 rounded-md bg-card border border-input text-foreground text-xs tabular-nums"
                />
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
