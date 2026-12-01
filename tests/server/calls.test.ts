// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  fetchCallRecordsWithClient,
  ingestManualCallWithClient,
  reanalyzeCallRecordWithClient,
} from '~/server/calls'
import { manualCallIngestSchema } from '~/lib/schemas'
import type { Database } from '~/lib/database.types'

function createUnauthenticatedSupabaseClient() {
  return {
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
    },
    from: vi.fn(),
    storage: { from: vi.fn() },
  } as unknown as SupabaseClient<Database>
}

describe('Call server functions auth guards', () => {
  it('rejects unauthenticated fetchCallRecords with Unauthorized', async () => {
    const supabase = createUnauthenticatedSupabaseClient()
    await expect(fetchCallRecordsWithClient(supabase)).rejects.toThrow(
      'Unauthorized',
    )
    expect(supabase.from).not.toHaveBeenCalled()
  })

  it('rejects unauthenticated ingestManualCall with Unauthorized', async () => {
    const supabase = createUnauthenticatedSupabaseClient()
    const input = manualCallIngestSchema.parse({
      direction: 'inbound',
      caller_phone: '(416) 555-0199',
      transcript: 'Need a 60-minute massage tomorrow at 2pm.',
    })

    await expect(ingestManualCallWithClient(supabase, input)).rejects.toThrow(
      'Unauthorized',
    )
    expect(supabase.from).not.toHaveBeenCalled()
  })

  it('rejects unauthenticated reanalyzeCallRecord with Unauthorized', async () => {
    const supabase = createUnauthenticatedSupabaseClient()
    await expect(
      reanalyzeCallRecordWithClient(
        supabase,
        '550e8400-e29b-41d4-a716-446655440000',
      ),
    ).rejects.toThrow('Unauthorized')
    expect(supabase.from).not.toHaveBeenCalled()
  })
})

describe('Authenticated fetchCallRecords & ingestManualCall flows', () => {
  it('returns call records with signed audio URLs for authenticated staff', async () => {
    const createSignedUrl = vi.fn().mockResolvedValue({
      data: { signedUrl: 'https://storage.maison.test/signed/call-1.mp3' },
      error: null,
    })

    const mockSupabase = {
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: 'staff-1', email: 'desk@maison.test' } },
          error: null,
        }),
      },
      from: vi.fn().mockReturnValue({
        select: () => ({
          order: () => ({
            limit: async () => ({
              data: [
                {
                  id: 'call-1',
                  external_call_id: null,
                  direction: 'inbound',
                  caller_phone: '+14165550199',
                  caller_name: 'Mina Park',
                  customer_id: 'cust-1',
                  duration_seconds: 95,
                  recorded_at: '2026-11-30T15:00:00.000Z',
                  audio_storage_path: '2026-11-30/abc.mp3',
                  audio_url: null,
                  transcript: 'Hi, booking a massage.',
                  summary: 'Requested a massage booking.',
                  extracted_data: { request_type: 'new_booking' },
                  a2ui_messages: null,
                  processing_status: 'completed',
                  error_message: null,
                  task_id: 'task-1',
                  created_by: 'staff-1',
                  created_at: '2026-11-30T15:00:00.000Z',
                  updated_at: '2026-11-30T15:00:00.000Z',
                  customers: {
                    id: 'cust-1',
                    name: 'Mina Park',
                    phone: '(416) 555-0199',
                    identity_key: 'mina-park-1234',
                  },
                  tasks: {
                    id: 'task-1',
                    status: 'open',
                    request_type: 'new_booking',
                    service: 'Deep tissue massage',
                    preferred_datetime: 'Friday afternoon',
                    client_name: 'Mina Park',
                  },
                },
              ],
              error: null,
            }),
          }),
        }),
      }),
      storage: {
        from: () => ({ createSignedUrl }),
      },
    } as unknown as SupabaseClient<Database>

    const calls = await fetchCallRecordsWithClient(mockSupabase)
    expect(calls).toHaveLength(1)
    expect(calls[0].signed_audio_url).toBe(
      'https://storage.maison.test/signed/call-1.mp3',
    )
    expect(calls[0].customer?.name).toBe('Mina Park')
    expect(calls[0].task?.status).toBe('open')
    expect(createSignedUrl).toHaveBeenCalledWith('2026-11-30/abc.mp3', 3600)
  })

  it('ingests manual call with base64 audio clip for authenticated staff', async () => {
    const uploadedPaths: string[] = []
    let storedCall: Record<string, unknown> | null = null

    const mockSupabase = {
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: {
            user: {
              id: 'staff-1',
              email: 'desk@maison.test',
              user_metadata: { display_name: 'Front Desk' },
            },
          },
          error: null,
        }),
      },
      from: (table: string) => {
        if (table === 'staff') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { id: 'staff-1' }, error: null }),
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
                    id: 'cust-new-1',
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                    email: null,
                    notes: null,
                    tags: [],
                    ...payload,
                  },
                  error: null,
                }),
              }),
            }),
          }
        }
        if (table === 'call_records') {
          return {
            insert: (payload: Record<string, unknown>) => ({
              select: () => ({
                single: async () => {
                  storedCall = {
                    id: 'call-manual-1',
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                    task_id: null,
                    ...payload,
                  }
                  return { data: storedCall, error: null }
                },
              }),
            }),
            update: (patch: Record<string, unknown>) => ({
              eq: () => ({
                select: () => ({
                  single: async () => {
                    storedCall = { ...(storedCall ?? { id: 'call-manual-1' }), ...patch }
                    return { data: storedCall, error: null }
                  },
                }),
              }),
            }),
          }
        }
        if (table === 'tasks') {
          return {
            insert: (payload: Record<string, unknown>) => ({
              select: () => ({
                single: async () => ({
                  data: {
                    id: 'task-manual-1',
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                    screenshot_url: null,
                    ...payload,
                  },
                  error: null,
                }),
              }),
            }),
          }
        }
        return {}
      },
      storage: {
        from: () => ({
          upload: async (path: string) => {
            uploadedPaths.push(path)
            return { data: { path }, error: null }
          },
          createSignedUrl: async (path: string) => ({
            data: { signedUrl: `https://storage.maison.test/${path}` },
            error: null,
          }),
        }),
      },
    } as unknown as SupabaseClient<Database>

    const input = manualCallIngestSchema.parse({
      direction: 'inbound',
      caller_phone: '416-555-0199',
      caller_name: 'Mina Park',
      transcript: 'Booking a 90-minute deep tissue massage for Friday afternoon.',
      audioBase64: Buffer.from('fake-mp3-bytes').toString('base64'),
      audioMediaType: 'audio/mpeg',
      audioFilename: 'test-clip.mp3',
      create_task: true,
    })

    const result = await ingestManualCallWithClient(mockSupabase, input, {
      anthropicApiKey: '',
    })

    expect(uploadedPaths).toHaveLength(1)
    expect(result.created_by).toBe('staff-1')
    expect(result.task_id).toBe('task-manual-1')
    expect(result.customer?.id).toBe('cust-new-1')
    expect(result.signed_audio_url).toContain('https://storage.maison.test/')
  })
})
