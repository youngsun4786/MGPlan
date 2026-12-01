import { useState, useEffect } from 'react'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuItem,
} from '~/components/ui/dropdown-menu'
import { Moon, Sun } from 'lucide-react'
import { supabaseBrowserClient } from '~/lib/supabase.browser'

interface UserMenuProps {
  user: { display_name: string; email: string }
  isStandalone?: boolean
  installDismissed?: boolean
  onInstallApp?: () => void
  pushState?: 'granted' | 'denied' | 'default' | 'dismissed'
  onEnableNotifications?: () => void
}

export function UserMenu({
  user,
  isStandalone,
  installDismissed,
  onInstallApp,
  pushState,
  onEnableNotifications,
}: UserMenuProps) {
  const initial = user.display_name.charAt(0).toUpperCase()
  const [isDark, setIsDark] = useState(false)

  useEffect(() => {
    const stored = localStorage.getItem('maison-theme')
    if (stored === 'dark') {
      setIsDark(true)
      document.documentElement.classList.add('dark')
    } else {
      setIsDark(false)
      document.documentElement.classList.remove('dark')
    }
  }, [])

  function toggleTheme() {
    const apply = () => {
      const nextDark = !isDark
      setIsDark(nextDark)
      if (nextDark) {
        document.documentElement.classList.add('dark')
        localStorage.setItem('maison-theme', 'dark')
      } else {
        document.documentElement.classList.remove('dark')
        localStorage.setItem('maison-theme', 'light')
      }
    }

    if (document.startViewTransition) {
      document.startViewTransition(apply)
    } else {
      apply()
    }
  }

  async function handleSignOut() {
    await supabaseBrowserClient.auth.signOut()
    window.location.href = '/login'
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="bg-foreground text-background rounded-full w-8 h-8 min-h-[32px] min-w-[32px] flex items-center justify-center font-semibold text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer hover:opacity-85 transition-opacity shrink-0"
        aria-label="User menu"
      >
        {initial}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="min-w-[208px] bg-popover border border-border rounded-md shadow-md"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <div className="flex flex-col py-0.5">
              <span className="text-sm font-medium text-foreground">{user.display_name}</span>
              <span className="text-xs text-muted-foreground truncate">{user.email}</span>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={toggleTheme} className="gap-2 cursor-pointer">
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            {isDark ? 'Daylight mode' : 'Dark mode'}
          </DropdownMenuItem>
          {(pushState === 'denied' || pushState === 'dismissed') && (
            <>
              <DropdownMenuSeparator />
              {typeof window !== 'undefined' &&
              'Notification' in window &&
              Notification.permission === 'denied' ? (
                <DropdownMenuItem
                  className="text-muted-foreground flex flex-col items-start"
                  onSelect={(e) => e.preventDefault()}
                >
                  <span>Notifications off</span>
                  <span className="text-muted-foreground text-xs">Enable in browser settings</span>
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  className="text-muted-foreground cursor-pointer"
                  onClick={onEnableNotifications}
                >
                  Enable notifications
                </DropdownMenuItem>
              )}
            </>
          )}
          {!isStandalone && installDismissed && onInstallApp && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onInstallApp} className="cursor-pointer">
                Install app
              </DropdownMenuItem>
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={handleSignOut} className="cursor-pointer text-destructive">
            Sign out
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
