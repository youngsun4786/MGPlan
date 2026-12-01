import { createServerFn } from '@tanstack/react-start'
import { zodValidator } from '@tanstack/zod-adapter'
import { getRequest } from '@tanstack/react-start/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { getSupabaseServerClient } from '~/lib/supabase.server'
import {
  analyzeCallInput,
  type AnalyzeCallOptions,
  type CallSummaryResult,
} from '~/lib/call-ai'
import {
  formatPhone,
  generateCustomerIdentityKey,
  normalizePhone,
} from '~/lib/phone'
import { manualCallIngestSchema } from '~/lib/schemas'
import type {
  CallDirection,
  RequestType,
  TaskStatus,
} from '~/lib/constants'
import type {
  CallRecord,
  Customer,
  Database,
  Json,
  Task,
} from '~/lib/database.types'

export const CALL_RECORDINGS_BUCKET = 'call-recordings'
const SIGNED_URL_EXPIRY_SECONDS = 60 * 60 // 1 hour

export interface CallRecordCustomerSummary {
  id: string
  name: string
  phone: string | null
  identity_key: string
}

export interface CallRecordTaskSummary {
  id: string
  status: TaskStatus
  request_type: RequestType
  service: string | null
  preferred_datetime: string | null
  client_name: string
}

export interface CallRecordWithRelations extends CallRecord {
  customer: CallRecordCustomerSummary | null
  task: CallRecordTaskSummary | null
  signed_audio_url: string | null
}

export interface IngestCallInput {
  external_call_id?: string | null
  direction: CallDirection
  caller_phone: string
  caller_name?: string | null
  duration_seconds?: number | null
  recorded_at?: string | null
  audio_url?: string | null
  audioBuffer?: Uint8Array | null
  audioMediaType?: string | null
  audioFilename?: string | null
  transcript?: string | null
  summary?: string | null
  request_type?: RequestType | null
  service?: string | null
  preferred_datetime?: string | null
  create_task?: boolean
  a2ui_messages?: Json | null
  created_by?: string | null
}

export interface IngestCallResult {
  call: CallRecord
  task: Task | null
  customer: Customer | null
  deduplicated: boolean
  extraction: CallSummaryResult | null
}

export type IngestCallOptions = AnalyzeCallOptions

const MIME_TO_EXT: Record<string, string> = {
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/m4a': 'm4a',
  'audio/ogg': 'ogg',
  'audio/webm': 'webm',
  'audio/aac': 'aac',
  'audio/flac': 'flac',
}

function resolveAudioExtension(
  filename?: string | null,
  mediaType?: string | null,
): string {
  if (filename) {
    const extMatch = /\.([a-z0-9]{2,5})$/i.exec(filename.trim())
    if (extMatch) {
      return extMatch[1].toLowerCase()
    }
  }
  if (mediaType) {
    const cleanMime = mediaType.split(';')[0].trim().toLowerCase()
    if (MIME_TO_EXT[cleanMime]) {
      return MIME_TO_EXT[cleanMime]
    }
  }
  return 'mp3'
}

function decodeBase64Audio(rawBase64: string): Buffer {
  const commaIdx = rawBase64.indexOf(',')
  const cleaned =
    rawBase64.startsWith('data:') && commaIdx !== -1
      ? rawBase64.slice(commaIdx + 1)
      : rawBase64
  return Buffer.from(cleaned.trim(), 'base64')
}

async function ensureStaffRecord(
  supabase: SupabaseClient<Database>,
  user: { id: string; email?: string; user_metadata?: { display_name?: string } },
) {
  const { data: existing } = await supabase
    .from('staff')
    .select('id')
    .eq('id', user.id)
    .maybeSingle()

  if (!existing) {
    const displayName =
      user.user_metadata?.display_name || user.email?.split('@')[0] || 'Staff'
    await supabase.from('staff').upsert({
      id: user.id,
      email: user.email ?? '',
      display_name: displayName,
    })
  }
}

async function findOrCreateCustomerByPhone(
  supabase: SupabaseClient<Database>,
  params: {
    callerPhone: string
    callerName: string
    createdBy: string | null
  },
): Promise<Customer | null> {
  const phoneNormalized = normalizePhone(params.callerPhone)
  if (!phoneNormalized) {
    return null
  }

  const { data: existing, error: lookupError } = await supabase
    .from('customers')
    .select('*')
    .eq('phone_normalized', phoneNormalized)
    .maybeSingle()

  if (lookupError) {
    throw new Error(`Customer lookup failed: ${lookupError.message}`)
  }

  if (existing) {
    return existing
  }

  const displayPhone = formatPhone(params.callerPhone) || params.callerPhone
  const identityKey = generateCustomerIdentityKey(params.callerName || phoneNormalized)

  const { data: created, error: insertError } = await supabase
    .from('customers')
    .insert({
      identity_key: identityKey,
      name: params.callerName,
      phone: displayPhone,
      phone_normalized: phoneNormalized,
      created_by: params.createdBy,
    })
    .select('*')
    .single()

  if (insertError) {
    // Handle concurrent unique race on phone_normalized
    if (insertError.code === '23505') {
      const { data: raced } = await supabase
        .from('customers')
        .select('*')
        .eq('phone_normalized', phoneNormalized)
        .maybeSingle()
      if (raced) return raced
    }
    throw new Error(`Failed to create customer: ${insertError.message}`)
  }

  return created
}

function buildTaskNotes(
  extraction: CallSummaryResult,
  transcript: string | null,
): string | null {
  const sections: string[] = []
  if (extraction.action_items.length > 0) {
    sections.push(
      `Action items:\n${extraction.action_items.map((item) => `• ${item}`).join('\n')}`,
    )
  }
  if (transcript) {
    const snippet =
      transcript.length > 500
        ? `${transcript.slice(0, 497).trimEnd()}...`
        : transcript
    sections.push(`Transcript:\n${snippet}`)
  }
  return sections.length > 0 ? sections.join('\n\n') : null
}

async function resolveSignedAudioUrl(
  supabase: SupabaseClient<Database>,
  audioStoragePath: string | null,
  fallbackUrl: string | null,
): Promise<string | null> {
  if (audioStoragePath) {
    const { data, error } = await supabase.storage
      .from(CALL_RECORDINGS_BUCKET)
      .createSignedUrl(audioStoragePath, SIGNED_URL_EXPIRY_SECONDS)
    if (!error && data?.signedUrl) {
      return data.signedUrl
    }
  }
  return fallbackUrl ?? null
}

/**
 * Core call ingestion pipeline shared between `POST /api/webhooks/calls`
 * (service-role admin client) and `ingestManualCall` (authenticated staff client).
 *
 * - Idempotent on `external_call_id`
 * - Uploads optional audio buffer to private `call-recordings` bucket
 * - Transcribes + summarizes via `analyzeCallInput`
 * - Matches or creates `public.customers` via `phone_normalized` & `identity_key`
 * - Inserts `call_records` and linked `tasks` (`source = 'phone_ai'`)
 */
export async function ingestCallRecord(
  supabase: SupabaseClient<Database>,
  input: IngestCallInput,
  options: IngestCallOptions = {},
): Promise<IngestCallResult> {
  const externalCallId = input.external_call_id?.trim() || null

  // 1. Idempotency check on external_call_id
  if (externalCallId) {
    const { data: existingCall, error: existingErr } = await supabase
      .from('call_records')
      .select('*')
      .eq('external_call_id', externalCallId)
      .maybeSingle()

    if (existingErr) {
      throw new Error(`Failed to check existing call record: ${existingErr.message}`)
    }

    if (existingCall) {
      let existingTask: Task | null = null
      let existingCustomer: Customer | null = null

      if (existingCall.task_id) {
        const { data } = await supabase
          .from('tasks')
          .select('*')
          .eq('id', existingCall.task_id)
          .maybeSingle()
        existingTask = data ?? null
      }
      if (existingCall.customer_id) {
        const { data } = await supabase
          .from('customers')
          .select('*')
          .eq('id', existingCall.customer_id)
          .maybeSingle()
        existingCustomer = data ?? null
      }

      return {
        call: existingCall,
        task: existingTask,
        customer: existingCustomer,
        deduplicated: true,
        extraction: null,
      }
    }
  }

  // 2. Upload optional audio buffer to private call-recordings storage bucket
  let audioStoragePath: string | null = null
  if (input.audioBuffer && input.audioBuffer.byteLength > 0) {
    const ext = resolveAudioExtension(input.audioFilename, input.audioMediaType)
    const datePrefix = new Date().toISOString().slice(0, 10)
    const storagePath = `${datePrefix}/${crypto.randomUUID()}.${ext}`
    const contentType = input.audioMediaType || 'audio/mpeg'

    const uploadResult = await supabase.storage
      .from(CALL_RECORDINGS_BUCKET)
      .upload(storagePath, input.audioBuffer, {
        contentType,
        upsert: false,
      })

    if (uploadResult.error) {
      throw new Error(
        `Failed to upload call recording: ${uploadResult.error.message}`,
      )
    }

    audioStoragePath = uploadResult.data?.path ?? storagePath
  }

  // 3. Run AI transcription + summarization + structured field extraction
  const analysis = await analyzeCallInput(
    {
      direction: input.direction,
      caller_phone: input.caller_phone,
      caller_name: input.caller_name,
      duration_seconds: input.duration_seconds,
      transcript: input.transcript,
      summary: input.summary,
      request_type: input.request_type,
      service: input.service,
      preferred_datetime: input.preferred_datetime,
      audioBuffer: input.audioBuffer,
      audioUrl: input.audio_url,
      audioFilename: input.audioFilename,
      audioMediaType: input.audioMediaType,
    },
    options,
  )

  const resolvedCallerName =
    input.caller_name?.trim() ||
    analysis.extraction.caller_name?.trim() ||
    formatPhone(input.caller_phone) ||
    input.caller_phone

  // 4. Match or create CRM customer by normalized phone
  const customer = await findOrCreateCustomerByPhone(supabase, {
    callerPhone: input.caller_phone,
    callerName: resolvedCallerName,
    createdBy: input.created_by ?? null,
  })

  const extractedJson: Json = {
    request_type: analysis.extraction.request_type,
    service: analysis.extraction.service,
    preferred_datetime: analysis.extraction.preferred_datetime,
    caller_name: analysis.extraction.caller_name,
    intent: analysis.extraction.intent,
    action_items: analysis.extraction.action_items,
    confidence: analysis.extraction.confidence,
    provider: analysis.extraction.provider,
    transcription_provider: analysis.transcriptionProvider,
  }

  // 5. Insert call_records row
  const { data: insertedCall, error: insertCallError } = await supabase
    .from('call_records')
    .insert({
      external_call_id: externalCallId,
      direction: input.direction,
      caller_phone: input.caller_phone,
      caller_name: customer?.name || resolvedCallerName,
      customer_id: customer?.id ?? null,
      duration_seconds: analysis.durationSeconds ?? input.duration_seconds ?? null,
      recorded_at: input.recorded_at ?? new Date().toISOString(),
      audio_storage_path: audioStoragePath,
      audio_url: input.audio_url ?? null,
      transcript: analysis.transcript,
      summary: analysis.extraction.summary,
      extracted_data: extractedJson,
      a2ui_messages: input.a2ui_messages ?? null,
      processing_status: 'completed',
      error_message:
        analysis.warnings.length > 0 ? analysis.warnings.join('; ') : null,
      created_by: input.created_by ?? null,
    })
    .select('*')
    .single()

  if (insertCallError) {
    // Handle concurrent duplicate webhook replay on external_call_id
    if (insertCallError.code === '23505' && externalCallId) {
      const { data: raced } = await supabase
        .from('call_records')
        .select('*')
        .eq('external_call_id', externalCallId)
        .maybeSingle()
      if (raced) {
        return {
          call: raced,
          task: null,
          customer,
          deduplicated: true,
          extraction: null,
        }
      }
    }
    throw new Error(`Failed to save call record: ${insertCallError.message}`)
  }

  let finalCall = insertedCall
  let createdTask: Task | null = null

  // 6. Create linked Control Tower task (source = 'phone_ai') when enabled
  if (input.create_task !== false) {
    const taskClientName = customer?.name || resolvedCallerName
    const taskPhone = formatPhone(input.caller_phone) || input.caller_phone

    const { data: task, error: taskError } = await supabase
      .from('tasks')
      .insert({
        client_name: taskClientName,
        phone: taskPhone,
        service: analysis.extraction.service,
        preferred_datetime: analysis.extraction.preferred_datetime,
        notes: buildTaskNotes(analysis.extraction, analysis.transcript),
        summary: analysis.extraction.summary,
        request_type: analysis.extraction.request_type,
        source: 'phone_ai',
        status: 'open',
        customer_id: customer?.id ?? null,
        call_record_id: insertedCall.id,
        created_by: input.created_by ?? null,
        last_updated_by: input.created_by ?? null,
      })
      .select('*')
      .single()

    if (taskError) {
      throw new Error(`Failed to create linked task: ${taskError.message}`)
    }

    createdTask = task

    const { data: linkedCall, error: linkErr } = await supabase
      .from('call_records')
      .update({ task_id: task.id })
      .eq('id', insertedCall.id)
      .select('*')
      .single()

    if (!linkErr && linkedCall) {
      finalCall = linkedCall
    } else {
      finalCall = { ...insertedCall, task_id: task.id }
    }
  }

  return {
    call: finalCall,
    task: createdTask,
    customer,
    deduplicated: false,
    extraction: analysis.extraction,
  }
}

interface RawCallWithJoins extends CallRecord {
  customers: CallRecordCustomerSummary | null
  tasks: CallRecordTaskSummary | null
}

async function hydrateCallRecord(
  supabase: SupabaseClient<Database>,
  raw: RawCallWithJoins,
): Promise<CallRecordWithRelations> {
  const { customers, tasks, ...record } = raw
  const signedAudioUrl = await resolveSignedAudioUrl(
    supabase,
    record.audio_storage_path,
    record.audio_url,
  )
  return {
    ...record,
    customer: customers ?? null,
    task: tasks ?? null,
    signed_audio_url: signedAudioUrl,
  }
}

export async function fetchCallRecordsWithClient(
  supabase: SupabaseClient<Database>,
): Promise<CallRecordWithRelations[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { data, error } = await supabase
    .from('call_records')
    .select(
      '*, customers!call_records_customer_id_fkey(id, name, phone, identity_key), tasks!call_records_task_id_fkey(id, status, request_type, service, preferred_datetime, client_name)',
    )
    .order('recorded_at', { ascending: false })
    .limit(100)

  if (error) throw new Error(error.message)

  const rows = (data ?? []) as unknown as RawCallWithJoins[]
  return Promise.all(rows.map((row) => hydrateCallRecord(supabase, row)))
}

export async function ingestManualCallWithClient(
  supabase: SupabaseClient<Database>,
  data: z.infer<typeof manualCallIngestSchema>,
  options: IngestCallOptions = {},
): Promise<CallRecordWithRelations> {
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  await ensureStaffRecord(supabase, user)

  const audioBuffer = data.audioBase64
    ? decodeBase64Audio(data.audioBase64)
    : null

  const result = await ingestCallRecord(
    supabase,
    {
      direction: data.direction,
      caller_phone: data.caller_phone,
      caller_name: data.caller_name || null,
      duration_seconds: data.duration_seconds ?? null,
      transcript: data.transcript || null,
      summary: data.summary || null,
      audioBuffer,
      audioMediaType: data.audioMediaType ?? null,
      audioFilename: data.audioFilename ?? null,
      create_task: data.create_task,
      created_by: user.id,
    },
    options,
  )

  const signedAudioUrl = await resolveSignedAudioUrl(
    supabase,
    result.call.audio_storage_path,
    result.call.audio_url,
  )

  return {
    ...result.call,
    customer: result.customer
      ? {
          id: result.customer.id,
          name: result.customer.name,
          phone: result.customer.phone,
          identity_key: result.customer.identity_key,
        }
      : null,
    task: result.task
      ? {
          id: result.task.id,
          status: result.task.status,
          request_type: result.task.request_type,
          service: result.task.service,
          preferred_datetime: result.task.preferred_datetime,
          client_name: result.task.client_name,
        }
      : null,
    signed_audio_url: signedAudioUrl,
  }
}

const reanalyzeCallSchema = z.object({
  id: z.string().uuid(),
})

export async function reanalyzeCallRecordWithClient(
  supabase: SupabaseClient<Database>,
  callId: string,
  options: IngestCallOptions = {},
): Promise<CallRecordWithRelations> {
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { data: existing, error: fetchError } = await supabase
    .from('call_records')
    .select(
      '*, customers!call_records_customer_id_fkey(id, name, phone, identity_key), tasks!call_records_task_id_fkey(id, status, request_type, service, preferred_datetime, client_name)',
    )
    .eq('id', callId)
    .single()

  if (fetchError || !existing) {
    throw new Error(fetchError?.message || 'Call record not found')
  }

  let audioBuffer: Uint8Array | null = null
  if (!existing.transcript && existing.audio_storage_path) {
    const { data: downloaded } = await supabase.storage
      .from(CALL_RECORDINGS_BUCKET)
      .download(existing.audio_storage_path)
    if (downloaded) {
      audioBuffer = new Uint8Array(await downloaded.arrayBuffer())
    }
  }

  const analysis = await analyzeCallInput(
    {
      direction: existing.direction,
      caller_phone: existing.caller_phone,
      caller_name: existing.caller_name,
      duration_seconds: existing.duration_seconds,
      transcript: existing.transcript,
      audioBuffer,
      audioUrl: existing.audio_url,
    },
    { ...options, forceSummarize: true },
  )

  const extractedJson: Json = {
    request_type: analysis.extraction.request_type,
    service: analysis.extraction.service,
    preferred_datetime: analysis.extraction.preferred_datetime,
    caller_name: analysis.extraction.caller_name,
    intent: analysis.extraction.intent,
    action_items: analysis.extraction.action_items,
    confidence: analysis.extraction.confidence,
    provider: analysis.extraction.provider,
    transcription_provider: analysis.transcriptionProvider,
  }

  const { data: updated, error: updateError } = await supabase
    .from('call_records')
    .update({
      transcript: analysis.transcript ?? existing.transcript,
      summary: analysis.extraction.summary,
      extracted_data: extractedJson,
      processing_status: 'completed',
      error_message:
        analysis.warnings.length > 0 ? analysis.warnings.join('; ') : null,
    })
    .eq('id', callId)
    .select(
      '*, customers!call_records_customer_id_fkey(id, name, phone, identity_key), tasks!call_records_task_id_fkey(id, status, request_type, service, preferred_datetime, client_name)',
    )
    .single()

  if (updateError || !updated) {
    throw new Error(updateError?.message || 'Failed to update call record')
  }

  if (existing.task_id) {
    await supabase
      .from('tasks')
      .update({
        summary: analysis.extraction.summary,
        service: analysis.extraction.service ?? undefined,
        preferred_datetime: analysis.extraction.preferred_datetime ?? undefined,
        last_updated_by: user.id,
      })
      .eq('id', existing.task_id)
  }

  return hydrateCallRecord(supabase, updated as unknown as RawCallWithJoins)
}

export const fetchCallRecords = createServerFn({ method: 'GET' }).handler(
  async () => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)
    return fetchCallRecordsWithClient(supabase)
  },
)

export const ingestManualCall = createServerFn({ method: 'POST' })
  .inputValidator(zodValidator(manualCallIngestSchema))
  .handler(async ({ data }) => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)
    return ingestManualCallWithClient(supabase, data)
  })

export const reanalyzeCallRecord = createServerFn({ method: 'POST' })
  .inputValidator(zodValidator(reanalyzeCallSchema))
  .handler(async ({ data }) => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)
    return reanalyzeCallRecordWithClient(supabase, data.id)
  })
