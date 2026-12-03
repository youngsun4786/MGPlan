import { describe, it, expect, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '~/lib/database.types'
import {
  computeEmailSweepKpis,
  promoteEmailRecordToTask,
  runGmailSweep,
} from '~/server/emails'

function encodeBase64Url(text: string): string {
  return Buffer.from(text, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

interface MockDbState {
  email_sweep_runs: Array<Record<string, unknown>>
  email_records: Array<Record<string, unknown>>
  customers: Array<Record<string, unknown>>
  tasks: Array<Record<string, unknown>>
}

function createMockSupabase(initial: Partial<MockDbState> = {}) {
  const state: MockDbState = {
    email_sweep_runs: [...(initial.email_sweep_runs ?? [])],
    email_records: [...(initial.email_records ?? [])],
    customers: [...(initial.customers ?? [])],
    tasks: [...(initial.tasks ?? [])],
  }
  let seq = 1

  function makeBuilder(table: keyof MockDbState) {
    let filters: Array<(row: Record<string, unknown>) => boolean> = []
    let orderCol: string | null = null
    let orderAsc = true
    let limitCount: number | null = null
    let pendingInsert: Record<string, unknown> | null = null
    let pendingUpdate: Record<string, unknown> | null = null
    let pendingUpsert: Record<string, unknown> | null = null

    const getMatching = () => {
      let rows = state[table].filter((r) => filters.every((f) => f(r)))
      if (orderCol) {
        const col = orderCol
        rows = [...rows].sort((a, b) => {
          const av = String(a[col] ?? '')
          const bv = String(b[col] ?? '')
          return orderAsc ? av.localeCompare(bv) : bv.localeCompare(av)
        })
      }
      if (limitCount !== null) {
        rows = rows.slice(0, limitCount)
      }
      return rows
    }

    const execute = async (mode: 'many' | 'single' | 'maybeSingle') => {
      if (pendingInsert) {
        if (
          table === 'email_records' &&
          state.email_records.some(
            (r) => r.gmail_message_id === pendingInsert?.gmail_message_id,
          )
        ) {
          return { data: null, error: { code: '23505', message: 'duplicate key' } }
        }
        const row = {
          id: `${table}_${seq++}`,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          ...pendingInsert,
        }
        state[table].push(row)
        return { data: mode === 'many' ? [row] : row, error: null }
      }

      if (pendingUpsert) {
        const existingIdx = state[table].findIndex(
          (r) => r.gmail_message_id === pendingUpsert?.gmail_message_id,
        )
        let row: Record<string, unknown>
        if (existingIdx >= 0) {
          row = { ...state[table][existingIdx], ...pendingUpsert }
          state[table][existingIdx] = row
        } else {
          row = { id: `${table}_${seq++}`, ...pendingUpsert }
          state[table].push(row)
        }
        return { data: mode === 'many' ? [row] : row, error: null }
      }

      if (pendingUpdate) {
        const matches = getMatching()
        for (const row of matches) {
          Object.assign(row, pendingUpdate)
        }
        const first = matches[0] ?? null
        return { data: mode === 'many' ? matches : first, error: null }
      }

      const matches = getMatching()
      if (mode === 'single') {
        return matches[0]
          ? { data: matches[0], error: null }
          : { data: null, error: { message: 'Row not found' } }
      }
      if (mode === 'maybeSingle') {
        return { data: matches[0] ?? null, error: null }
      }
      return { data: matches, error: null }
    }

    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: (col: string, val: unknown) => {
        filters.push((r) => r[col] === val)
        return builder
      },
      ilike: (col: string, val: string) => {
        filters.push((r) => String(r[col] ?? '').toLowerCase() === val.toLowerCase())
        return builder
      },
      in: (col: string, vals: unknown[]) => {
        filters.push((r) => vals.includes(r[col]))
        return builder
      },
      gte: (col: string, val: string) => {
        filters.push((r) => String(r[col] ?? '') >= val)
        return builder
      },
      order: (col: string, opts?: { ascending?: boolean }) => {
        orderCol = col
        orderAsc = opts?.ascending ?? true
        return builder
      },
      limit: (n: number) => {
        limitCount = n
        return builder
      },
      insert: (payload: Record<string, unknown>) => {
        pendingInsert = payload
        return builder
      },
      update: (payload: Record<string, unknown>) => {
        pendingUpdate = payload
        return builder
      },
      upsert: (payload: Record<string, unknown>) => {
        pendingUpsert = payload
        return builder
      },
      single: () => execute('single'),
      maybeSingle: () => execute('maybeSingle'),
      then: (resolve: (v: unknown) => void, reject: (e: unknown) => void) =>
        execute('many').then(resolve, reject),
    }

    return builder
  }

  return {
    state,
    client: {
      from: (table: keyof MockDbState) => makeBuilder(table),
    } as unknown as SupabaseClient<Database>,
  }
}

describe('app/server/emails — runGmailSweep & promoteEmailRecordToTask', () => {
  it('sweeps GoDaddy form + purchase order + newsletter idempotently without creating vendor CRM customer', async () => {
    const { state, client } = createMockSupabase({
      email_records: [
        {
          id: 'email_existing',
          gmail_message_id: 'msg_already_seen',
          sender_email: 'old@example.com',
          subject: 'Old',
          triage_status: 'skipped',
        },
      ],
    })

    const gmailMessages: Record<string, unknown> = {
      msg_form: {
        id: 'msg_form',
        threadId: 't_form',
        internalDate: String(Date.parse('2026-12-02T19:15:00.000Z')),
        payload: {
          mimeType: 'text/plain',
          headers: [
            { name: 'From', value: 'GoDaddy <no-reply@godaddy.com>' },
            { name: 'Reply-To', value: 'Hannah Cho <hannah@example.com>' },
            { name: 'Subject', value: 'New form submission from maisonglow.ca' },
          ],
          body: {
            data: encodeBase64Url(
              'Name: Hannah Cho\nEmail: hannah@example.com\nPhone: 416-555-0192\nMessage: Looking to book a 60 min Swedish massage this Friday.',
            ),
          },
        },
      },
      msg_po: {
        id: 'msg_po',
        threadId: 't_po',
        internalDate: String(Date.parse('2026-12-02T19:20:00.000Z')),
        payload: {
          mimeType: 'text/plain',
          headers: [
            { name: 'From', value: 'Linen & Oil Wholesale <orders@spasupply.ca>' },
            { name: 'Subject', value: 'Purchase Order #PO-7721 Ready for Dispatch' },
          ],
          body: {
            data: encodeBase64Url(
              'Your purchase order PO-7721 for organic massage oils ships tomorrow morning.',
            ),
          },
        },
      },
      msg_newsletter: {
        id: 'msg_newsletter',
        threadId: 't_news',
        internalDate: String(Date.parse('2026-12-02T19:25:00.000Z')),
        payload: {
          mimeType: 'text/plain',
          headers: [
            { name: 'From', value: 'Weekly SaaS <promo@saas.example>' },
            { name: 'Subject', value: '50% off analytics tools' },
            { name: 'List-Unsubscribe', value: '<https://saas.example/unsub>' },
          ],
          body: {
            data: encodeBase64Url('Upgrade today for 50% off.'),
          },
        },
      },
    }

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'tok_123', expires_in: 3600 }), {
          status: 200,
        })
      }
      if (url.includes('/messages?')) {
        return new Response(
          JSON.stringify({
            messages: [
              { id: 'msg_already_seen' },
              { id: 'msg_form' },
              { id: 'msg_po' },
              { id: 'msg_newsletter' },
            ],
          }),
          { status: 200 },
        )
      }
      const match = /\/messages\/([^?]+)/.exec(url)
      if (match && gmailMessages[match[1]]) {
        return new Response(JSON.stringify(gmailMessages[match[1]]), { status: 200 })
      }
      return new Response('not found', { status: 404 })
    })

    const result = await runGmailSweep(client, {
      triggerType: 'cron',
      config: {
        clientId: 'cid',
        clientSecret: 'csec',
        refreshToken: 'rtok',
        userEmail: 'info@maisonglow.ca',
        customQuery: null,
        processedLabel: null,
        maxMessages: 12,
        budgetMs: 20000,
        minConfidence: 0.65,
      },
      fetchImpl: mockFetch as unknown as typeof fetch,
      analyzeOptions: { anthropicApiKey: '', openAiApiKey: '' },
    })

    expect(result.skippedBecauseRunning).toBe(false)
    expect(result.run.status).toBe('completed')
    expect(result.run.messages_scanned).toBe(3) // skipped msg_already_seen before fetch
    expect(result.run.tasks_created).toBe(2)
    expect(result.run.skipped_count).toBe(1)

    // GoDaddy form created a website_form task AND a customer record
    const formTask = state.tasks.find((t) => t.source === 'website_form')
    expect(formTask).toBeDefined()
    expect(formTask?.client_name).toBe('Hannah Cho')
    expect(formTask?.customer_id).toBeTruthy()

    // Purchase order created a gmail/purchase_order task WITHOUT creating a vendor customer
    const poTask = state.tasks.find((t) => t.request_type === 'purchase_order')
    expect(poTask).toBeDefined()
    expect(poTask?.source).toBe('gmail')
    expect(poTask?.customer_id).toBeNull()
    expect(state.customers).toHaveLength(1)
    expect(state.customers[0].name).toBe('Hannah Cho')

    // Running a second sweep immediately deduplicates all 4 messages
    const second = await runGmailSweep(client, {
      triggerType: 'manual',
      config: {
        clientId: 'cid',
        clientSecret: 'csec',
        refreshToken: 'rtok',
        userEmail: 'info@maisonglow.ca',
        customQuery: null,
        processedLabel: null,
        maxMessages: 12,
        budgetMs: 20000,
        minConfidence: 0.65,
      },
      fetchImpl: mockFetch as unknown as typeof fetch,
      analyzeOptions: { anthropicApiKey: '', openAiApiKey: '' },
    })
    expect(second.run.messages_scanned).toBe(0)
    expect(second.run.tasks_created).toBe(0)
    expect(state.tasks).toHaveLength(2)
  })

  it('skips starting a sweep when another run is currently active within the lock window', async () => {
    const nowIso = new Date().toISOString()
    const { client } = createMockSupabase({
      email_sweep_runs: [
        {
          id: 'run_active',
          trigger_type: 'cron',
          status: 'running',
          started_at: nowIso,
          query_used: 'in:inbox',
          messages_scanned: 0,
          tasks_created: 0,
          skipped_count: 0,
          error_count: 0,
        },
      ],
    })

    const res = await runGmailSweep(client, {
      triggerType: 'manual',
      config: {
        clientId: 'cid',
        clientSecret: 'csec',
        refreshToken: 'rtok',
        userEmail: null,
        customQuery: null,
        processedLabel: null,
        maxMessages: 12,
        budgetMs: 20000,
        minConfidence: 0.65,
      },
    })

    expect(res.skippedBecauseRunning).toBe(true)
    expect(res.run.id).toBe('run_active')
  })

  it('promotes a skipped email to a task idempotently', async () => {
    const { state, client } = createMockSupabase({
      email_records: [
        {
          id: 'rec_skip_1',
          gmail_message_id: 'msg_skip_1',
          sender_name: 'Claire Wu',
          sender_email: 'claire@example.com',
          reply_to: null,
          subject: 'Quick question about hours',
          snippet: 'Are you open Sunday?',
          body_text: 'Hi, are you open this Sunday evening?',
          attachment_names: [],
          category: 'non_business',
          triage_status: 'skipped',
          summary: 'Claire asked about Sunday evening hours.',
          extracted_data: null,
          task_id: null,
          customer_id: null,
        },
      ],
    })

    const promoted = await promoteEmailRecordToTask(client, {
      emailRecordId: 'rec_skip_1',
      performedBy: 'staff_1',
    })

    expect(promoted.deduplicated).toBe(false)
    expect(promoted.record.triage_status).toBe('promoted')
    expect(state.tasks).toHaveLength(1)
    expect(state.tasks[0].client_name).toBe('Claire Wu')

    const second = await promoteEmailRecordToTask(client, {
      emailRecordId: 'rec_skip_1',
      performedBy: 'staff_1',
    })
    expect(second.deduplicated).toBe(true)
    expect(state.tasks).toHaveLength(1)
  })

  it('computes today KPI stats accurately', () => {
    const now = new Date('2026-12-02T20:30:00.000Z')
    const kpis = computeEmailSweepKpis(
      [
        {
          created_at: '2026-12-02T18:00:00.000Z',
          received_at: '2026-12-02T17:55:00.000Z',
          triage_status: 'task_created',
        },
        {
          created_at: '2026-12-02T19:00:00.000Z',
          received_at: '2026-12-02T18:55:00.000Z',
          triage_status: 'skipped',
        },
        {
          created_at: '2026-12-01T12:00:00.000Z',
          received_at: '2026-12-01T11:55:00.000Z',
          triage_status: 'task_created',
        },
      ],
      [
        {
          started_at: '2026-12-02T20:15:00.000Z',
          finished_at: '2026-12-02T20:15:04.000Z',
          status: 'completed',
        },
      ],
      now,
    )

    expect(kpis.sweptToday).toBe(2)
    expect(kpis.tasksCreatedToday).toBe(1)
    expect(kpis.skippedToday).toBe(1)
    expect(kpis.lastSweepLabel).toBe('14m ago')
    expect(kpis.lastSweepStatus).toBe('completed')
  })
})
