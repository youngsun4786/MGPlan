import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const {
  mockChannel,
  mockRemoveChannel,
  mockImportBatch,
  mockRecordTx,
  mockFetchTx,
} = vi.hoisted(() => {
  const mockSubscribe = vi.fn().mockReturnValue({ unsubscribe: vi.fn() })
  const mockOn = vi.fn().mockReturnThis()
  const mockChannel = vi
    .fn()
    .mockReturnValue({ on: mockOn, subscribe: mockSubscribe })
  const mockRemoveChannel = vi.fn()
  return {
    mockChannel,
    mockRemoveChannel,
    mockImportBatch: vi.fn(),
    mockRecordTx: vi.fn(),
    mockFetchTx: vi.fn(),
  }
})

vi.mock('~/lib/supabase.browser', () => ({
  supabaseBrowserClient: {
    channel: mockChannel,
    removeChannel: mockRemoveChannel,
  },
}))

vi.mock('~/server/credits', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~/server/credits')>()
  return {
    ...actual,
    importStoreCreditsBatch: (...args: unknown[]) => mockImportBatch(...args),
    recordStoreCreditTransaction: (...args: unknown[]) => mockRecordTx(...args),
    fetchStoreCreditTransactions: (...args: unknown[]) => mockFetchTx(...args),
  }
})

import { StoreCreditsView } from '~/routes/_auth/credits'
import type { StoreCreditAccountWithCustomer } from '~/server/credits'

const SAMPLE_ACCOUNTS: StoreCreditAccountWithCustomer[] = [
  {
    id: 'acc-1',
    customer_id: 'cust-1',
    balance_cents: 25050,
    currency: 'CAD',
    version: 2,
    status: 'active',
    notes: '5-session massage package',
    external_sheet_workbook_id: 'sheet-2026',
    external_sheet_row_id: 'row-101',
    requested_at: '2026-11-20T12:00:00Z',
    created_by: 'staff-1',
    created_at: '2026-11-20T12:00:00Z',
    updated_at: '2026-11-28T15:00:00Z',
    customer: {
      id: 'cust-1',
      name: 'Mina Park',
      phone: '(416) 555-0199',
      phone_normalized: '+14165550199',
      email: 'mina@example.com',
      identity_key: 'mina-park-123456',
    },
  },
  {
    id: 'acc-2',
    customer_id: 'cust-2',
    balance_cents: 0,
    currency: 'CAD',
    version: 0,
    status: 'requested',
    notes: 'Wants Apple Wallet store credit card',
    external_sheet_workbook_id: null,
    external_sheet_row_id: null,
    requested_at: '2026-11-29T10:00:00Z',
    created_by: 'staff-1',
    created_at: '2026-11-29T10:00:00Z',
    updated_at: '2026-11-29T10:00:00Z',
    customer: {
      id: 'cust-2',
      name: 'Soojin Lee',
      phone: '(647) 555-0188',
      phone_normalized: '+16475550188',
      email: null,
      identity_key: 'soojin-lee-654321',
    },
  },
]

describe('StoreCreditsView (/credits)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockFetchTx.mockResolvedValue([])
    mockImportBatch.mockResolvedValue({
      created: 2,
      updated: 0,
      skipped: 0,
      errors: [],
    })
  })

  it('renders A2UI v1.0 KPI strip in CAD and filters accounts when KPI cards are clicked', () => {
    render(
      <StoreCreditsView
        initialAccounts={SAMPLE_ACCOUNTS}
        enableRealtime={false}
      />,
    )

    // A2UI KPI surface renders total CAD liability and status counts
    expect(screen.getByText('Total Credit Balance')).toBeInTheDocument()
    expect(screen.getAllByText('$250.50 CAD').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Requested Setup')).toBeInTheDocument()
    expect(screen.getByText('Active Accounts')).toBeInTheDocument()

    // Both customer A2UI cards visible initially
    expect(screen.getByText('Mina Park')).toBeInTheDocument()
    expect(screen.getByText('Soojin Lee')).toBeInTheDocument()

    // Clicking A2UI "Requested Setup" KPI card dispatches filter_status=requested
    fireEvent.click(screen.getByText('Requested Setup'))
    expect(screen.getByText('Soojin Lee')).toBeInTheDocument()
    expect(screen.queryByText('Mina Park')).not.toBeInTheDocument()

    // Clicking A2UI "Active Accounts" KPI card dispatches filter_status=active
    fireEvent.click(screen.getByText('Active Accounts'))
    expect(screen.getByText('Mina Park')).toBeInTheDocument()
    expect(screen.queryByText('Soojin Lee')).not.toBeInTheDocument()

    // Clicking A2UI "Total Customers" resets filter to all
    fireEvent.click(screen.getByText('Total Customers'))
    expect(screen.getByText('Mina Park')).toBeInTheDocument()
    expect(screen.getByText('Soojin Lee')).toBeInTheDocument()

    // Wallet-generator integration notice rendered via A2UI ActionNotice
    expect(
      screen.getByText('Apple & Google Wallet Pass Sync Ready'),
    ).toBeInTheDocument()
  })

  it('wires A2UI CreditBalanceCard actions (+ Add CAD, Ledger) and supports Compact Table toggle', async () => {
    render(
      <StoreCreditsView
        initialAccounts={SAMPLE_ACCOUNTS}
        enableRealtime={false}
      />,
    )

    // Click "+ Add CAD" on Mina Park's A2UI card
    const addButtons = screen.getAllByText('+ Add CAD')
    fireEvent.click(addButtons[0])

    expect(await screen.findByText('Add CAD Store Credit')).toBeInTheDocument()

    // Close dialog via Cancel
    fireEvent.click(screen.getByText('Cancel'))

    // Switch to Compact Table view
    fireEvent.click(screen.getByText('Compact Table'))
    expect(screen.getByText('mina-park-123456')).toBeInTheDocument()
    expect(screen.getByText('soojin-lee-654321')).toBeInTheDocument()
  })

  it('walks through the 3-step Google Sheets / CSV import wizard with CAD dry-run preview', async () => {
    const onRefresh = vi.fn().mockResolvedValue({ accounts: SAMPLE_ACCOUNTS })

    render(
      <StoreCreditsView
        initialAccounts={SAMPLE_ACCOUNTS}
        enableRealtime={false}
        onRefresh={onRefresh}
      />,
    )

    // Open wizard
    fireEvent.click(screen.getByText('Import Google Sheet / CSV'))
    expect(
      await screen.findByText('Import Google Sheets / CSV Store Credits (CAD)'),
    ).toBeInTheDocument()

    // Step 1: Paste TSV with 2 valid rows and 1 invalid CAD row
    const pasteArea = screen.getByLabelText(
      /Paste from Google Sheets \(TSV\) or CSV/i,
    )
    fireEvent.change(pasteArea, {
      target: {
        value: [
          'Customer Name\tPhone\tBalance (CAD)\tStatus\tNotes\tRow ID',
          'Hannah Cho\t(416) 555-0133\t$180.00\tactive\tSpring promo\trow-201',
          'Liam Wu\t647-555-0144\t$45.50\tactive\tReferral\trow-202',
          'Broken Row\t416-555-0155\tnot-a-price\tactive\tBad row\trow-203',
        ].join('\n'),
      },
    })

    expect(screen.getByText(/Tab \(Google Sheets TSV\)/i)).toBeInTheDocument()

    // Advance to Step 2: Column Mapping
    fireEvent.click(screen.getByText('Next: Map Columns'))
    expect(screen.getByLabelText(/Customer Name/i)).toBeInTheDocument()

    // Advance to Step 3: Dry-Run Preview
    fireEvent.click(screen.getByText('Next: Dry-Run Preview'))

    // Verify CAD total ($180.00 + $45.50 = $225.50 CAD) and invalid row error
    expect(screen.getByText('$225.50 CAD')).toBeInTheDocument()
    expect(screen.getByText('Hannah Cho')).toBeInTheDocument()
    expect(screen.getByText('Liam Wu')).toBeInTheDocument()
    expect(screen.getByText(/Invalid CAD amount/i)).toBeInTheDocument()

    // Commit valid rows (2 rows)
    const commitBtn = screen.getByText('Commit Import (2 rows)')
    fireEvent.click(commitBtn)

    await waitFor(() => {
      expect(mockImportBatch).toHaveBeenCalledTimes(1)
    })

    expect(mockImportBatch).toHaveBeenCalledWith({
      data: {
        rows: [
          expect.objectContaining({
            customer_name: 'Hannah Cho',
            balance_cents: 18000,
            external_sheet_row_id: 'row-201',
          }),
          expect.objectContaining({
            customer_name: 'Liam Wu',
            balance_cents: 4550,
            external_sheet_row_id: 'row-202',
          }),
        ],
      },
    })

    expect(await screen.findByText('Import Committed')).toBeInTheDocument()
    expect(onRefresh).toHaveBeenCalledTimes(1)
  })
})
