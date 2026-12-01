import { createFileRoute } from '@tanstack/react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { verifyWebhookSecret } from '~/lib/call-ai'
import { callWebhookPayloadSchema } from '~/lib/schemas'
import { getSupabaseAdminClient } from '~/lib/supabase.admin'
import {
  ingestCallRecord,
  type IngestCallOptions,
} from '~/server/calls'
import type { Database, Json } from '~/lib/database.types'

export interface CallWebhookDeps {
  webhookSecret?: string | null
  getAdminClient?: () => SupabaseClient<Database>
  ingestCall?: typeof ingestCallRecord
  ingestOptions?: IngestCallOptions
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

function isFileLike(value: FormDataEntryValue | null): value is File {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof (value as Blob).arrayBuffer === 'function'
  )
}

function parseBooleanField(value: string): boolean | undefined {
  const normalized = value.trim().toLowerCase()
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') {
    return true
  }
  if (normalized === 'false' || normalized === '0' || normalized === 'no') {
    return false
  }
  return undefined
}

async function parseMultipartRequest(request: Request): Promise<{
  payload: Record<string, unknown>
  audioBuffer: Uint8Array | null
  audioMediaType: string | null
  audioFilename: string | null
}> {
  const formData = await request.formData()
  let payload: Record<string, unknown> = {}

  const metadataEntry = formData.get('metadata') ?? formData.get('payload')
  if (typeof metadataEntry === 'string' && metadataEntry.trim()) {
    const parsedMeta = JSON.parse(metadataEntry) as unknown
    if (parsedMeta && typeof parsedMeta === 'object' && !Array.isArray(parsedMeta)) {
      payload = { ...(parsedMeta as Record<string, unknown>) }
    }
  }

  const stringFields = [
    'external_call_id',
    'direction',
    'caller_phone',
    'caller_name',
    'recorded_at',
    'audio_url',
    'transcript',
    'summary',
    'request_type',
    'service',
    'preferred_datetime',
  ] as const

  for (const field of stringFields) {
    const val = formData.get(field)
    if (typeof val === 'string' && val.trim().length > 0) {
      payload[field] = val.trim()
    }
  }

  const durationEntry = formData.get('duration_seconds')
  if (typeof durationEntry === 'string' && durationEntry.trim().length > 0) {
    const numeric = Number(durationEntry.trim())
    payload.duration_seconds = Number.isFinite(numeric) ? numeric : durationEntry
  }

  const createTaskEntry = formData.get('create_task')
  if (typeof createTaskEntry === 'string' && createTaskEntry.trim().length > 0) {
    const parsedBool = parseBooleanField(createTaskEntry)
    payload.create_task = parsedBool !== undefined ? parsedBool : createTaskEntry
  }

  const a2uiEntry = formData.get('a2ui_messages')
  if (typeof a2uiEntry === 'string' && a2uiEntry.trim().length > 0) {
    payload.a2ui_messages = JSON.parse(a2uiEntry)
  }

  const audioEntry =
    formData.get('audio') ??
    formData.get('file') ??
    formData.get('recording')

  let audioBuffer: Uint8Array | null = null
  let audioMediaType: string | null = null
  let audioFilename: string | null = null

  if (isFileLike(audioEntry)) {
    const arr = new Uint8Array(await audioEntry.arrayBuffer())
    if (arr.byteLength > 0) {
      audioBuffer = arr
      audioMediaType = audioEntry.type || 'audio/mpeg'
      audioFilename =
        typeof audioEntry.name === 'string' && audioEntry.name.trim()
          ? audioEntry.name.trim()
          : 'recording.mp3'
    }
  }

  return { payload, audioBuffer, audioMediaType, audioFilename }
}

/**
 * Pure, dependency-injectable handler for `POST /api/webhooks/calls`.
 * Verifies shared secret with `crypto.timingSafeEqual`, parses JSON or
 * `multipart/form-data`, validates with `callWebhookPayloadSchema`, and
 * executes the idempotent AI ingestion + CRM customer + Control Tower task pipeline.
 */
export async function handleCallWebhookRequest(
  request: Request,
  deps: CallWebhookDeps = {},
): Promise<Response> {
  const expectedSecret =
    deps.webhookSecret !== undefined
      ? deps.webhookSecret
      : process.env.PHONE_AGENT_WEBHOOK_SECRET

  if (!expectedSecret || !expectedSecret.trim()) {
    return jsonResponse(
      { error: 'PHONE_AGENT_WEBHOOK_SECRET is not configured on the server.' },
      500,
    )
  }

  if (!verifyWebhookSecret(request, expectedSecret)) {
    return jsonResponse({ error: 'Unauthorized' }, 401)
  }

  const contentType = (request.headers.get('content-type') ?? '').toLowerCase()
  let rawPayload: unknown
  let audioBuffer: Uint8Array | null = null
  let audioMediaType: string | null = null
  let audioFilename: string | null = null

  try {
    if (contentType.includes('multipart/form-data')) {
      const parsedMultipart = await parseMultipartRequest(request)
      rawPayload = parsedMultipart.payload
      audioBuffer = parsedMultipart.audioBuffer
      audioMediaType = parsedMultipart.audioMediaType
      audioFilename = parsedMultipart.audioFilename
    } else {
      rawPayload = await request.json()
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Malformed request body'
    return jsonResponse({ error: `Invalid request payload: ${message}` }, 400)
  }

  const parsed = callWebhookPayloadSchema.safeParse(rawPayload)
  if (!parsed.success) {
    return jsonResponse(
      {
        error: 'Validation failed',
        issues: parsed.error.issues,
      },
      400,
    )
  }

  try {
    const adminClient = (deps.getAdminClient ?? getSupabaseAdminClient)()
    const ingest = deps.ingestCall ?? ingestCallRecord

    const result = await ingest(
      adminClient,
      {
        external_call_id: parsed.data.external_call_id ?? null,
        direction: parsed.data.direction,
        caller_phone: parsed.data.caller_phone,
        caller_name: parsed.data.caller_name ?? null,
        duration_seconds: parsed.data.duration_seconds ?? null,
        recorded_at: parsed.data.recorded_at ?? null,
        audio_url: parsed.data.audio_url ?? null,
        audioBuffer,
        audioMediaType,
        audioFilename,
        transcript: parsed.data.transcript ?? null,
        summary: parsed.data.summary ?? null,
        request_type: parsed.data.request_type ?? null,
        service: parsed.data.service ?? null,
        preferred_datetime: parsed.data.preferred_datetime ?? null,
        create_task: parsed.data.create_task,
        a2ui_messages: (parsed.data.a2ui_messages as Json | undefined) ?? null,
        created_by: null,
      },
      deps.ingestOptions,
    )

    return jsonResponse(
      {
        ok: true,
        deduplicated: result.deduplicated,
        call_id: result.call.id,
        customer_id: result.call.customer_id,
        task_id: result.call.task_id,
        processing_status: result.call.processing_status,
        summary: result.call.summary,
        call: result.call,
        customer: result.customer,
        task: result.task,
      },
      result.deduplicated ? 200 : 201,
    )
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to ingest call webhook'
    console.error('[webhook/calls] Ingestion error:', message)
    return jsonResponse({ error: message }, 500)
  }
}

export const Route = createFileRoute('/api/webhooks/calls')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        return handleCallWebhookRequest(request)
      },
    },
  },
})
