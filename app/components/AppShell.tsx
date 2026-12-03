import { useState, useEffect, useCallback, type ReactNode } from 'react'
import { Link, useRouterState } from '@tanstack/react-router'
import { Toaster } from 'sonner'
import { LayoutList, Users, PhoneCall, Mail, Wallet } from 'lucide-react'
import type { Staff } from '~/lib/database.types'
import { UserMenu } from '~/components/UserMenu'
import { OfflineBanner } from '~/components/OfflineBanner'
import { InstallBanner } from '~/components/InstallBanner'
import { PushPermissionCard } from '~/components/PushPermissionCard'
import { useOnlineStatus } from '~/hooks/useOnlineStatus'
import { useInstallPrompt } from '~/hooks/useInstallPrompt'
import { usePushSubscription } from '~/hooks/usePushSubscription'
import { cn } from '~/lib/utils'

const INSTALL_DISMISSED_KEY = 'maison-install-dismissed'

interface NavItem {
  to: '/' | '/customers' | '/calls' | '/emails' | '/credits'
  label: string
  shortLabel: string
  icon: typeof LayoutList
  matchPrefix?: string
}

const NAV_ITEMS: NavItem[] = [
  {
    to: '/',
    label: 'Requests Queue',
    shortLabel: 'Queue',
    icon: LayoutList,
  },
  {
    to: '/customers',
    label: 'Customers',
    shortLabel: 'Customers',
    icon: Users,
    matchPrefix: '/customers',
  },
  {
    to: '/calls',
    label: 'Phone Calls',
    shortLabel: 'Calls',
    icon: PhoneCall,
    matchPrefix: '/calls',
  },
  {
    to: '/emails',
    label: 'Email Sweeps',
    shortLabel: 'Emails',
    icon: Mail,
    matchPrefix: '/emails',
  },
  {
    to: '/credits',
    label: 'Store Credits',
    shortLabel: 'Credits',
    icon: Wallet,
    matchPrefix: '/credits',
  },
]

interface AppShellProps {
  user: Staff
  children: ReactNode
}

export function AppShell({ user, children }: AppShellProps) {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const isOnline = useOnlineStatus()
  const { isStandalone, isIOS, promptInstall } = useInstallPrompt()
  const {
    permission: pushPermission,
    subscribe: pushSubscribe,
    dismiss: pushDismiss,
  } = usePushSubscription({ isStandalone, isIOS })

  const [installDismissed, setInstallDismissed] = useState(false)

  useEffect(() => {
    if (localStorage.getItem(INSTALL_DISMISSED_KEY) === 'true') {
      setInstallDismissed(true)
    }
  }, [])

  const handleInstallDismiss = useCallback(() => {
    localStorage.setItem(INSTALL_DISMISSED_KEY, 'true')
    setInstallDismissed(true)
  }, [])

  const handleInstallApp = useCallback(async () => {
    if (isIOS) {
      setInstallDismissed(false)
      localStorage.removeItem(INSTALL_DISMISSED_KEY)
    } else {
      await promptInstall()
    }
  }, [isIOS, promptInstall])

  const showInstallBanner = !isStandalone && !installDismissed
  const showPushCard = pushPermission === 'default' && !(isIOS && !isStandalone)

  function isNavActive(item: NavItem): boolean {
    if (item.to === '/') {
      return pathname === '/'
    }
    return (
      pathname === item.to ||
      pathname.startsWith(`${item.matchPrefix ?? item.to}/`)
    )
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col md:flex-row">
      <Toaster position="top-center" richColors />

      {/* Desktop 228px stone-plaster rail */}
      <aside className="hidden md:flex md:flex-col md:w-[228px] md:shrink-0 border-r border-sidebar-border bg-sidebar sticky top-0 h-screen z-20">
        <div className="h-16 px-4 flex items-center justify-between border-b border-sidebar-border">
          <Link
            to="/"
            className="flex items-center gap-2 text-base font-semibold tracking-tight text-sidebar-foreground"
          >
            <img
              src="/maison-logo.png"
              alt=""
              aria-hidden="true"
              width={24}
              height={24}
              decoding="async"
              className="h-6 w-6 shrink-0 object-contain"
            />
            <span>Maison</span>
          </Link>
          <span className="text-[11px] font-medium text-muted-foreground">
            Studio Desk
          </span>
        </div>

        <nav
          className="flex-1 px-3 py-4 space-y-1 overflow-y-auto"
          aria-label="Primary navigation"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active = isNavActive(item)
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  'flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13.5px] font-medium transition-colors duration-150 border',
                  active
                    ? 'bg-sidebar-accent text-sidebar-accent-foreground border-sidebar-border'
                    : 'border-transparent text-muted-foreground hover:text-sidebar-foreground hover:bg-accent/60',
                )}
              >
                <Icon
                  className={cn(
                    'h-4 w-4 shrink-0',
                    active ? 'text-primary' : 'text-muted-foreground',
                  )}
                />
                <span className="truncate">{item.label}</span>
              </Link>
            )
          })}
        </nav>

        <div className="px-3.5 py-3 border-t border-sidebar-border flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="text-xs font-medium text-sidebar-foreground truncate">
              {user.display_name}
            </div>
            <div className="text-[11px] text-muted-foreground truncate">
              {user.email}
            </div>
          </div>
          <UserMenu
            user={user}
            isStandalone={isStandalone}
            installDismissed={installDismissed}
            onInstallApp={handleInstallApp}
            pushState={pushPermission}
            onEnableNotifications={pushSubscribe}
          />
        </div>
      </aside>

      {/* Main workspace column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        {/* Mobile top header */}
        <header className="md:hidden sticky top-0 z-20 bg-sidebar border-b border-border">
          <div className="h-14 flex items-center justify-between px-4">
            <Link to="/" className="flex items-center gap-2">
              <img
                src="/maison-logo.png"
                alt=""
                aria-hidden="true"
                width={24}
                height={24}
                decoding="async"
                className="h-6 w-6 shrink-0 object-contain"
              />
              <span className="text-base font-semibold tracking-tight text-foreground">
                Maison
              </span>
              <span className="text-[11px] text-muted-foreground">Studio Desk</span>
            </Link>

            <UserMenu
              user={user}
              isStandalone={isStandalone}
              installDismissed={installDismissed}
              onInstallApp={handleInstallApp}
              pushState={pushPermission}
              onEnableNotifications={pushSubscribe}
            />
          </div>
        </header>

        <OfflineBanner visible={!isOnline} />

        {(showPushCard || showInstallBanner) && (
          <div className="px-4 lg:px-8 pt-3 space-y-2 border-b border-border pb-3 bg-background">
            {showPushCard && (
              <PushPermissionCard onEnable={pushSubscribe} onDismiss={pushDismiss} />
            )}
            {showInstallBanner && (
              <InstallBanner
                onInstall={handleInstallApp}
                onDismiss={handleInstallDismiss}
                isIOS={isIOS}
              />
            )}
          </div>
        )}

        <div className="flex-1 pb-20 md:pb-8">{children}</div>
      </div>

      {/* Mobile bottom navigation */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-card border-t border-border px-2 py-1.5"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-5 gap-1 max-w-md mx-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active = isNavActive(item)
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  'flex flex-col items-center justify-center py-1.5 px-1 rounded-md text-[11px] font-medium transition-colors',
                  active
                    ? 'text-primary bg-secondary'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon className="h-4 w-4 mb-0.5" />
                <span>{item.shortLabel}</span>
              </Link>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
