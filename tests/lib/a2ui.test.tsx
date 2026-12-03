import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MaisonA2uiSurface } from '~/components/a2ui/MaisonA2uiSurface'
import { createMaisonA2uiProcessor } from '~/lib/a2ui/processor'
import {
  buildControlTowerKpiSurface,
  buildCallSummarySurface,
  buildStoreCreditsKpiSurface,
  buildCreditAccountSurface,
  buildEmailSweepsKpiSurface,
  buildEmailSummarySurface,
} from '~/lib/a2ui/surfaces'

describe('Maison A2UI v1.0 catalog and renderer', () => {
  it('validates all surface builders with zero A2UI protocol errors', () => {
    const p = createMaisonA2uiProcessor()
    const errs = p.processMessagesWithErrors(
      buildControlTowerKpiSurface({
        openTasks: 7,
        inProgressTasks: 2,
        aiCallsToday: 4,
        pendingCreditRequests: 3,
        totalActiveCreditsCents: 125050,
      }),
    )
    expect(errs).toEqual([])
    p.dispose()
  })

  it('renders Control Tower KPI surface and dispatches navigation actions', () => {
    const onAction = vi.fn()
    const messages = buildControlTowerKpiSurface({
      openTasks: 7,
      inProgressTasks: 2,
      aiCallsToday: 4,
      pendingCreditRequests: 3,
      totalActiveCreditsCents: 125050,
    })

    render(<MaisonA2uiSurface messages={messages} onAction={onAction} />)

    expect(screen.getByText('Open Requests')).toBeInTheDocument()
    expect(screen.getByText('7')).toBeInTheDocument()
    expect(screen.getByText('2 in progress')).toBeInTheDocument()
    expect(screen.getByText('AI Calls Today')).toBeInTheDocument()
    expect(screen.getByText('$1,250.50')).toBeInTheDocument()

    fireEvent.click(screen.getByText('AI Calls Today'))
    expect(onAction).toHaveBeenCalledTimes(1)
    expect(onAction.mock.calls[0][0]).toMatchObject({
      name: 'navigate',
      context: { to: '/calls' },
    })
  })

  it('renders AI Call Summary surface with caller info and action hooks', () => {
    const onAction = vi.fn()
    const messages = buildCallSummarySurface({
      id: 'call-1',
      direction: 'inbound',
      caller_name: 'Mina Park',
      caller_phone: '(416) 555-0199',
      duration_seconds: 135,
      summary: 'Requested a 90-minute deep tissue massage on Friday afternoon.',
      processing_status: 'completed',
      intent: 'New Booking',
      task_id: 'task-42',
      customer_id: 'cust-99',
    })

    render(<MaisonA2uiSurface messages={messages} onAction={onAction} />)

    expect(screen.getByText('Mina Park')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Requested a 90-minute deep tissue massage on Friday afternoon.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('New Booking')).toBeInTheDocument()

    fireEvent.click(screen.getByText('View linked task →'))
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'open_task',
        context: { taskId: 'task-42' },
      }),
    )
  })

  it('renders Store Credits KPI & Credit Account surfaces in CAD', () => {
    const kpiMessages = buildStoreCreditsKpiSurface({
      totalBalanceCents: 45000,
      requestedCount: 2,
      activeCount: 15,
      totalAccounts: 18,
    })

    const { rerender } = render(<MaisonA2uiSurface messages={kpiMessages} />)
    expect(screen.getByText('$450.00 CAD')).toBeInTheDocument()
    expect(screen.getByText('Requested Setup')).toBeInTheDocument()

    const onAction = vi.fn()
    const accountMessages = buildCreditAccountSurface({
      id: 'acc-1',
      customerName: 'Alex Kim',
      balanceCents: 12345,
      status: 'active',
      lastActivity: 'Added $100.00 CAD',
    })

    rerender(<MaisonA2uiSurface messages={accountMessages} onAction={onAction} />)
    expect(screen.getByText('Alex Kim')).toBeInTheDocument()
    expect(screen.getByText('$123.45 CAD')).toBeInTheDocument()

    fireEvent.click(screen.getByText('+ Add CAD'))
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'add_credit',
        context: { accountId: 'acc-1' },
      }),
    )
  })

  it('renders Email Sweeps KPI & EmailSummaryCard surfaces with promote action', () => {
    const p = createMaisonA2uiProcessor()
    const kpiMsgs = buildEmailSweepsKpiSurface({
      sweptToday: 12,
      tasksCreatedToday: 4,
      skippedToday: 8,
      lastSweepLabel: '10m ago',
      lastSweepStatus: 'completed',
    })
    expect(p.processMessagesWithErrors(kpiMsgs)).toEqual([])

    const emailMsgs = buildEmailSummarySurface({
      id: 'email-1',
      sender_name: 'Claire Wu',
      sender_email: 'claire@example.com',
      subject: 'Sunday hours question',
      received_label: '5m ago',
      category: 'non_business',
      triage_status: 'skipped',
      summary: 'Asked about Sunday evening availability.',
      relevance_reason: 'Below confidence threshold.',
      confidence: 0.52,
      task_id: null,
      customer_id: null,
    })
    expect(p.processMessagesWithErrors(emailMsgs)).toEqual([])
    p.dispose()

    const onAction = vi.fn()
    render(<MaisonA2uiSurface messages={emailMsgs} onAction={onAction} />)
    expect(screen.getByText('Sunday hours question')).toBeInTheDocument()
    expect(screen.getByText('Asked about Sunday evening availability.')).toBeInTheDocument()

    fireEvent.click(screen.getByText('+ Promote to Request'))
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'promote_to_task',
        context: { emailRecordId: 'email-1' },
      }),
    )
  })
})
