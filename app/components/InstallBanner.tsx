import { X, Download } from 'lucide-react'

interface InstallBannerProps {
  onInstall: () => void
  onDismiss: () => void
  isIOS: boolean
}

export function InstallBanner({ onInstall, onDismiss, isIOS }: InstallBannerProps) {
  return (
    <div
      role="region"
      aria-label="App installation"
      className="bg-card border border-border rounded-md px-4 py-3"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3 flex-1">
          <Download className="h-4 w-4 text-primary shrink-0 mt-0.5" />
          <div>
            <p className="text-sm text-foreground">Install Maison for quick front-desk access</p>
            {isIOS && (
              <ol className="mt-1 text-xs text-muted-foreground list-decimal list-inside space-y-0.5">
                <li>Tap the Share button</li>
                <li>Scroll down and tap &quot;Add to Home Screen&quot;</li>
              </ol>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {!isIOS && (
            <button
              type="button"
              onClick={onInstall}
              className="bg-primary hover:bg-primary/90 text-primary-foreground font-medium px-3 h-8 rounded-md text-xs transition-colors cursor-pointer"
            >
              Install
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss install prompt"
            className="h-8 w-8 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  )
}
