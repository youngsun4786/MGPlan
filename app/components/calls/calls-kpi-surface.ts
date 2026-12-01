import type { ProcessableMessage } from '@a2ui/web_core/v1_0'
import { MAISON_CATALOG_ID } from '~/lib/a2ui/catalog'

export interface CallsKpiMetrics {
  totalCalls: number
  inboundCalls: number
  outboundCalls: number
  linkedTasks: number
}

/**
 * Builds the declarative A2UI v1.0 KPI summary strip for the `/calls` page
 * using Maison's `KpiGrid` and `KpiMetricCard` catalog components.
 * All component IDs strictly follow UAX #31 `snake_case` (no hyphens).
 */
export function buildCallsKpiSurface(
  metrics: CallsKpiMetrics,
): ProcessableMessage[] {
  const surfaceId = 'calls-kpis'
  return [
    {
      version: '1.0',
      createSurface: {
        surfaceId,
        catalogId: MAISON_CATALOG_ID,
      },
    },
    {
      version: '1.0',
      updateComponents: {
        surfaceId,
        components: [
          {
            id: 'root',
            component: 'KpiGrid',
            columns: 4,
            children: [
              'calls_total',
              'calls_inbound',
              'calls_outbound',
              'calls_linked_tasks',
            ],
          },
          {
            id: 'calls_total',
            component: 'KpiMetricCard',
            label: 'Total Calls',
            value: { '@path': '/totalCalls' },
            sublabel: 'All recorded work phone calls',
            tone: 'default',
            onSelect: {
              event: {
                name: 'filter_direction',
                context: { direction: 'all' },
              },
            },
          },
          {
            id: 'calls_inbound',
            component: 'KpiMetricCard',
            label: 'Incoming',
            value: { '@path': '/inboundCalls' },
            sublabel: 'Client calls received',
            tone: 'teal',
            onSelect: {
              event: {
                name: 'filter_direction',
                context: { direction: 'inbound' },
              },
            },
          },
          {
            id: 'calls_outbound',
            component: 'KpiMetricCard',
            label: 'Outgoing',
            value: { '@path': '/outboundCalls' },
            sublabel: 'Follow-ups & callbacks',
            tone: 'default',
            onSelect: {
              event: {
                name: 'filter_direction',
                context: { direction: 'outbound' },
              },
            },
          },
          {
            id: 'calls_linked_tasks',
            component: 'KpiMetricCard',
            label: 'Linked Tasks',
            value: { '@path': '/linkedTasks' },
            sublabel: 'Open in Control Tower',
            tone: 'amber',
            onSelect: {
              event: {
                name: 'open_task',
                context: { to: '/' },
              },
            },
          },
        ],
      },
    },
    {
      version: '1.0',
      updateDataModel: {
        surfaceId,
        path: '/',
        value: {
          totalCalls: String(metrics.totalCalls),
          inboundCalls: String(metrics.inboundCalls),
          outboundCalls: String(metrics.outboundCalls),
          linkedTasks: String(metrics.linkedTasks),
        },
      },
    },
  ]
}
