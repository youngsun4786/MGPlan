import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { render, screen } from '@testing-library/react'
import {
  createCustomerSchema,
  updateCustomerSchema,
  createTaskSchema,
} from '../../app/lib/schemas'
import {
  sanitizeTags,
  aggregateCustomerSummaries,
} from '../../app/server/customers'
import { computeControlTowerKpis } from '../../app/server/dashboard'
import {
  buildCustomerBriefSurface,
  buildCallSummarySurface,
} from '../../app/lib/a2ui/surfaces'
import { createMaisonA2uiProcessor } from '../../app/lib/a2ui/processor'
import { MaisonA2uiSurface } from '../../app/components/a2ui/MaisonA2uiSurface'
import type { Customer } from '../../app/lib/database.types'

function makeCustomer(overrides: Partial<Customer> = {}): Customer {
  return {
    id: '550e8400-e29b-41d4-a716-446655440001',
    identity_key: 'mina-park-abc123def456',
    name: 'Mina Park',
    phone: '(416) 555-0199',
    phone_normalized: '+14165550199',
    email: 'mina@example.com',
    notes: 'Prefers deep tissue',
    tags: ['VIP'],
    created_by: 'staff-1',
    created_at: '2026-04-01T10:00:00Z',
    updated_at: '2026-04-01T10:00:00Z',
    ...overrides,
  }
}

describe('Customer CRM schema validation', () => {
  it('accepts a valid customer payload with optional fields', () => {
    const res = createCustomerSchema.safeParse({
      name: 'Mina Park',
      phone: '416-555-0199',
      email: 'mina@example.com',
      tags: ['VIP', 'Deep Tissue'],
      notes: 'Prefers warm oil',
    })
    expect(res.success).toBe(true)
  })

  it('rejects empty or whitespace-only customer name', () => {
    const res = createCustomerSchema.safeParse({
      name: '   ',
      phone: '416-555-0199',
    })
    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.error.issues[0].message).toBe('Customer name is required')
    }
  })

  it('allows empty string email while rejecting invalid email format', () => {
    expect(
      createCustomerSchema.safeParse({ name: 'Alex', email: '' }).success,
    ).toBe(true)
    expect(
      createCustomerSchema.safeParse({ name: 'Alex', email: 'not-an-email' })
        .success,
    ).toBe(false)
  })

  it('validates updateCustomerSchema with UUID id and partial fields', () => {
    expect(
      updateCustomerSchema.safeParse({
        id: '550e8400-e29b-41d4-a716-446655440001',
        notes: 'Updated preference',
      }).success,
    ).toBe(true)

    expect(
      updateCustomerSchema.safeParse({
        id: 'not-a-uuid',
        name: 'Alex',
      }).success,
    ).toBe(false)
  })

  it('accepts new Control Tower task fields (source, summary, customer_id, store_credit, inquiry)', () => {
    const res = createTaskSchema.safeParse({
      client_name: 'Mina Park',
      phone: '416-555-0199',
      request_type: 'store_credit',
      source: 'phone_ai',
      summary: 'Asked to check CAD store credit balance.',
      customer_id: '550e8400-e29b-41d4-a716-446655440001',
    })
    expect(res.success).toBe(true)

    const inquiry = createTaskSchema.safeParse({
      client_name: 'Mina Park',
      phone: '416-555-0199',
      request_type: 'inquiry',
      source: 'kakaotalk',
    })
    expect(inquiry.success).toBe(true)
  })
})

describe('Customer CRM aggregation helpers', () => {
  it('deduplicates and trims tags case-insensitively while preserving order', () => {
    expect(sanitizeTags([' VIP ', 'vip', 'Deep Tissue', '', '  ', 'VIP'])).toEqual([
      'VIP',
      'Deep Tissue',
    ])
    expect(sanitizeTags(undefined)).toEqual([])
  })

  it('aggregates open tasks, total calls, and CAD store credit balances per customer', () => {
    const c1 = makeCustomer({ id: 'cust-1', name: 'Mina Park' })
    const c2 = makeCustomer({ id: 'cust-2', name: 'Alex Kim' })

    const summaries = aggregateCustomerSummaries(
      [c1, c2],
      [
        { customer_id: 'cust-1', status: 'open' },
        { customer_id: 'cust-1', status: 'in_progress' },
        { customer_id: 'cust-1', status: 'done' },
        { customer_id: null, status: 'open' },
      ],
      [
        { customer_id: 'cust-1' },
        { customer_id: 'cust-1' },
        { customer_id: 'cust-2' },
      ],
      [
        { customer_id: 'cust-1', balance_cents: 15000, status: 'active' },
      ],
    )

    expect(summaries).toHaveLength(2)
    expect(summaries[0]).toMatchObject({
      id: 'cust-1',
      open_tasks_count: 2,
      total_tasks_count: 3,
      total_calls_count: 2,
      credit_balance_cents: 15000,
      credit_status: 'active',
    })
    expect(summaries[1]).toMatchObject({
      id: 'cust-2',
      open_tasks_count: 0,
      total_tasks_count: 0,
      total_calls_count: 1,
      credit_balance_cents: 0,
      credit_status: null,
    })
  })

  it('computes Control Tower KPIs accurately in integer CAD cents', () => {
    const kpis = computeControlTowerKpis({
      tasks: [
        { status: 'open' },
        { status: 'open' },
        { status: 'in_progress' },
        { status: 'done' },
      ],
      aiCallsToday: 5,
      creditAccounts: [
        { status: 'requested', balance_cents: 0 },
        { status: 'requested', balance_cents: 2500 },
        { status: 'active', balance_cents: 10050 },
        { status: 'depleted', balance_cents: 0 },
      ],
    })

    expect(kpis).toEqual({
      openTasks: 2,
      inProgressTasks: 1,
      aiCallsToday: 5,
      pendingCreditRequests: 2,
      totalActiveCreditsCents: 12550,
    })
  })
})

describe('Customer 360° A2UI v1.0 surfaces', () => {
  it('validates and renders CustomerBriefCard with zero A2UI protocol errors and CAD formatting', () => {
    const messages = buildCustomerBriefSurface({
      id: 'cust-1',
      name: 'Mina Park',
      phone: '(416) 555-0199',
      email: 'mina@example.com',
      identity_key: 'mina-park-abc123def456',
      openTasksCount: 2,
      totalCallsCount: 3,
      creditBalanceCents: 18550,
      notes: 'Prefers hot stone add-on',
    })

    const processor = createMaisonA2uiProcessor()
    expect(processor.processMessagesWithErrors(messages)).toEqual([])
    processor.dispose()

    render(createElement(MaisonA2uiSurface, { messages }))
    expect(screen.getByText('Mina Park')).toBeInTheDocument()
    expect(screen.getByText('(416) 555-0199')).toBeInTheDocument()
    expect(screen.getByText('mina-park-abc123def456')).toBeInTheDocument()
    expect(screen.getByText('$185.50')).toBeInTheDocument()
    expect(screen.getByText('Prefers hot stone add-on')).toBeInTheDocument()
  })

  it('renders CallSummaryCard in customer timeline with zero A2UI protocol errors', () => {
    const onAction = vi.fn()
    const messages = buildCallSummarySurface({
      id: 'call-9',
      direction: 'inbound',
      caller_name: 'Mina Park',
      caller_phone: '(416) 555-0199',
      duration_seconds: 95,
      summary: 'Asked to move Friday massage to 4pm.',
      processing_status: 'completed',
      intent: 'Change Time',
      task_id: 'task-1',
      customer_id: null,
    })

    const processor = createMaisonA2uiProcessor()
    expect(processor.processMessagesWithErrors(messages)).toEqual([])
    processor.dispose()

    render(createElement(MaisonA2uiSurface, { messages, onAction }))
    expect(screen.getByText('Asked to move Friday massage to 4pm.')).toBeInTheDocument()
    expect(screen.getByText('Change Time')).toBeInTheDocument()
  })
})
