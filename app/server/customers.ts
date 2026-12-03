import { createServerFn } from '@tanstack/react-start'
import { zodValidator } from '@tanstack/zod-adapter'
import { getRequest } from '@tanstack/react-start/server'
import { z } from 'zod'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseServerClient } from '~/lib/supabase.server'
import { createCustomerSchema, updateCustomerSchema } from '~/lib/schemas'
import { normalizePhone, generateCustomerIdentityKey } from '~/lib/phone'
import type {
  CallRecord,
  Customer,
  Database,
  StoreCreditAccount,
  StoreCreditTransaction,
  Task,
} from '~/lib/database.types'
import type { StoreCreditStatus } from '~/lib/constants'

export interface CustomerSummary extends Customer {
  open_tasks_count: number
  total_tasks_count: number
  total_calls_count: number
  credit_balance_cents: number
  credit_status: StoreCreditStatus | null
}

export type CustomerTaskItem = Task & {
  staff?: { display_name: string } | null
}

export type CustomerCreditTransaction = StoreCreditTransaction & {
  staff?: { display_name: string } | null
}

export interface CustomerDetail {
  customer: Customer
  tasks: CustomerTaskItem[]
  calls: CallRecord[]
  creditAccount: StoreCreditAccount | null
  creditTransactions: CustomerCreditTransaction[]
}

const customerIdSchema = z.object({
  customerId: z.string().uuid(),
})

const deleteCustomerSchema = z.object({
  id: z.string().uuid(),
})

/**
 * Deduplicates and trims customer tags while preserving insertion order.
 */
export function sanitizeTags(tags: string[] | undefined): string[] {
  if (!tags || tags.length === 0) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of tags) {
    const cleaned = raw.trim()
    if (!cleaned) continue
    const key = cleaned.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(cleaned)
  }
  return result
}

/**
 * Pure aggregation helper for combining customers with their tasks, calls, and CAD credits.
 */
export function aggregateCustomerSummaries(
  customers: Customer[],
  tasks: Array<{ customer_id: string | null; status: string }>,
  calls: Array<{ customer_id: string | null }>,
  creditAccounts: Array<{
    customer_id: string
    balance_cents: number
    status: StoreCreditStatus
  }>,
): CustomerSummary[] {
  const openTasksByCustomer = new Map<string, number>()
  const totalTasksByCustomer = new Map<string, number>()
  for (const task of tasks) {
    if (!task.customer_id) continue
    totalTasksByCustomer.set(
      task.customer_id,
      (totalTasksByCustomer.get(task.customer_id) ?? 0) + 1,
    )
    if (task.status !== 'done') {
      openTasksByCustomer.set(
        task.customer_id,
        (openTasksByCustomer.get(task.customer_id) ?? 0) + 1,
      )
    }
  }

  const callsByCustomer = new Map<string, number>()
  for (const call of calls) {
    if (!call.customer_id) continue
    callsByCustomer.set(
      call.customer_id,
      (callsByCustomer.get(call.customer_id) ?? 0) + 1,
    )
  }

  const creditByCustomer = new Map<
    string,
    { balance_cents: number; status: StoreCreditStatus }
  >()
  for (const account of creditAccounts) {
    creditByCustomer.set(account.customer_id, {
      balance_cents: account.balance_cents,
      status: account.status,
    })
  }

  return customers.map((customer) => {
    const credit = creditByCustomer.get(customer.id)
    return {
      ...customer,
      open_tasks_count: openTasksByCustomer.get(customer.id) ?? 0,
      total_tasks_count: totalTasksByCustomer.get(customer.id) ?? 0,
      total_calls_count: callsByCustomer.get(customer.id) ?? 0,
      credit_balance_cents: credit?.balance_cents ?? 0,
      credit_status: credit?.status ?? null,
    }
  })
}

async function ensureStaffRecord(
  supabase: SupabaseClient<Database>,
  user: { id: string; email?: string; user_metadata?: { display_name?: string } },
) {
  const { data: existing } = await supabase
    .from('staff')
    .select('id')
    .eq('id', user.id)
    .single()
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

/**
 * Finds an existing customer by normalized phone or creates a new CRM record.
 * Returns null if the phone number cannot be normalized (e.g., fewer than 7 digits).
 */
export async function findOrCreateCustomerByPhone(
  supabase: SupabaseClient<Database>,
  params: {
    name: string
    phone: string
    createdBy?: string | null
  },
): Promise<string | null> {
  const phoneNormalized = normalizePhone(params.phone)
  if (!phoneNormalized) return null

  const { data: existing } = await supabase
    .from('customers')
    .select('id')
    .eq('phone_normalized', phoneNormalized)
    .maybeSingle()

  if (existing?.id) {
    return existing.id
  }

  const trimmedName = params.name.trim() || params.phone.trim()
  const { data: created, error } = await supabase
    .from('customers')
    .insert({
      name: trimmedName,
      phone: params.phone.trim(),
      phone_normalized: phoneNormalized,
      identity_key: generateCustomerIdentityKey(trimmedName),
      created_by: params.createdBy ?? null,
    })
    .select('id')
    .single()

  if (created?.id) {
    return created.id
  }

  // Handle race condition on unique phone_normalized index
  if (error?.code === '23505') {
    const { data: retried } = await supabase
      .from('customers')
      .select('id')
      .eq('phone_normalized', phoneNormalized)
      .maybeSingle()
    return retried?.id ?? null
  }

  return null
}

/**
 * Finds an existing CRM customer by normalized phone first, then by case-insensitive
 * email address. Gently backfills missing email/phone on matched customers.
 * Only creates a new customer when `allowCreate` is true (default true) and at least
 * a phone or email is available.
 */
export async function findOrCreateCustomerByPhoneOrEmail(
  supabase: SupabaseClient<Database>,
  params: {
    name: string
    phone?: string | null
    email?: string | null
    createdBy?: string | null
    allowCreate?: boolean
  },
): Promise<string | null> {
  const allowCreate = params.allowCreate ?? true
  const rawPhone = params.phone?.trim() || null
  const phoneNormalized = rawPhone ? normalizePhone(rawPhone) : null
  const normalizedEmail = params.email?.trim().toLowerCase() || null

  // 1. Match by normalized phone (canonical CRM key)
  if (phoneNormalized) {
    const { data: byPhone } = await supabase
      .from('customers')
      .select('id, email')
      .eq('phone_normalized', phoneNormalized)
      .maybeSingle()

    if (byPhone?.id) {
      if (normalizedEmail && !byPhone.email) {
        await supabase
          .from('customers')
          .update({ email: normalizedEmail })
          .eq('id', byPhone.id)
      }
      return byPhone.id
    }
  }

  // 2. Match by case-insensitive email
  if (normalizedEmail) {
    const { data: byEmail } = await supabase
      .from('customers')
      .select('id, phone, phone_normalized')
      .ilike('email', normalizedEmail)
      .limit(1)
      .maybeSingle()

    if (byEmail?.id) {
      if (phoneNormalized && !byEmail.phone_normalized) {
        await supabase
          .from('customers')
          .update({ phone: rawPhone, phone_normalized: phoneNormalized })
          .eq('id', byEmail.id)
      }
      return byEmail.id
    }
  }

  if (!allowCreate || (!phoneNormalized && !normalizedEmail)) {
    return null
  }

  const trimmedName =
    params.name.trim() || rawPhone || normalizedEmail || 'Email Customer'
  const { data: created, error } = await supabase
    .from('customers')
    .insert({
      name: trimmedName,
      phone: rawPhone,
      phone_normalized: phoneNormalized,
      email: normalizedEmail,
      identity_key: generateCustomerIdentityKey(trimmedName),
      created_by: params.createdBy ?? null,
    })
    .select('id')
    .single()

  if (created?.id) {
    return created.id
  }

  // Handle race condition on unique phone_normalized index
  if (error?.code === '23505' && phoneNormalized) {
    const { data: retried } = await supabase
      .from('customers')
      .select('id')
      .eq('phone_normalized', phoneNormalized)
      .maybeSingle()
    return retried?.id ?? null
  }

  return null
}

// Fetch all customers with aggregated open tasks, calls, and CAD store credit balance
export const fetchCustomers = createServerFn({ method: 'GET' }).handler(
  async (): Promise<CustomerSummary[]> => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) throw new Error('Unauthorized')

    const [customersRes, tasksRes, callsRes, creditsRes] = await Promise.all([
      supabase
        .from('customers')
        .select(
          'id, identity_key, name, phone, phone_normalized, email, notes, tags, created_by, created_at, updated_at',
        )
        .order('updated_at', { ascending: false }),
      supabase
        .from('tasks')
        .select('customer_id, status')
        .not('customer_id', 'is', null),
      supabase
        .from('call_records')
        .select('customer_id')
        .not('customer_id', 'is', null),
      supabase
        .from('store_credit_accounts')
        .select('customer_id, balance_cents, status'),
    ])

    if (customersRes.error) throw new Error(customersRes.error.message)
    if (tasksRes.error) throw new Error(tasksRes.error.message)
    if (callsRes.error) throw new Error(callsRes.error.message)
    if (creditsRes.error) throw new Error(creditsRes.error.message)

    return aggregateCustomerSummaries(
      customersRes.data ?? [],
      tasksRes.data ?? [],
      callsRes.data ?? [],
      creditsRes.data ?? [],
    )
  },
)

// Fetch 360-degree Customer Detail with linked tasks, AI calls, and CAD credit ledger
export const fetchCustomerDetail = createServerFn({ method: 'GET' })
  .inputValidator(zodValidator(customerIdSchema))
  .handler(async ({ data }): Promise<CustomerDetail | null> => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) throw new Error('Unauthorized')

    const { data: customer, error: customerError } = await supabase
      .from('customers')
      .select(
        'id, identity_key, name, phone, phone_normalized, email, notes, tags, created_by, created_at, updated_at',
      )
      .eq('id', data.customerId)
      .maybeSingle()

    if (customerError) throw new Error(customerError.message)
    if (!customer) return null

    const [tasksRes, callsRes, creditAccountRes] = await Promise.all([
      supabase
        .from('tasks')
        .select(
          'id, client_name, phone, service, preferred_datetime, notes, summary, request_type, source, customer_id, call_record_id, status, created_by, last_updated_by, created_at, updated_at, screenshot_url, staff!tasks_last_updated_by_fkey(display_name)',
        )
        .eq('customer_id', data.customerId)
        .order('created_at', { ascending: false }),
      supabase
        .from('call_records')
        .select(
          'id, external_call_id, direction, caller_phone, caller_name, customer_id, duration_seconds, recorded_at, audio_storage_path, audio_url, transcript, summary, extracted_data, a2ui_messages, processing_status, error_message, task_id, created_by, created_at, updated_at',
        )
        .eq('customer_id', data.customerId)
        .order('recorded_at', { ascending: false }),
      supabase
        .from('store_credit_accounts')
        .select(
          'id, customer_id, balance_cents, currency, version, status, notes, external_sheet_workbook_id, external_sheet_row_id, requested_at, created_by, created_at, updated_at',
        )
        .eq('customer_id', data.customerId)
        .maybeSingle(),
    ])

    if (tasksRes.error) throw new Error(tasksRes.error.message)
    if (callsRes.error) throw new Error(callsRes.error.message)
    if (creditAccountRes.error) throw new Error(creditAccountRes.error.message)

    let creditTransactions: CustomerCreditTransaction[] = []
    if (creditAccountRes.data) {
      const txRes = await supabase
        .from('store_credit_transactions')
        .select(
          'id, account_id, type, delta_cents, currency, balance_after_cents, balance_version, reason, reference_note, performed_by, occurred_at, created_at, staff!store_credit_transactions_performed_by_fkey(display_name)',
        )
        .eq('account_id', creditAccountRes.data.id)
        .order('occurred_at', { ascending: false })
        .limit(50)

      if (txRes.error) throw new Error(txRes.error.message)
      creditTransactions = (txRes.data ?? []) as CustomerCreditTransaction[]
    }

    return {
      customer,
      tasks: (tasksRes.data ?? []) as CustomerTaskItem[],
      calls: callsRes.data ?? [],
      creditAccount: creditAccountRes.data ?? null,
      creditTransactions,
    }
  })

// Create a new CRM customer with normalized phone and wallet-generator identity_key
export const createCustomer = createServerFn({ method: 'POST' })
  .inputValidator(zodValidator(createCustomerSchema))
  .handler(async ({ data }): Promise<Customer> => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) throw new Error('Unauthorized')

    await ensureStaffRecord(supabase, user)

    const phone = data.phone?.trim() || null
    const phoneNormalized = normalizePhone(phone)

    if (phoneNormalized) {
      const { data: existing } = await supabase
        .from('customers')
        .select('id, name')
        .eq('phone_normalized', phoneNormalized)
        .maybeSingle()
      if (existing) {
        throw new Error(
          `A customer with this phone number already exists (${existing.name}).`,
        )
      }
    }

    const { data: created, error } = await supabase
      .from('customers')
      .insert({
        name: data.name,
        phone,
        phone_normalized: phoneNormalized,
        email: data.email?.trim() || null,
        notes: data.notes?.trim() || null,
        tags: sanitizeTags(data.tags),
        identity_key: generateCustomerIdentityKey(data.name),
        created_by: user.id,
      })
      .select(
        'id, identity_key, name, phone, phone_normalized, email, notes, tags, created_by, created_at, updated_at',
      )
      .single()

    if (error) throw new Error(error.message)
    return created
  })

// Update customer profile (identity_key is immutable and never updated)
export const updateCustomer = createServerFn({ method: 'POST' })
  .inputValidator(zodValidator(updateCustomerSchema))
  .handler(async ({ data }): Promise<Customer> => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) throw new Error('Unauthorized')

    const { id, ...fields } = data
    const updates: Database['public']['Tables']['customers']['Update'] = {}

    if (fields.name !== undefined) {
      updates.name = fields.name
    }
    if (fields.phone !== undefined) {
      const phone = fields.phone?.trim() || null
      const phoneNormalized = normalizePhone(phone)
      if (phoneNormalized) {
        const { data: conflict } = await supabase
          .from('customers')
          .select('id, name')
          .eq('phone_normalized', phoneNormalized)
          .neq('id', id)
          .maybeSingle()
        if (conflict) {
          throw new Error(
            `Another customer already uses this phone number (${conflict.name}).`,
          )
        }
      }
      updates.phone = phone
      updates.phone_normalized = phoneNormalized
    }
    if (fields.email !== undefined) {
      updates.email = fields.email?.trim() || null
    }
    if (fields.notes !== undefined) {
      updates.notes = fields.notes?.trim() || null
    }
    if (fields.tags !== undefined) {
      updates.tags = sanitizeTags(fields.tags)
    }

    const { data: updated, error } = await supabase
      .from('customers')
      .update(updates)
      .eq('id', id)
      .select(
        'id, identity_key, name, phone, phone_normalized, email, notes, tags, created_by, created_at, updated_at',
      )
      .single()

    if (error) throw new Error(error.message)
    return updated
  })

// Delete a customer by ID
export const deleteCustomer = createServerFn({ method: 'POST' })
  .inputValidator(zodValidator(deleteCustomerSchema))
  .handler(async ({ data }): Promise<{ success: true }> => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) throw new Error('Unauthorized')

    const { error } = await supabase.from('customers').delete().eq('id', data.id)
    if (error) throw new Error(error.message)
    return { success: true }
  })
