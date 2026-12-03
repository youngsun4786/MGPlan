import { createServerFn } from '@tanstack/react-start'
import { zodValidator } from '@tanstack/zod-adapter'
import { getRequest } from '@tanstack/react-start/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseServerClient } from '~/lib/supabase.server'
import {
  createTaskSchema,
  updateTaskSchema,
  updateTaskStatusSchema,
  deleteTaskSchema,
} from '~/lib/schemas'
import type { Database } from '~/lib/database.types'
import { findOrCreateCustomerByPhone } from '~/server/customers'

const TASK_SELECT_COLUMNS =
  'id, client_name, phone, service, preferred_datetime, notes, summary, request_type, source, customer_id, call_record_id, email_record_id, status, created_by, last_updated_by, created_at, updated_at, screenshot_url'

// Ensure staff record exists for the authenticated user (handles Dashboard-created users)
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

// Fetch all tasks ordered by created_at ASC (D-02: FIFO queue)
export const fetchTasks = createServerFn({ method: 'GET' }).handler(async () => {
  const request = getRequest()
  const supabase = getSupabaseServerClient(request.headers)

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { data, error } = await supabase
    .from('tasks')
    .select(
      `${TASK_SELECT_COLUMNS}, staff!tasks_last_updated_by_fkey(display_name), customer:customers!tasks_customer_id_fkey(id, name), email_record:email_records!tasks_email_record_id_fkey(id, sender_email, subject, category)`,
    )
    .order('created_at', { ascending: true })

  if (error) throw new Error(error.message)
  return data ?? []
})

// Create a new task (TASK-01) with automatic customer matching/linking by normalized phone
export const createTask = createServerFn({ method: 'POST' })
  .inputValidator(zodValidator(createTaskSchema))
  .handler(async ({ data }) => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) throw new Error('Unauthorized')

    await ensureStaffRecord(supabase, user)

    const resolvedCustomerId =
      data.customer_id ??
      (await findOrCreateCustomerByPhone(supabase, {
        name: data.client_name,
        phone: data.phone,
        createdBy: user.id,
      }))

    const { data: task, error } = await supabase
      .from('tasks')
      .insert({
        client_name: data.client_name,
        phone: data.phone,
        service: data.service || null,
        preferred_datetime: data.preferred_datetime || null,
        notes: data.notes || null,
        summary: data.summary || null,
        request_type: data.request_type,
        source: data.source ?? 'manual',
        customer_id: resolvedCustomerId,
        screenshot_url: data.screenshot_url || null,
        created_by: user.id,
        last_updated_by: user.id,
      })
      .select(TASK_SELECT_COLUMNS)
      .single()

    if (error) throw new Error(error.message)
    return task
  })

// Update task fields partially (TASK-05)
export const updateTask = createServerFn({ method: 'POST' })
  .inputValidator(zodValidator(updateTaskSchema))
  .handler(async ({ data }) => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) throw new Error('Unauthorized')

    await ensureStaffRecord(supabase, user)

    const { id, ...fields } = data
    const updates: Database['public']['Tables']['tasks']['Update'] = {
      last_updated_by: user.id,
    }

    if (fields.client_name !== undefined) updates.client_name = fields.client_name
    if (fields.phone !== undefined) updates.phone = fields.phone
    if (fields.service !== undefined) updates.service = fields.service || null
    if (fields.preferred_datetime !== undefined) {
      updates.preferred_datetime = fields.preferred_datetime || null
    }
    if (fields.notes !== undefined) updates.notes = fields.notes || null
    if (fields.summary !== undefined) updates.summary = fields.summary || null
    if (fields.request_type !== undefined) updates.request_type = fields.request_type
    if (fields.source !== undefined) updates.source = fields.source
    if (fields.customer_id !== undefined) updates.customer_id = fields.customer_id
    if (fields.status !== undefined) updates.status = fields.status
    if (fields.screenshot_url !== undefined) {
      updates.screenshot_url = fields.screenshot_url || null
    }

    const { data: task, error } = await supabase
      .from('tasks')
      .update(updates)
      .eq('id', id)
      .select(TASK_SELECT_COLUMNS)
      .single()

    if (error) throw new Error(error.message)
    return task
  })

// Update task status only -- for quick badge cycling (TASK-04)
export const updateTaskStatus = createServerFn({ method: 'POST' })
  .inputValidator(zodValidator(updateTaskStatusSchema))
  .handler(async ({ data }) => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) throw new Error('Unauthorized')

    await ensureStaffRecord(supabase, user)

    const { data: task, error } = await supabase
      .from('tasks')
      .update({ status: data.status, last_updated_by: user.id })
      .eq('id', data.id)
      .select('id, status, last_updated_by, updated_at')
      .single()

    if (error) throw new Error(error.message)
    return task
  })

// Delete a task by ID (TASK-06)
export const deleteTask = createServerFn({ method: 'POST' })
  .inputValidator(zodValidator(deleteTaskSchema))
  .handler(async ({ data }) => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) throw new Error('Unauthorized')

    const { error } = await supabase.from('tasks').delete().eq('id', data.id)

    if (error) throw new Error(error.message)
    return { success: true }
  })
