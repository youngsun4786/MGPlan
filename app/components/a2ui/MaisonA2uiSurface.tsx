import { useEffect, useMemo, useRef, useState } from 'react'
import { A2uiSurface, type ReactCatalogComponent } from '@a2ui/react'
import type {
  ActionPayload,
  ProcessableMessage,
  SurfaceModel,
} from '@a2ui/web_core/v1_0'
import { createMaisonA2uiProcessor } from '~/lib/a2ui/processor'

interface MaisonA2uiSurfaceProps {
  messages: ProcessableMessage[]
  onAction?: (action: ActionPayload) => void
  className?: string
}

/**
 * Renders one or more declarative A2UI v1.0 surfaces using the Maison
 * Control Tower catalog. Safe across SSR hydration and reactive to prop updates.
 */
export function MaisonA2uiSurface({
  messages,
  onAction,
  className,
}: MaisonA2uiSurfaceProps) {
  const onActionRef = useRef(onAction)
  onActionRef.current = onAction

  const serializedMessages = useMemo(() => JSON.stringify(messages), [messages])

  const processor = useMemo(() => {
    const p = createMaisonA2uiProcessor((action) => {
      onActionRef.current?.(action)
    })
    if (messages.length > 0) {
      p.processMessagesWithErrors(messages)
    }
    return p
    // Re-instantiate cleanly when the declarative payload changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serializedMessages])

  const [surfaces, setSurfaces] = useState<SurfaceModel<ReactCatalogComponent>[]>(
    () => Array.from(processor.getSurfaces().values()),
  )

  useEffect(() => {
    const sync = () => setSurfaces(Array.from(processor.getSurfaces().values()))
    const createdSub = processor.onSurfaceCreated(sync)
    const deletedSub = processor.onSurfaceDeleted(sync)
    sync()
    return () => {
      createdSub.unsubscribe()
      deletedSub.unsubscribe()
      processor.dispose()
    }
  }, [processor])

  if (surfaces.length === 0) return null

  return (
    <div className={className ?? 'w-full'}>
      {surfaces.map((surface) => (
        <A2uiSurface key={surface.id} surface={surface} />
      ))}
    </div>
  )
}
