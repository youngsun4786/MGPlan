import { useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { User } from 'lucide-react'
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
  email_record?: {
    id: string
    sender_email: string
    subject: string
    category: string
  } | null
}

const NEXT_STATUS: Record<TaskStatus, TaskStatus> = {
  open: 'in_progress',
  in_progress: 'done',
  done: 'open',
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

  const source: TaskSource = task.source ?? 'manual'
  const updatedByLabel = task.staff?.display_name
    ? task.staff.display_name
    : task.last_updated_by === null
      ? source === 'gmail' || source === 'website_form'
        ? 'Gmail Sweep'
        : 'AI Phone Agent'
      : 'Unknown'

  const contactLabel = task.phone || task.email_record?.sender_email || '—'
  const summaryOrNotes = task.summary || task.notes || task.service || null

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
        'group cursor-pointer transition-colors duration-150 bg-card even:bg-[var(--surface-row-alt)] hover:bg-[var(--surface-subtle)]',
        isDone && 'opacity-40',
      )}
    >
      <div className="px-5 lg:px-8 py-3.5 grid grid-cols-[1fr_auto] lg:grid-cols-[16px_210px_136px_1fr_132px_118px] gap-x-3 gap-y-1.5 lg:gap-4 lg:items-center">
        {/* Channel indicator dot (desktop col 1) */}
        <div className="hidden lg:flex items-center justify-center">
          <span
            className={cn('h-2 w-2 rounded-full shrink-0', `channel-dot-${source}`)}
            title={TASK_SOURCE_LABELS[source]}
          />
        </div>

        {/* Customer + channel + updated meta */}
        <div className="min-w-0 col-start-1 row-start-1 lg:col-start-auto lg:row-start-auto">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={cn(
                'lg:hidden h-2 w-2 rounded-full shrink-0',
                `channel-dot-${source}`,
              )}
            />
            <span className="text-sm font-semibold text-foreground truncate">
              {task.client_name}
            </span>
            {task.screenshot_url && (
              <span className="shrink-0">
                <ScreenshotThumbnail
                  screenshotUrl={task.screenshot_url}
                  onView={() => setLightboxOpen(true)}
                />
              </span>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span data-testid="task-source-badge" className="font-medium text-foreground/75">
              {TASK_SOURCE_LABELS[source]}
            </span>
            <span>·</span>
            <span className="truncate">
              {updatedByLabel} · {formatRelativeTime(task.updated_at)}
            </span>
          </div>
        </div>

        {/* Phone or email contact (strict tabular column) */}
        <div className="col-span-2 lg:col-span-1 text-[13px] text-foreground/80 tabular-nums truncate">
          {contactLabel}
        </div>

        {/* Summary / Notes + Customer link */}
        <div className="col-span-2 lg:col-span-1 min-w-0 space-y-1">
          {summaryOrNotes ? (
            <p className="text-[13px] text-foreground/85 leading-snug line-clamp-2 max-w-[68ch]">
              {summaryOrNotes}
            </p>
          ) : (
            <span className="text-xs text-muted-foreground/70">No notes yet</span>
          )}
          {task.customer_id && (
            <div>
              <a
                href={`/customers/${task.customer_id}`}
                onClick={handleCustomerClick}
                aria-label={`View customer profile for ${task.customer?.name ?? task.client_name}`}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                <User className="h-3 w-3" />
                <span>{task.customer?.name ? task.customer.name : 'Customer'}</span>
              </a>
            </div>
          )}
        </div>

        {/* Request Type */}
        <div className="col-span-2 lg:col-span-1">
          <span className="text-xs font-medium text-muted-foreground">
            {REQUEST_TYPE_LABELS[task.request_type]}
          </span>
        </div>

        {/* Single accessible trailing status button (top-right on mobile, col 6 on desktop) */}
        <div className="col-start-2 row-start-1 justify-self-end self-start lg:col-start-auto lg:row-start-auto lg:self-center">
          <StatusBadge status={task.status} onClick={handleBadgeClick} />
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
