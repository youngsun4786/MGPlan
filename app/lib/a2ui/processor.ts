import { renderMarkdown } from '@a2ui/markdown-it'
import type { ReactCatalogComponent } from '@a2ui/react'
import {
  type ActionListener,
  MessageProcessor,
  basicCatalog,
  injectBasicCatalogStyles,
  setMarkdownRenderer,
} from '@a2ui/web_core/v1_0'
import { maisonCatalog } from './catalog'

let clientRuntimeInitialized = false

function ensureClientA2uiRuntime() {
  if (clientRuntimeInitialized) return
  if (typeof document === 'undefined') return
  try {
    injectBasicCatalogStyles()
    setMarkdownRenderer(renderMarkdown)
  } catch {
    // Safe no-op in non-DOM test environments
  }
  clientRuntimeInitialized = true
}

/**
 * Creates a Maison A2UI v1.0 MessageProcessor loaded with both the
 * official v1.0 basicCatalog and Maison's custom Control Tower catalog.
 */
export function createMaisonA2uiProcessor(
  onAction?: ActionListener,
): MessageProcessor<ReactCatalogComponent> {
  ensureClientA2uiRuntime()
  return new MessageProcessor<ReactCatalogComponent>(
    [basicCatalog as unknown as typeof maisonCatalog, maisonCatalog],
    onAction,
    { version: 'v1.0' },
  )
}
