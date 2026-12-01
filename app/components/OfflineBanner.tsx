interface OfflineBannerProps {
  visible: boolean
}

export function OfflineBanner({ visible }: OfflineBannerProps) {
  if (!visible) return null
  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-[var(--state-open-bg)] border-b border-[var(--state-open-border)] py-2 px-4 text-center"
    >
      <p className="text-xs font-medium text-[var(--state-open)]">
        Offline — changes will not sync until reconnected.
      </p>
    </div>
  )
}
