import { cn } from '~/lib/utils'
import { TASK_STATUS_LABELS, type TaskStatus } from '~/lib/constants'

interface StatusBadgeProps {
  status: TaskStatus
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void
  disabled?: boolean
}

const STATUS_STYLES: Record<TaskStatus, string> = {
  open: 'bg-[var(--state-open-bg)] text-[var(--state-open)] border-[var(--state-open-border)] hover:brightness-95',
  in_progress:
    'bg-[var(--state-progress-bg)] text-[var(--state-progress)] border-[var(--state-progress-border)] hover:brightness-95',
  done: 'bg-[var(--state-done-bg)] text-[var(--state-done)] border-[var(--state-done-border)] hover:bg-secondary',
}

const DOT_STYLES: Record<TaskStatus, string> = {
  open: 'h-2 w-2 bg-[var(--state-open)]',
  in_progress: 'h-1.5 w-1.5 bg-[var(--state-progress)]',
  done: 'h-1.5 w-1.5 bg-[var(--state-done)]/60',
}

export function StatusBadge({ status, onClick, disabled }: StatusBadgeProps) {
  const label = TASK_STATUS_LABELS[status]
  const styles = STATUS_STYLES[status]

  const baseClasses = cn(
    'min-h-[30px] inline-flex items-center justify-center gap-1.5',
    'rounded-md px-2.5 py-1 text-xs font-medium border whitespace-nowrap',
    'outline-none transition-colors duration-150',
    styles,
    disabled && 'opacity-50 cursor-not-allowed',
  )

  const dot = (
    <span className={cn('inline-block rounded-full shrink-0', DOT_STYLES[status])} />
  )

  if (onClick) {
    return (
      <button
        type="button"
        className={cn(baseClasses, 'cursor-pointer')}
        onClick={onClick}
        disabled={disabled}
        aria-label={`Status: ${label}, tap to change`}
      >
        {dot}
        {label}
      </button>
    )
  }

  return (
    <span className={baseClasses} aria-label={`Status: ${label}`}>
      {dot}
      {label}
    </span>
  )
}
