import { useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import {
  PhoneCall,
  MessageCircle,
  Wallet,
  Store,
  ClipboardList,
  Sparkles,
  User,
} from 'lucide-react'
import { cn, formatRelativeTime } from '~/lib/utils'
import {
  REQUEST_TYPE_LABELS,
  TASK_SOURCE_LABELS,
  type TaskSource,
  type TaskStatus,
} from '~/lib/constants'
import type { Task } from '~/lib/database.types'
import { StatusBadge } from '~/components/StatusBadge'
import { ScreenshotThumbnail } from '~/components/ScreenshotThumbnail'
import { ImageLightbox } from '~/components/ImageLightbox'

export type TaskWithStaff = Task & {
  staff?: { display_name: string } | null
  customer?: { id: string; name: string } | null
}

const NEXT_STATUS: Record<TaskStatus, TaskStatus> = {
  open: 'in_progress',
  in_progress: 'done',
  done: 'open',
}

const SOURCE_BADGE_STYLES: Record<TaskSource, string> = {
  phone_ai: 'bg-primary/15 text-primary border-primary/30',
  kakaotalk: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  store_credit: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  walk_in: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  manual: 'bg-secondary/60 text-muted-foreground border-border/50',
  other: 'bg-secondary/50 text-muted-foreground border-border/40',
}

function SourceIcon({ source }: { source: TaskSource }) {
  switch (source) {
    case 'phone_ai':
      return <PhoneCall className="h-3 w-3 shrink-0" />
    case 'kakaotalk':
      return <MessageCircle className="h-3 w-3 shrink-0" />
    case 'store_credit':
      return <Wallet className="h-3 w-3 shrink-0" />
    case 'walk_in':
      return <Store className="h-3 w-3 shrink-0" />
    default:
      return <ClipboardList className="h-3 w-3 shrink-0" />
  }
}

interface TaskRowProps {
  task: TaskWithStaff
  onStatusChange: (taskId: string, newStatus: TaskStatus) => void
  onEdit: (task: TaskWithStaff) => void
}

export function TaskRow({ task, onStatusChange, onEdit }: TaskRowProps) {
  const isDone = task.status === 'done'
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const router = useRouter({ warn: false })

  function handleBadgeClick(e: React.MouseEvent) {
    e.stopPropagation()
    onStatusChange(task.id, NEXT_STATUS[task.status])
  }

  function handleCustomerClick(e: React.MouseEvent<HTMLAnchorElement>) {
    e.stopPropagation()
    if (!task.customer_id) return
    if (router && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault()
      void router.navigate({
        to: '/customers/$customerId',
        params: { customerId: task.customer_id },
      })
    }
  }

  const accentClass = `accent-${task.status}` as const
  const source: TaskSource = task.source ?? 'manual'
  const updatedByLabel = task.staff?.display_name
    ? task.staff.display_name
    : task.last_updated_by === null
      ? 'AI Phone Agent'
      : 'Unknown'

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onEdit(task)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onEdit(task)
        }
      }}
      aria-label={`Edit task for ${task.client_name}`}
      className={cn(
        'glass-card card-elevated rounded-xl mb-2.5 relative cursor-pointer',
        accentClass,
        isDone && 'opacity-40',
      )}
    >
      <div className="relative z-[1] pl-4 pr-4 py-3.5">
        {/* Top line: client name + channel badge + screenshot thumbnail + status badge */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <span className="text-[15px] font-semibold text-foreground truncate tracking-tight">
              {task.client_name}
            </span>
            <span
              data-testid="task-source-badge"
              className={cn(
                'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-none shrink-0',
                SOURCE_BADGE_STYLES[source],
              )}
            >
              <SourceIcon source={source} />
              <span>{TASK_SOURCE_LABELS[source]}</span>
            </span>
            {task.screenshot_url && (
              <span className="pointer-events-auto">
                <ScreenshotThumbnail
                  screenshotUrl={task.screenshot_url}
                  onView={() => setLightboxOpen(true)}
                />
              </span>
            )}
          </div>
          <span className="pointer-events-auto shrink-0">
            <StatusBadge status={task.status} onClick={handleBadgeClick} />
          </span>
        </div>

        {/* AI / short summary snippet when present */}
        {task.summary && (
          <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-primary/5 border border-primary/15 px-2.5 py-1.5">
            <Sparkles className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
            <p className="text-xs text-foreground/85 leading-relaxed line-clamp-2">
              {task.summary}
            </p>
          </div>
        )}

        {/* Bottom line: phone + request type + clickable customer link */}
        <div className="flex flex-wrap items-center gap-2 mt-2">
          <span className="text-sm text-muted-foreground tabular-nums">{task.phone}</span>
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground/60 px-2 py-0.5 rounded-md bg-secondary/40">
            {REQUEST_TYPE_LABELS[task.request_type]}
          </span>
          {task.customer_id && (
            <a
              href={`/customers/${task.customer_id}`}
              onClick={handleCustomerClick}
              aria-label={`View customer profile for ${task.customer?.name ?? task.client_name}`}
              className="pointer-events-auto inline-flex items-center gap-1 rounded-md border border-primary/25 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/20 transition-colors"
            >
              <User className="h-3 w-3" />
              <span>{task.customer?.name ? task.customer.name : 'Customer'}</span>
            </a>
          )}
        </div>

        {/* Last updated info */}
        <div className="mt-1.5">
          <span className="text-xs text-muted-foreground/50">
            {updatedByLabel} · {formatRelativeTime(task.updated_at)}
          </span>
        </div>
      </div>

      {task.screenshot_url && (
        <ImageLightbox
          open={lightboxOpen}
          onOpenChange={setLightboxOpen}
          imageUrl={task.screenshot_url}
        />
      )}
    </div>
  )
}
