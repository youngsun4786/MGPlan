import { createServerFn } from '@tanstack/react-start'
import { zodValidator } from '@tanstack/zod-adapter'
import { getRequest } from '@tanstack/react-start/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { getSupabaseServerClient } from '~/lib/supabase.server'
import type {
  Database,
  StoreCreditAccount,
  StoreCreditTransaction,
} from '~/lib/database.types'
import type { StoreCreditStatus } from '~/lib/constants'
import { formatCad } from '~/lib/currency'
import { generateCustomerIdentityKey, normalizePhone } from '~/lib/phone'
import {
  createStoreCreditAccountSchema,
  recordStoreCreditTxSchema,
  sheetImportBatchSchema,
  updateStoreCreditStatusSchema,
  type RecordStoreCreditTxInput,
  type SheetImportRowInput,
} from '~/lib/schemas'

export interface StoreCreditCustomerSummary {
  id: string
  name: string
  phone: string | null
  phone_normalized: string | null
  email: string | null
  identity_key: string
}

export interface StoreCreditAccountWithCustomer extends StoreCreditAccount {
  customer: StoreCreditCustomerSummary | null
}

export interface StoreCreditsKpiStats {
  totalBalanceCents: number
  requestedCount: number
  activeCount: number
  totalAccounts: number
}

export interface StoreCreditsAccountsResponse {
  accounts: StoreCreditAccountWithCustomer[]
  kpis: StoreCreditsKpiStats
}

export interface StoreCreditTransactionWithStaff extends StoreCreditTransaction {
  staff: { display_name: string } | null
}

export interface BatchImportError {
  rowIndex: number
  customerName: string
  message: string
}

export interface BatchImportResult {
  created: number
  updated: number
  skipped: number
  errors: BatchImportError[]
}

const createStoreCreditAccountInputSchema = createStoreCreditAccountSchema.extend({
  create_task: z.boolean().optional().default(true),
})

export type CreateStoreCreditAccountServerInput = z.infer<
  typeof createStoreCreditAccountInputSchema
>

const fetchTransactionsInputSchema = z.object({
  account_id: z.string().uuid(),
})

type AuthenticatedUser = {
  id: string
  email?: string
  user_metadata?: { display_name?: string }
}

type CreditsSupabaseClient = SupabaseClient<Database>

async function requireAuthenticatedUser(
  supabase: CreditsSupabaseClient,
): Promise<AuthenticatedUser> {
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    throw new Error('Unauthorized')
  }
  return user
}

async function ensureStaffRecord(
  supabase: CreditsSupabaseClient,
  user: AuthenticatedUser,
): Promise<void> {
  const { data: existing } = await supabase
    .from('staff')
    .select('id')
    .eq('id', user.id)
    .maybeSingle()

  if (!existing) {
    const displayName =
      user.user_metadata?.display_name || user.email?.split('@')[0] || 'User'
    await supabase.from('staff').upsert({
      id: user.id,
      email: user.email ?? '',
      display_name: displayName,
    })
  }
}

export function mapCreditRpcError(error: {
  code?: string
  message: string
}): Error {
  const msg = error.message ?? ''
  if (error.code === '23514' || /insufficient store credit balance/i.test(msg)) {
    return new Error(
      'Insufficient store credit balance. Redemption cannot exceed the available CAD balance.',
    )
  }
  if (error.code === '40001' || /stale balance version/i.test(msg)) {
    return new Error(
      'This balance was updated by another staff member. Refresh and try again.',
    )
  }
  if (error.code === 'P0002' || /store_credit_account not found/i.test(msg)) {
    return new Error('Store credit account not found.')
  }
  if (error.code === '22023' || /delta_cents cannot be zero/i.test(msg)) {
    return new Error('Transaction amount must be non-zero.')
  }
  return new Error(msg || 'Failed to record store credit transaction.')
}

function normalizeRelationOne<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  if (Array.isArray(value)) return value[0] ?? null
  return value
}

export function computeStoreCreditsKpis(
  accounts: Pick<StoreCreditAccount, 'balance_cents' | 'status'>[],
): StoreCreditsKpiStats {
  let totalBalanceCents = 0
  let requestedCount = 0
  let activeCount = 0

  for (const acc of accounts) {
    totalBalanceCents += acc.balance_cents
    if (acc.status === 'requested') requestedCount++
    if (acc.status === 'active') activeCount++
  }

  return {
    totalBalanceCents,
    requestedCount,
    activeCount,
    totalAccounts: accounts.length,
  }
}

export async function fetchStoreCreditAccountsHandler(
  supabase: CreditsSupabaseClient,
): Promise<StoreCreditsAccountsResponse> {
  await requireAuthenticatedUser(supabase)

  const { data, error } = await supabase
    .from('store_credit_accounts')
    .select(
      'id, customer_id, balance_cents, currency, version, status, notes, external_sheet_workbook_id, external_sheet_row_id, requested_at, created_by, created_at, updated_at, customers(id, name, phone, phone_normalized, email, identity_key)',
    )
    .order('updated_at', { ascending: false })

  if (error) {
    throw new Error(error.message)
  }

  const accounts: StoreCreditAccountWithCustomer[] = (data ?? []).map((row) => {
    const { customers, ...accountFields } = row as StoreCreditAccount & {
      customers?: StoreCreditCustomerSummary | StoreCreditCustomerSummary[] | null
    }
    return {
      ...accountFields,
      customer: normalizeRelationOne(customers),
    }
  })

  return {
    accounts,
    kpis: computeStoreCreditsKpis(accounts),
  }
}

export async function fetchCustomersForCreditPickerHandler(
  supabase: CreditsSupabaseClient,
): Promise<StoreCreditCustomerSummary[]> {
  await requireAuthenticatedUser(supabase)

  const { data, error } = await supabase
    .from('customers')
    .select('id, name, phone, phone_normalized, email, identity_key')
    .order('name', { ascending: true })
    .limit(500)

  if (error) {
    throw new Error(error.message)
  }

  return (data ?? []) as StoreCreditCustomerSummary[]
}

export async function fetchStoreCreditTransactionsHandler(
  supabase: CreditsSupabaseClient,
  data: { account_id: string },
): Promise<StoreCreditTransactionWithStaff[]> {
  await requireAuthenticatedUser(supabase)

  const { data: rows, error } = await supabase
    .from('store_credit_transactions')
    .select(
      'id, account_id, type, delta_cents, currency, balance_after_cents, balance_version, reason, reference_note, performed_by, occurred_at, created_at, staff!store_credit_transactions_performed_by_fkey(display_name)',
    )
    .eq('account_id', data.account_id)
    .order('occurred_at', { ascending: false })
    .order('balance_version', { ascending: false })

  if (error) {
    throw new Error(error.message)
  }

  return (rows ?? []).map((row) => {
    const { staff, ...txFields } = row as StoreCreditTransaction & {
      staff?: { display_name: string } | { display_name: string }[] | null
    }
    return {
      ...txFields,
      staff: normalizeRelationOne(staff),
    }
  })
}

export async function createStoreCreditAccountHandler(
  supabase: CreditsSupabaseClient,
  data: CreateStoreCreditAccountServerInput,
): Promise<{ account: StoreCreditAccountWithCustomer; taskId: string | null }> {
  const user = await requireAuthenticatedUser(supabase)
  await ensureStaffRecord(supabase, user)

  let customer: StoreCreditCustomerSummary | null = null

  if (data.customer_id) {
    const { data: existingCustomer, error: customerErr } = await supabase
      .from('customers')
      .select('id, name, phone, phone_normalized, email, identity_key')
      .eq('id', data.customer_id)
      .maybeSingle()

    if (customerErr) throw new Error(customerErr.message)
    if (!existingCustomer) {
      throw new Error('Selected customer was not found.')
    }
    customer = existingCustomer as StoreCreditCustomerSummary
  } else {
    const name = data.customer_name?.trim()
    if (!name) {
      throw new Error(
        'Customer name is required when not selecting an existing customer.',
      )
    }

    const phoneRaw = data.customer_phone?.trim() || null
    const phoneNormalized = normalizePhone(phoneRaw)

    if (phoneNormalized) {
      const { data: matchedCustomer, error: lookupErr } = await supabase
        .from('customers')
        .select('id, name, phone, phone_normalized, email, identity_key')
        .eq('phone_normalized', phoneNormalized)
        .maybeSingle()

      if (lookupErr) throw new Error(lookupErr.message)
      if (matchedCustomer) {
        customer = matchedCustomer as StoreCreditCustomerSummary
      }
    }

    if (!customer) {
      const identityKey = generateCustomerIdentityKey(name)
      const { data: createdCustomer, error: createCustomerErr } = await supabase
        .from('customers')
        .insert({
          name,
          phone: phoneRaw,
          phone_normalized: phoneNormalized,
          identity_key: identityKey,
          created_by: user.id,
        })
        .select('id, name, phone, phone_normalized, email, identity_key')
        .single()

      if (createCustomerErr) throw new Error(createCustomerErr.message)
      customer = createdCustomer as StoreCreditCustomerSummary
    }
  }

  // Ensure customer does not already have a store credit account
  const { data: existingAccount, error: existingAccErr } = await supabase
    .from('store_credit_accounts')
    .select('id')
    .eq('customer_id', customer.id)
    .maybeSingle()

  if (existingAccErr) throw new Error(existingAccErr.message)
  if (existingAccount) {
    throw new Error(
      `${customer.name} already has a store credit account. Add or adjust credits on their existing account instead.`,
    )
  }

  const { data: createdAccount, error: createAccErr } = await supabase
    .from('store_credit_accounts')
    .insert({
      customer_id: customer.id,
      balance_cents: 0,
      currency: 'CAD',
      status: data.status,
      notes: data.notes ?? null,
      external_sheet_workbook_id: data.external_sheet_workbook_id ?? null,
      external_sheet_row_id: data.external_sheet_row_id ?? null,
      created_by: user.id,
    })
    .select('*')
    .single()

  if (createAccErr) throw new Error(createAccErr.message)

  let finalAccount = createdAccount as StoreCreditAccount

  if (data.initial_balance_cents > 0) {
    const { data: tx, error: rpcError } = await supabase.rpc(
      'record_store_credit_transaction',
      {
        p_account_id: finalAccount.id,
        p_type: 'credit_add',
        p_delta_cents: data.initial_balance_cents,
        p_reason: 'Initial CAD store credit deposit',
        p_reference_note: data.notes ?? null,
        p_performed_by: user.id,
        p_expected_version: 0,
      },
    )

    if (rpcError) {
      throw mapCreditRpcError(rpcError)
    }

    const nextStatus: StoreCreditStatus =
      finalAccount.status === 'requested' ||
      finalAccount.status === 'onboarding' ||
      finalAccount.status === 'depleted'
        ? 'active'
        : finalAccount.status

    finalAccount = {
      ...finalAccount,
      balance_cents: tx.balance_after_cents,
      version: tx.balance_version,
      status: nextStatus,
    }
  }

  let taskId: string | null = null
  if (data.status === 'requested' && data.create_task !== false) {
    const summaryText =
      data.initial_balance_cents > 0
        ? `Store credit setup requested with ${formatCad(data.initial_balance_cents, { showCode: true })} opening deposit`
        : 'Customer requested CAD store credit setup'

    const { data: taskRow, error: taskErr } = await supabase
      .from('tasks')
      .insert({
        client_name: customer.name,
        phone: customer.phone || data.customer_phone?.trim() || 'Not provided',
        service: 'Store Credit Setup',
        notes: data.notes ?? 'Follow up to complete CAD store credit onboarding.',
        summary: summaryText,
        request_type: 'store_credit',
        source: 'store_credit',
        customer_id: customer.id,
        status: 'open',
        created_by: user.id,
        last_updated_by: user.id,
      })
      .select('id')
      .single()

    if (!taskErr && taskRow) {
      taskId = taskRow.id
    }
  }

  return {
    account: {
      ...finalAccount,
      customer,
    },
    taskId,
  }
}

export async function recordStoreCreditTransactionHandler(
  supabase: CreditsSupabaseClient,
  data: RecordStoreCreditTxInput,
): Promise<StoreCreditTransaction> {
  const user = await requireAuthenticatedUser(supabase)
  await ensureStaffRecord(supabase, user)

  if (
    (data.type === 'credit_add' || data.type === 'import_opening') &&
    data.delta_cents <= 0
  ) {
    throw new Error('Credit addition amount must be positive.')
  }

  if (data.type === 'credit_redeem' && data.delta_cents >= 0) {
    throw new Error('Redemption delta must be negative.')
  }

  const { data: tx, error } = await supabase.rpc(
    'record_store_credit_transaction',
    {
      p_account_id: data.account_id,
      p_type: data.type,
      p_delta_cents: data.delta_cents,
      p_reason: data.reason,
      p_reference_note: data.reference_note ?? null,
      p_performed_by: user.id,
      p_expected_version: data.expected_version ?? null,
    },
  )

  if (error) {
    throw mapCreditRpcError(error)
  }

  return tx as StoreCreditTransaction
}

export async function updateStoreCreditStatusHandler(
  supabase: CreditsSupabaseClient,
  data: z.infer<typeof updateStoreCreditStatusSchema>,
): Promise<StoreCreditAccount> {
  await requireAuthenticatedUser(supabase)

  const updatePayload: { status: StoreCreditStatus; notes?: string | null } = {
    status: data.status,
  }
  if (data.notes !== undefined) {
    updatePayload.notes = data.notes
  }

  const { data: updated, error } = await supabase
    .from('store_credit_accounts')
    .update(updatePayload)
    .eq('id', data.account_id)
    .select('*')
    .single()

  if (error) {
    throw new Error(error.message)
  }

  return updated as StoreCreditAccount
}

export async function importStoreCreditsBatchHandler(
  supabase: CreditsSupabaseClient,
  data: { rows: SheetImportRowInput[] },
): Promise<BatchImportResult> {
  const user = await requireAuthenticatedUser(supabase)
  await ensureStaffRecord(supabase, user)

  let created = 0
  let updated = 0
  let skipped = 0
  const errors: BatchImportError[] = []

  for (let i = 0; i < data.rows.length; i++) {
    const row = data.rows[i]
    const rowIndex = i + 1

    try {
      const phoneRaw = row.phone?.trim() || null
      const phoneNormalized = normalizePhone(phoneRaw)
      const externalRowId = row.external_sheet_row_id?.trim() || null
      const externalWorkbookId = row.external_sheet_workbook_id?.trim() || null
      const notes = row.notes?.trim() || null

      let existingAccount: StoreCreditAccount | null = null
      let matchedCustomer: StoreCreditCustomerSummary | null = null

      // 1. Primary idempotent match by external_sheet_row_id
      if (externalRowId) {
        const { data: byRowId, error: byRowIdErr } = await supabase
          .from('store_credit_accounts')
          .select('*')
          .eq('external_sheet_row_id', externalRowId)
          .maybeSingle()

        if (byRowIdErr) throw new Error(byRowIdErr.message)
        if (byRowId) {
          existingAccount = byRowId as StoreCreditAccount
        }
      }

      // 2. Fallback match by normalized phone -> customer -> store_credit_account
      if (!existingAccount && phoneNormalized) {
        const { data: customerByPhone, error: custLookupErr } = await supabase
          .from('customers')
          .select('id, name, phone, phone_normalized, email, identity_key')
          .eq('phone_normalized', phoneNormalized)
          .maybeSingle()

        if (custLookupErr) throw new Error(custLookupErr.message)

        if (customerByPhone) {
          matchedCustomer = customerByPhone as StoreCreditCustomerSummary
          const { data: byCustomer, error: byCustErr } = await supabase
            .from('store_credit_accounts')
            .select('*')
            .eq('customer_id', matchedCustomer.id)
            .maybeSingle()

          if (byCustErr) throw new Error(byCustErr.message)
          if (byCustomer) {
            existingAccount = byCustomer as StoreCreditAccount
          }
        }
      }

      if (existingAccount) {
        const diffCents = row.balance_cents - existingAccount.balance_cents
        const nextExternalRowId =
          externalRowId ?? existingAccount.external_sheet_row_id
        const nextWorkbookId =
          externalWorkbookId ?? existingAccount.external_sheet_workbook_id
        const nextNotes = notes !== null ? notes : existingAccount.notes
        const desiredStatus = row.status ?? existingAccount.status

        const metadataChanged =
          nextNotes !== existingAccount.notes ||
          nextExternalRowId !== existingAccount.external_sheet_row_id ||
          nextWorkbookId !== existingAccount.external_sheet_workbook_id ||
          desiredStatus !== existingAccount.status

        if (diffCents === 0 && !metadataChanged) {
          skipped++
          continue
        }

        let currentStatusAfterRpc = existingAccount.status
        if (diffCents !== 0) {
          const txType =
            existingAccount.version === 0 && diffCents > 0
              ? 'import_opening'
              : 'adjustment'
          const { error: rpcErr } = await supabase.rpc(
            'record_store_credit_transaction',
            {
              p_account_id: existingAccount.id,
              p_type: txType,
              p_delta_cents: diffCents,
              p_reason: 'Google Sheets / CSV migration sync',
              p_reference_note: externalRowId
                ? `Sheet row ${externalRowId}`
                : externalWorkbookId
                  ? `Workbook ${externalWorkbookId}`
                  : 'CSV/Sheet import update',
              p_performed_by: user.id,
              p_expected_version: existingAccount.version,
            },
          )

          if (rpcErr) {
            throw mapCreditRpcError(rpcErr)
          }

          if (
            row.balance_cents > 0 &&
            (existingAccount.status === 'requested' ||
              existingAccount.status === 'onboarding' ||
              existingAccount.status === 'depleted')
          ) {
            currentStatusAfterRpc = 'active'
          } else if (
            row.balance_cents === 0 &&
            existingAccount.status === 'active'
          ) {
            currentStatusAfterRpc = 'depleted'
          }
        }

        const needsMetaUpdate =
          nextNotes !== existingAccount.notes ||
          nextExternalRowId !== existingAccount.external_sheet_row_id ||
          nextWorkbookId !== existingAccount.external_sheet_workbook_id ||
          desiredStatus !== currentStatusAfterRpc

        if (needsMetaUpdate) {
          const { error: updateErr } = await supabase
            .from('store_credit_accounts')
            .update({
              notes: nextNotes,
              status: desiredStatus,
              external_sheet_row_id: nextExternalRowId,
              external_sheet_workbook_id: nextWorkbookId,
            })
            .eq('id', existingAccount.id)

          if (updateErr) throw new Error(updateErr.message)
        }

        updated++
        continue
      }

      // 3. Create new customer if not already found by phone
      if (!matchedCustomer) {
        const identityKey = generateCustomerIdentityKey(row.customer_name)
        const { data: newCustomer, error: newCustErr } = await supabase
          .from('customers')
          .insert({
            name: row.customer_name,
            phone: phoneRaw,
            phone_normalized: phoneNormalized,
            identity_key: identityKey,
            created_by: user.id,
          })
          .select('id, name, phone, phone_normalized, email, identity_key')
          .single()

        if (newCustErr) throw new Error(newCustErr.message)
        matchedCustomer = newCustomer as StoreCreditCustomerSummary
      }

      // 4. Create new store credit account (balance starts at 0, then opening tx via atomic RPC)
      const initialStatus: StoreCreditStatus =
        row.status ?? (row.balance_cents > 0 ? 'active' : 'requested')

      const { data: newAccount, error: newAccErr } = await supabase
        .from('store_credit_accounts')
        .insert({
          customer_id: matchedCustomer.id,
          balance_cents: 0,
          currency: 'CAD',
          status: initialStatus,
          notes,
          external_sheet_workbook_id: externalWorkbookId,
          external_sheet_row_id: externalRowId,
          created_by: user.id,
        })
        .select('*')
        .single()

      if (newAccErr) throw new Error(newAccErr.message)

      if (row.balance_cents > 0) {
        const { error: rpcErr } = await supabase.rpc(
          'record_store_credit_transaction',
          {
            p_account_id: (newAccount as StoreCreditAccount).id,
            p_type: 'import_opening',
            p_delta_cents: row.balance_cents,
            p_reason: 'Opening CAD balance imported from Google Sheets / CSV',
            p_reference_note: externalRowId
              ? `Sheet row ${externalRowId}`
              : externalWorkbookId
                ? `Workbook ${externalWorkbookId}`
                : 'CSV/Sheet migration',
            p_performed_by: user.id,
            p_expected_version: 0,
          },
        )

        if (rpcErr) {
          throw mapCreditRpcError(rpcErr)
        }

        // Preserve explicit non-active status (e.g. paused) if specified
        if (initialStatus === 'paused') {
          await supabase
            .from('store_credit_accounts')
            .update({ status: 'paused' })
            .eq('id', (newAccount as StoreCreditAccount).id)
        }
      }

      created++
    } catch (err) {
      errors.push({
        rowIndex,
        customerName: row.customer_name,
        message: err instanceof Error ? err.message : 'Unknown import error',
      })
    }
  }

  return { created, updated, skipped, errors }
}

// ============================================================================
// TanStack Start Server Functions
// ============================================================================

export const fetchStoreCreditAccounts = createServerFn({ method: 'GET' }).handler(
  async () => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)
    return fetchStoreCreditAccountsHandler(supabase)
  },
)

export const fetchCustomersForCreditPicker = createServerFn({
  method: 'GET',
}).handler(async () => {
  const request = getRequest()
  const supabase = getSupabaseServerClient(request.headers)
  return fetchCustomersForCreditPickerHandler(supabase)
})

export const fetchStoreCreditTransactions = createServerFn({ method: 'GET' })
  .inputValidator(zodValidator(fetchTransactionsInputSchema))
  .handler(async ({ data }) => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)
    return fetchStoreCreditTransactionsHandler(supabase, data)
  })

export const createStoreCreditAccount = createServerFn({ method: 'POST' })
  .inputValidator(zodValidator(createStoreCreditAccountInputSchema))
  .handler(async ({ data }) => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)
    return createStoreCreditAccountHandler(supabase, data)
  })

export const recordStoreCreditTransaction = createServerFn({ method: 'POST' })
  .inputValidator(zodValidator(recordStoreCreditTxSchema))
  .handler(async ({ data }) => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)
    return recordStoreCreditTransactionHandler(supabase, data)
  })

export const updateStoreCreditStatus = createServerFn({ method: 'POST' })
  .inputValidator(zodValidator(updateStoreCreditStatusSchema))
  .handler(async ({ data }) => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)
    return updateStoreCreditStatusHandler(supabase, data)
  })

export const importStoreCreditsBatch = createServerFn({ method: 'POST' })
  .inputValidator(zodValidator(sheetImportBatchSchema))
  .handler(async ({ data }) => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)
    return importStoreCreditsBatchHandler(supabase, data)
  })
