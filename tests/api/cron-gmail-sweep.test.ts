import { describe, it, expect, vi } from 'vitest'
import { handleGmailSweepCronRequest } from '~/routes/api/cron/gmail-sweep'
import type { EmailSweepRun } from '~/lib/database.types'

const MOCK_RUN: EmailSweepRun = {
  id: 'run_123',
  trigger_type: 'cron',
  triggered_by: null,
  status: 'completed',
  query_used: 'in:inbox newer_than:2d',
  messages_scanned: 4,
  tasks_created: 2,
  skipped_count: 2,
  error_count: 0,
  error_message: null,
  started_at: '2026-12-02T20:00:00.000Z',
  finished_at: '2026-12-02T20:00:03.000Z',
}

describe('POST|GET /api/cron/gmail-sweep', () => {
  it('returns 500 when CRON_SECRET is missing on the server', async () => {
    const req = new Request('https://maison.test/api/cron/gmail-sweep', {
      method: 'POST',
    })
    const res = await handleGmailSweepCronRequest(req, { cronSecret: '' })
    expect(res.status).toBe(500)
  })

  it('returns 401 when Authorization header is missing or invalid', async () => {
    const req = new Request('https://maison.test/api/cron/gmail-sweep', {
      method: 'POST',
      headers: { Authorization: 'Bearer wrong-secret' },
    })
    const res = await handleGmailSweepCronRequest(req, {
      cronSecret: 'super-secret-cron-token',
    })
    expect(res.status).toBe(401)
  })

  it('executes sweep and returns 200 for authorized POST (pg_net) and GET requests', async () => {
    const runSweep = vi.fn().mockResolvedValue({
      run: MOCK_RUN,
      skippedBecauseRunning: false,
      warnings: [],
    })
    const getAdminClient = vi.fn().mockReturnValue({})

    for (const method of ['POST', 'GET'] as const) {
      const req = new Request('https://maison.test/api/cron/gmail-sweep', {
        method,
        headers: { Authorization: 'Bearer super-secret-cron-token' },
      })
      const res = await handleGmailSweepCronRequest(req, {
        cronSecret: 'super-secret-cron-token',
        getAdminClient,
        runSweep,
      })
      expect(res.status).toBe(200)
      const body = (await res.json()) as Record<string, unknown>
      expect(body.ok).toBe(true)
      expect(body.run_id).toBe('run_123')
      expect(body.tasks_created).toBe(2)
    }

    expect(runSweep).toHaveBeenCalledTimes(2)
  })
})
