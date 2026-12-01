import { UserMenu } from '~/components/UserMenu'
import { Button } from '~/components/ui/button'
import { Plus } from 'lucide-react'
import type { Staff } from '~/lib/database.types'

interface HeaderProps {
  user: Staff
  onCreateTask: () => void
  isStandalone?: boolean
  installDismissed?: boolean
  onInstallApp?: () => void
  pushState?: 'granted' | 'denied' | 'default' | 'dismissed'
  onEnableNotifications?: () => void
}

export function Header({
  user,
  onCreateTask,
  isStandalone,
  installDismissed,
  onInstallApp,
  pushState,
  onEnableNotifications,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-10 bg-sidebar border-b border-border">
      <div className="h-14 flex items-center justify-between px-4 max-w-[960px] mx-auto w-full">
        <div className="flex items-center gap-2">
          <img
            src="/maison-logo.png"
            alt=""
            aria-hidden="true"
            width={24}
            height={24}
            decoding="async"
            className="h-6 w-6 shrink-0 object-contain"
          />
          <h1 className="text-base font-semibold tracking-tight text-foreground">Maison</h1>
          <span className="text-xs text-muted-foreground">Studio Desk</span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            className="bg-primary text-primary-foreground hover:bg-primary/90 h-8.5 rounded-md px-3 gap-1.5 text-sm font-medium cursor-pointer"
            onClick={onCreateTask}
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">New Request</span>
          </Button>
          <UserMenu
            user={user}
            isStandalone={isStandalone}
            installDismissed={installDismissed}
            onInstallApp={onInstallApp}
            pushState={pushState}
            onEnableNotifications={onEnableNotifications}
          />
        </div>
      </div>
    </header>
  )
}
