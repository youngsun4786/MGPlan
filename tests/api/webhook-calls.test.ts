// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { handleCallWebhookRequest } from '~/routes/api/webhooks/calls'
import type { TranscriptionProvider } from '~/lib/call-ai'
import type {
  CallRecord,
  Customer,
  Database,
  Task,
} from '~/lib/database.types'

interface MockDbState {
  customers: Customer[]
  callRecords: CallRecord[]
  tasks: Task[]
  uploadedFiles: Array<{
    bucket: string
    path: string
    size: number
    contentType?: string
  }>
}

function createMockSupabaseAdmin(initial?: Partial<MockDbState>) {
  const state: MockDbState = {
    customers: [...(initial?.customers ?? [])],
    callRecords: [...(initial?.callRecords ?? [])],
    tasks: [...(initial?.tasks ?? [])],
    uploadedFiles: [],
  }

  let seq = 1
  const nextId = (prefix: string) =>
    `${prefix}-0000-0000-0000-${String(seq++).padStart(12, '0')}`

  const from = (table: string) => {
    const getCollection = (): Record<string, unknown>[] => {
      if (table === 'customers') return state.customers as unknown as Record<string, unknown>[]
      if (table === 'call_records') return state.callRecords as unknown as Record<string, unknown>[]
      if (table === 'tasks') return state.tasks as unknown as Record<string, unknown>[]
      return []
    }

    return {
      select: () => ({
        eq: (col: string, val: unknown) => ({
          maybeSingle: async () => {
            const match = getCollection().find((row) => row[col] === val) ?? null
            return { data: match, error: null }
          },
          single: async () => {
            const match = getCollection().find((row) => row[col] === val) ?? null
            return match
              ? { data: match, error: null }
              : { data: null, error: { message: 'Not found', code: 'PGRST116' } }
          },
        }),
      }),
      insert: (payload: Record<string, unknown>) => ({
        select: () => ({
          single: async () => {
            const now = new Date().toISOString()
            const row: Record<string, unknown> = {
              id: nextId(table.slice(0, 8).padEnd(8, '0')),
              created_at: now,
              updated_at: now,
              ...payload,
            }
            if (table === 'customers') {
              state.customers.push(row as unknown as Customer)
            } else if (table === 'call_records') {
              state.callRecords.push(row as unknown as CallRecord)
            } else if (table === 'tasks') {
              state.tasks.push(row as unknown as Task)
            }
            return { data: row, error: null }
          },
        }),
      }),
      update: (patch: Record<string, unknown>) => ({
        eq: (col: string, val: unknown) => ({
          select: () => ({
            single: async () => {
              const list = getCollection()
              const idx = list.findIndex((row) => row[col] === val)
              if (idx === -1) {
                return { data: null, error: { message: 'Not found' } }
              }
              list[idx] = { ...list[idx], ...patch }
              return { data: list[idx], error: null }
            },
          }),
        }),
      }),
    }
  }

  const storage = {
    from: (bucket: string) => ({
      upload: async (
        path: string,
        body: Uint8Array | Buffer,
        options?: { contentType?: string },
      ) => {
        state.uploadedFiles.push({
          bucket,
          path,
          size: body.byteLength,
          contentType: options?.contentType,
        })
        return { data: { path }, error: null }
      },
    }),
  }

  return {
    client: { from, storage } as unknown as SupabaseClient<Database>,
    state,
  }
}

describe('POST /api/webhooks/calls (handleCallWebhookRequest)', () => {
  const SECRET = 'maison-webhook-secret-123'

  it('returns 500 when PHONE_AGENT_WEBHOOK_SECRET is not configured', async () => {
    const req = new Request('https://maison.test/api/webhooks/calls', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ caller_phone: '+14165550199' }),
    })

    const res = await handleCallWebhookRequest(req, { webhookSecret: '' })
    expect(res.status).toBe(500)
  })

  it('returns 401 when webhook secret header is missing or invalid', async () => {
    const req = new Request('https://maison.test/api/webhooks/calls', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: 'Bearer wrong-secret',
      },
      body: JSON.stringify({ caller_phone: '+14165550199' }),
    })

    const res = await handleCallWebhookRequest(req, { webhookSecret: SECRET })
    expect(res.status).toBe(401)
  })

  it('returns 400 on invalid JSON or missing required fields', async () => {
    const badJsonReq = new Request('https://maison.test/api/webhooks/calls', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${SECRET}`,
      },
      body: '{invalid json',
    })
    const badJsonRes = await handleCallWebhookRequest(badJsonReq, {
      webhookSecret: SECRET,
    })
    expect(badJsonRes.status).toBe(400)

    const missingPhoneReq = new Request(
      'https://maison.test/api/webhooks/calls',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'X-Webhook-Secret': SECRET,
        },
        body: JSON.stringify({ direction: 'inbound', transcript: 'Hello' }),
      },
    )
    const missingPhoneRes = await handleCallWebhookRequest(missingPhoneReq, {
      webhookSecret: SECRET,
    })
    expect(missingPhoneRes.status).toBe(400)
  })

  it('ingests JSON transcript, creates customer + call record + linked phone_ai task, and handles idempotent replay with 200', async () => {
    const { client, state } = createMockSupabaseAdmin()

    const payload = {
      external_call_id: 'ext-call-9001',
      direction: 'inbound',
      caller_phone: '(416) 555-0199',
      caller_name: 'Mina Park',
      duration_seconds: 140,
      transcript:
        'Hi, this is Mina Park. I would like to book a 90-minute deep tissue massage on Friday afternoon.',
      create_task: true,
    }

    const firstReq = new Request('https://maison.test/api/webhooks/calls', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${SECRET}`,
      },
      body: JSON.stringify(payload),
    })

    const firstRes = await handleCallWebhookRequest(firstReq, {
      webhookSecret: SECRET,
      getAdminClient: () => client,
      ingestOptions: { anthropicApiKey: '' },
    })

    expect(firstRes.status).toBe(201)
    const firstBody = (await firstRes.json()) as Record<string, unknown>
    expect(firstBody.ok).toBe(true)
    expect(firstBody.deduplicated).toBe(false)
    expect(state.customers).toHaveLength(1)
    expect(state.customers[0].phone_normalized).toBe('+14165550199')
    expect(state.customers[0].identity_key).toMatch(/^[a-z0-9][a-z0-9_-]{2,63}$/)
    expect(state.callRecords).toHaveLength(1)
    expect(state.tasks).toHaveLength(1)
    expect(state.tasks[0].source).toBe('phone_ai')
    expect(state.tasks[0].customer_id).toBe(state.customers[0].id)
    expect(state.tasks[0].call_record_id).toBe(state.callRecords[0].id)
    expect(state.tasks[0].created_by).toBeNull()
    expect(state.callRecords[0].task_id).toBe(state.tasks[0].id)

    // Replay the exact same external_call_id -> HTTP 200 & zero duplicates
    const replayReq = new Request('https://maison.test/api/webhooks/calls', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'X-Webhook-Secret': SECRET,
      },
      body: JSON.stringify(payload),
    })

    const replayRes = await handleCallWebhookRequest(replayReq, {
      webhookSecret: SECRET,
      getAdminClient: () => client,
      ingestOptions: { anthropicApiKey: '' },
    })

    expect(replayRes.status).toBe(200)
    const replayBody = (await replayRes.json()) as Record<string, unknown>
    expect(replayBody.deduplicated).toBe(true)
    expect(replayBody.call_id).toBe(state.callRecords[0].id)
    expect(state.customers).toHaveLength(1)
    expect(state.callRecords).toHaveLength(1)
    expect(state.tasks).toHaveLength(1)
  })

  it('handles multipart/form-data audio upload, matches existing customer, transcribes, and creates linked task', async () => {
    const existingCustomer: Customer = {
      id: 'cust-existing-001',
      identity_key: 'alex-kim-abc123',
      name: 'Alex Kim',
      phone: '(416) 555-0144',
      phone_normalized: '+14165550144',
      email: 'alex@example.com',
      notes: null,
      tags: ['vip'],
      created_by: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }

    const { client, state } = createMockSupabaseAdmin({
      customers: [existingCustomer],
    })

    const mockTranscriber: TranscriptionProvider = {
      name: 'mock-whisper',
      transcribe: vi.fn().mockResolvedValue({
        transcript:
          'Hi, I want to reschedule my Swedish massage to tomorrow at 3pm.',
        durationSeconds: 65,
        provider: 'mock-whisper',
      }),
    }

    const formData = new FormData()
    const audioBytes = new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x00, 0x01])
    formData.append(
      'audio',
      new File([audioBytes], 'voicemail.mp3', { type: 'audio/mpeg' }),
    )
    formData.append('external_call_id', 'ext-audio-77')
    formData.append('direction', 'inbound')
    formData.append('caller_phone', '416-555-0144')
    formData.append('create_task', 'true')

    const req = new Request('https://maison.test/api/webhooks/calls', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${SECRET}`,
      },
      body: formData,
    })

    const res = await handleCallWebhookRequest(req, {
      webhookSecret: SECRET,
      getAdminClient: () => client,
      ingestOptions: {
        transcriptionProvider: mockTranscriber,
        anthropicApiKey: '',
      },
    })

    expect(res.status).toBe(201)
    const body = (await res.json()) as Record<string, unknown>
    expect(body.ok).toBe(true)
    expect(body.customer_id).toBe(existingCustomer.id)
    expect(state.customers).toHaveLength(1) // Reused existing customer!
    expect(state.uploadedFiles).toHaveLength(1)
    expect(state.uploadedFiles[0].bucket).toBe('call-recordings')
    expect(state.uploadedFiles[0].path).toMatch(/\.mp3$/)
    expect(state.callRecords[0].audio_storage_path).toBe(
      state.uploadedFiles[0].path,
    )
    expect(mockTranscriber.transcribe).toHaveBeenCalledTimes(1)
    expect(state.tasks).toHaveLength(1)
    expect(state.tasks[0].request_type).toBe('change_time')
    expect(state.tasks[0].client_name).toBe('Alex Kim')
  })
})
