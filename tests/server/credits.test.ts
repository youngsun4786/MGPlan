import { describe, it, expect, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, StoreCreditAccount } from '~/lib/database.types'
import {
  createStoreCreditAccountHandler,
  fetchStoreCreditAccountsHandler,
  fetchStoreCreditTransactionsHandler,
  importStoreCreditsBatchHandler,
  mapCreditRpcError,
  recordStoreCreditTransactionHandler,
  updateStoreCreditStatusHandler,
} from '~/server/credits'

const AUTH_USER = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'staff@maison.local',
  user_metadata: { display_name: 'Hana' },
}

const ACCOUNT_ID = '22222222-2222-4222-8222-222222222222'
const CUSTOMER_ID = '33333333-3333-4333-8333-333333333333'

function createUnauthenticatedSupabase() {
  return {
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: null } }),
    },
  } as unknown as SupabaseClient<Database>
}

describe('store credit server auth guards', () => {
  it('throws Unauthorized across all server handlers when user session is missing', async () => {
    const unauth = createUnauthenticatedSupabase()

    await expect(fetchStoreCreditAccountsHandler(unauth)).rejects.toThrow(
      'Unauthorized',
    )
    await expect(
      fetchStoreCreditTransactionsHandler(unauth, { account_id: ACCOUNT_ID }),
    ).rejects.toThrow('Unauthorized')
    await expect(
      createStoreCreditAccountHandler(unauth, {
        customer_name: 'Mina Park',
        status: 'requested',
        initial_balance_cents: 0,
        notes: null,
        external_sheet_workbook_id: null,
        external_sheet_row_id: null,
        create_task: true,
      }),
    ).rejects.toThrow('Unauthorized')
    await expect(
      recordStoreCreditTransactionHandler(unauth, {
        account_id: ACCOUNT_ID,
        type: 'credit_add',
        delta_cents: 5000,
        reason: 'Deposit',
        reference_note: null,
      }),
    ).rejects.toThrow('Unauthorized')
    await expect(
      updateStoreCreditStatusHandler(unauth, {
        account_id: ACCOUNT_ID,
        status: 'active',
      }),
    ).rejects.toThrow('Unauthorized')
    await expect(
      importStoreCreditsBatchHandler(unauth, {
        rows: [
          {
            customer_name: 'Mina Park',
            phone: '4165550199',
            balance_cents: 10000,
            status: 'active',
            notes: null,
            external_sheet_workbook_id: null,
            external_sheet_row_id: null,
          },
        ],
      }),
    ).rejects.toThrow('Unauthorized')
  })
})

describe('recordStoreCreditTransactionHandler & atomic RPC error handling', () => {
  function makeRpcSupabase(rpcResult: { data: unknown; error: unknown }) {
    const rpc = vi.fn().mockResolvedValue(rpcResult)
    const staffChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: { id: AUTH_USER.id } }),
      upsert: vi.fn().mockResolvedValue({ data: null, error: null }),
    }
    const supabase = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: AUTH_USER } }),
      },
      from: vi.fn((table: string) => {
        if (table === 'staff') return staffChain
        throw new Error(`Unexpected table: ${table}`)
      }),
      rpc,
    } as unknown as SupabaseClient<Database>

    return { supabase, rpc }
  }

  it('invokes record_store_credit_transaction RPC with exact CAD integer cents and expected version', async () => {
    const mockTx = {
      id: 'tx-1',
      account_id: ACCOUNT_ID,
      type: 'credit_add',
      delta_cents: 15000,
      currency: 'CAD',
      balance_after_cents: 25000,
      balance_version: 3,
      reason: 'Package top-up',
      reference_note: 'POS-991',
      performed_by: AUTH_USER.id,
      occurred_at: '2026-11-30T20:00:00Z',
      created_at: '2026-11-30T20:00:00Z',
    }
    const { supabase, rpc } = makeRpcSupabase({ data: mockTx, error: null })

    const tx = await recordStoreCreditTransactionHandler(supabase, {
      account_id: ACCOUNT_ID,
      type: 'credit_add',
      delta_cents: 15000,
      reason: 'Package top-up',
      reference_note: 'POS-991',
      expected_version: 2,
    })

    expect(tx).toEqual(mockTx)
    expect(rpc).toHaveBeenCalledWith('record_store_credit_transaction', {
      p_account_id: ACCOUNT_ID,
      p_type: 'credit_add',
      p_delta_cents: 15000,
      p_reason: 'Package top-up',
      p_reference_note: 'POS-991',
      p_performed_by: AUTH_USER.id,
      p_expected_version: 2,
    })
  })

  it('rejects positive delta for credit_redeem before calling RPC', async () => {
    const { supabase, rpc } = makeRpcSupabase({ data: null, error: null })
    await expect(
      recordStoreCreditTransactionHandler(supabase, {
        account_id: ACCOUNT_ID,
        type: 'credit_redeem',
        delta_cents: 5000,
        reason: 'Wrong sign',
        reference_note: null,
      }),
    ).rejects.toThrow(/Redemption delta must be negative/)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('maps insufficient balance (23514) and stale version (40001) RPC errors clearly', async () => {
    const { supabase: s1 } = makeRpcSupabase({
      data: null,
      error: { code: '23514', message: 'insufficient store credit balance' },
    })
    await expect(
      recordStoreCreditTransactionHandler(s1, {
        account_id: ACCOUNT_ID,
        type: 'credit_redeem',
        delta_cents: -50000,
        reason: 'Redeem',
        reference_note: null,
        expected_version: 1,
      }),
    ).rejects.toThrow(/Insufficient store credit balance/)

    const { supabase: s2 } = makeRpcSupabase({
      data: null,
      error: {
        code: '40001',
        message: 'stale balance version: expected 1, actual 2',
      },
    })
    await expect(
      recordStoreCreditTransactionHandler(s2, {
        account_id: ACCOUNT_ID,
        type: 'credit_add',
        delta_cents: 5000,
        reason: 'Deposit',
        reference_note: null,
        expected_version: 1,
      }),
    ).rejects.toThrow(/updated by another staff member/)

    expect(
      mapCreditRpcError({
        code: 'P0002',
        message: 'store_credit_account not found',
      }).message,
    ).toBe('Store credit account not found.')
  })
})

describe('importStoreCreditsBatchHandler idempotent migration', () => {
  function createInMemorySupabase() {
    const customers: Array<{
      id: string
      name: string
      phone: string | null
      phone_normalized: string | null
      email: string | null
      identity_key: string
      created_by: string | null
    }> = []

    const accounts: StoreCreditAccount[] = []
    const rpcCalls: Array<Record<string, unknown>> = []
    let idSeq = 1

    const nextId = (prefix: string) =>
      `${prefix}-0000-4000-8000-${String(idSeq++).padStart(12, '0')}`

    const supabase = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: AUTH_USER } }),
      },
      from: vi.fn((table: string) => {
        if (table === 'staff') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { id: AUTH_USER.id } }),
              }),
            }),
            upsert: async () => ({ data: null, error: null }),
          }
        }

        if (table === 'customers') {
          return {
            select: () => ({
              eq: (col: string, val: string) => ({
                maybeSingle: async () => ({
                  data:
                    customers.find(
                      (c) => c[col as keyof typeof c] === val,
                    ) ?? null,
                  error: null,
                }),
              }),
            }),
            insert: (payload: Record<string, unknown>) => ({
              select: () => ({
                single: async () => {
                  const row = {
                    id: nextId('cccccccc'),
                    name: String(payload.name),
                    phone: (payload.phone as string | null) ?? null,
                    phone_normalized:
                      (payload.phone_normalized as string | null) ?? null,
                    email: null,
                    identity_key: String(payload.identity_key),
                    created_by: (payload.created_by as string | null) ?? null,
                  }
                  customers.push(row)
                  return { data: row, error: null }
                },
              }),
            }),
          }
        }

        if (table === 'store_credit_accounts') {
          return {
            select: () => ({
              eq: (col: string, val: string) => ({
                maybeSingle: async () => ({
                  data:
                    accounts.find(
                      (a) => a[col as keyof StoreCreditAccount] === val,
                    ) ?? null,
                  error: null,
                }),
              }),
            }),
            insert: (payload: Record<string, unknown>) => ({
              select: () => ({
                single: async () => {
                  const now = '2026-11-30T20:00:00Z'
                  const row: StoreCreditAccount = {
                    id: nextId('aaaaaaaa'),
                    customer_id: String(payload.customer_id),
                    balance_cents: Number(payload.balance_cents ?? 0),
                    currency: 'CAD',
                    version: 0,
                    status: payload.status as StoreCreditAccount['status'],
                    notes: (payload.notes as string | null) ?? null,
                    external_sheet_workbook_id:
                      (payload.external_sheet_workbook_id as string | null) ??
                      null,
                    external_sheet_row_id:
                      (payload.external_sheet_row_id as string | null) ?? null,
                    requested_at: now,
                    created_by: (payload.created_by as string | null) ?? null,
                    created_at: now,
                    updated_at: now,
                  }
                  accounts.push(row)
                  return { data: row, error: null }
                },
              }),
            }),
            update: (payload: Record<string, unknown>) => ({
              eq: async (_col: string, id: string) => {
                const idx = accounts.findIndex((a) => a.id === id)
                if (idx >= 0) {
                  accounts[idx] = { ...accounts[idx], ...payload }
                }
                return { data: accounts[idx] ?? null, error: null }
              },
            }),
          }
        }

        throw new Error(`Unexpected table: ${table}`)
      }),
      rpc: vi.fn(async (fnName: string, args: Record<string, unknown>) => {
        expect(fnName).toBe('record_store_credit_transaction')
        rpcCalls.push(args)
        const acc = accounts.find((a) => a.id === args.p_account_id)
        if (!acc) {
          return {
            data: null,
            error: { code: 'P0002', message: 'store_credit_account not found' },
          }
        }
        if (
          args.p_expected_version !== null &&
          args.p_expected_version !== undefined &&
          acc.version !== args.p_expected_version
        ) {
          return {
            data: null,
            error: { code: '40001', message: 'stale balance version' },
          }
        }
        const delta = Number(args.p_delta_cents)
        const nextBalance = acc.balance_cents + delta
        if (nextBalance < 0) {
          return {
            data: null,
            error: {
              code: '23514',
              message: 'insufficient store credit balance',
            },
          }
        }
        acc.balance_cents = nextBalance
        acc.version += 1
        if (
          nextBalance > 0 &&
          (acc.status === 'requested' ||
            acc.status === 'onboarding' ||
            acc.status === 'depleted')
        ) {
          acc.status = 'active'
        } else if (nextBalance === 0 && acc.status === 'active') {
          acc.status = 'depleted'
        }
        return {
          data: {
            id: nextId('tttttttt'),
            account_id: acc.id,
            type: args.p_type,
            delta_cents: delta,
            currency: 'CAD',
            balance_after_cents: acc.balance_cents,
            balance_version: acc.version,
            reason: args.p_reason,
            reference_note: args.p_reference_note ?? null,
            performed_by: AUTH_USER.id,
            occurred_at: '2026-11-30T20:00:00Z',
            created_at: '2026-11-30T20:00:00Z',
          },
          error: null,
        }
      }),
    } as unknown as SupabaseClient<Database>

    return { supabase, customers, accounts, rpcCalls }
  }

  it('creates new rows on first run, skips unchanged rows on second run, and adjusts changed balances idempotently', async () => {
    const { supabase, customers, accounts, rpcCalls } = createInMemorySupabase()

    const initialRows = [
      {
        customer_name: 'Mina Park',
        phone: '(416) 555-0199',
        balance_cents: 25000,
        status: 'active' as const,
        notes: '5-session pack',
        external_sheet_workbook_id: 'sheet-2026',
        external_sheet_row_id: 'sheet-2026:row_2',
      },
      {
        customer_name: 'Soojin Lee',
        phone: '647-555-0188',
        balance_cents: 0,
        status: 'requested' as const,
        notes: 'Requested pass',
        external_sheet_workbook_id: 'sheet-2026',
        external_sheet_row_id: 'sheet-2026:row_3',
      },
    ]

    // First import: creates both accounts and records 1 opening RPC tx
    const run1 = await importStoreCreditsBatchHandler(supabase, {
      rows: initialRows,
    })
    expect(run1).toEqual({ created: 2, updated: 0, skipped: 0, errors: [] })
    expect(customers).toHaveLength(2)
    expect(customers[0].identity_key).toMatch(/^[a-z0-9][a-z0-9_-]{2,63}$/)
    expect(customers[0].phone_normalized).toBe('+14165550199')
    expect(accounts[0].balance_cents).toBe(25000)
    expect(accounts[1].balance_cents).toBe(0)
    expect(rpcCalls).toHaveLength(1)
    expect(rpcCalls[0].p_type).toBe('import_opening')

    // Second import with identical data: idempotently skips both rows (0 new RPC calls)
    const run2 = await importStoreCreditsBatchHandler(supabase, {
      rows: initialRows,
    })
    expect(run2).toEqual({ created: 0, updated: 0, skipped: 2, errors: [] })
    expect(rpcCalls).toHaveLength(1)

    // Third import: Mina's balance increased by $50 CAD (matched by phone even without row ID)
    const run3 = await importStoreCreditsBatchHandler(supabase, {
      rows: [
        {
          customer_name: 'Mina Park',
          phone: '4165550199',
          balance_cents: 30000,
          status: 'active',
          notes: '5-session pack',
          external_sheet_workbook_id: 'sheet-2026',
          external_sheet_row_id: null,
        },
      ],
    })
    expect(run3).toEqual({ created: 0, updated: 1, skipped: 0, errors: [] })
    expect(accounts[0].balance_cents).toBe(30000)
    expect(accounts[0].version).toBe(2)
    expect(rpcCalls[1]).toMatchObject({
      p_account_id: accounts[0].id,
      p_type: 'adjustment',
      p_delta_cents: 5000,
      p_expected_version: 1,
    })
  })
})

describe('createStoreCreditAccountHandler', () => {
  it('creates customer with valid identity_key, deposits initial CAD via RPC, and creates linked store_credit task', async () => {
    const taskInserts: Array<Record<string, unknown>> = []
    const rpc = vi.fn().mockResolvedValue({
      data: {
        id: 'tx-init',
        account_id: ACCOUNT_ID,
        type: 'credit_add',
        delta_cents: 10000,
        currency: 'CAD',
        balance_after_cents: 10000,
        balance_version: 1,
        reason: 'Initial CAD store credit deposit',
        reference_note: 'VIP setup',
        performed_by: AUTH_USER.id,
        occurred_at: '2026-11-30T20:00:00Z',
        created_at: '2026-11-30T20:00:00Z',
      },
      error: null,
    })

    const supabase = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: AUTH_USER } }),
      },
      from: vi.fn((table: string) => {
        if (table === 'staff') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { id: AUTH_USER.id } }),
              }),
            }),
          }
        }
        if (table === 'customers') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
            insert: (payload: Record<string, unknown>) => ({
              select: () => ({
                single: async () => ({
                  data: {
                    id: CUSTOMER_ID,
                    name: payload.name,
                    phone: payload.phone,
                    phone_normalized: payload.phone_normalized,
                    email: null,
                    identity_key: payload.identity_key,
                  },
                  error: null,
                }),
              }),
            }),
          }
        }
        if (table === 'store_credit_accounts') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
            insert: (payload: Record<string, unknown>) => ({
              select: () => ({
                single: async () => ({
                  data: {
                    id: ACCOUNT_ID,
                    customer_id: payload.customer_id,
                    balance_cents: 0,
                    currency: 'CAD',
                    version: 0,
                    status: payload.status,
                    notes: payload.notes,
                    external_sheet_workbook_id: null,
                    external_sheet_row_id: null,
                    requested_at: '2026-11-30T20:00:00Z',
                    created_by: AUTH_USER.id,
                    created_at: '2026-11-30T20:00:00Z',
                    updated_at: '2026-11-30T20:00:00Z',
                  },
                  error: null,
                }),
              }),
            }),
          }
        }
        if (table === 'tasks') {
          return {
            insert: (payload: Record<string, unknown>) => {
              taskInserts.push(payload)
              return {
                select: () => ({
                  single: async () => ({
                    data: { id: 'task-created-1' },
                    error: null,
                  }),
                }),
              }
            },
          }
        }
        throw new Error(`Unexpected table: ${table}`)
      }),
      rpc,
    } as unknown as SupabaseClient<Database>

    const result = await createStoreCreditAccountHandler(supabase, {
      customer_name: 'Jisoo Han',
      customer_phone: '(416) 555-0177',
      status: 'requested',
      initial_balance_cents: 10000,
      notes: 'VIP setup',
      external_sheet_workbook_id: null,
      external_sheet_row_id: null,
      create_task: true,
    })

    expect(result.account.balance_cents).toBe(10000)
    expect(result.account.version).toBe(1)
    expect(result.account.status).toBe('active')
    expect(result.account.customer?.identity_key).toMatch(
      /^[a-z0-9][a-z0-9_-]{2,63}$/,
    )
    expect(result.taskId).toBe('task-created-1')
    expect(taskInserts[0]).toMatchObject({
      request_type: 'store_credit',
      source: 'store_credit',
      customer_id: CUSTOMER_ID,
      client_name: 'Jisoo Han',
    })
    expect(rpc).toHaveBeenCalledWith(
      'record_store_credit_transaction',
      expect.objectContaining({
        p_account_id: ACCOUNT_ID,
        p_type: 'credit_add',
        p_delta_cents: 10000,
        p_expected_version: 0,
      }),
    )
  })
})
