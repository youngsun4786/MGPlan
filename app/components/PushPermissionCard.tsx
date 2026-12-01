import { X, Bell } from 'lucide-react'

interface PushPermissionCardProps {
  onEnable: () => void
  onDismiss: () => void
}

export function PushPermissionCard({ onEnable, onDismiss }: PushPermissionCardProps) {
  return (
    <div
      role="region"
      aria-label="Push notification setup"
      className="bg-card border border-border rounded-md px-4 py-3 flex items-center justify-between gap-4"
    >
      <div className="flex items-center gap-3">
        <Bell className="h-4 w-4 text-primary shrink-0" />
        <p className="text-sm text-foreground">Get notified when new customer requests arrive</p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onEnable}
          className="bg-primary hover:bg-primary/90 text-primary-foreground h-8 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer"
        >
          Enable
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification prompt"
          className="h-8 w-8 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
