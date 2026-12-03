import { createFileRoute } from '@tanstack/react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { verifyWebhookSecret } from '~/lib/call-ai'
import { getSupabaseAdminClient } from '~/lib/supabase.admin'
import {
  runGmailSweep,
  type RunGmailSweepOptions,
  type RunGmailSweepResult,
} from '~/server/emails'
import type { Database } from '~/lib/database.types'

export interface GmailCronDeps {
  cronSecret?: string | null
  getAdminClient?: () => SupabaseClient<Database>
  runSweep?: (
    adminClient: SupabaseClient<Database>,
    options: RunGmailSweepOptions,
  ) => Promise<RunGmailSweepResult>
  sweepOptions?: Partial<RunGmailSweepOptions>
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

/**
 * Pure, dependency-injectable handler for `POST /api/cron/gmail-sweep` (Supabase
 * pg_cron + pg_net) and `GET /api/cron/gmail-sweep` (manual/external cron).
 * Verifies CRON_SECRET with constant-time SHA-256 + timingSafeEqual.
 */
export async function handleGmailSweepCronRequest(
  request: Request,
  deps: GmailCronDeps = {},
): Promise<Response> {
  const expectedSecret =
    deps.cronSecret !== undefined ? deps.cronSecret : process.env.CRON_SECRET

  if (!expectedSecret || !expectedSecret.trim()) {
    return jsonResponse(
      { error: 'CRON_SECRET is not configured on the server.' },
      500,
    )
  }

  if (!verifyWebhookSecret(request, expectedSecret)) {
    return jsonResponse({ error: 'Unauthorized' }, 401)
  }

  try {
    const adminClient = (deps.getAdminClient ?? getSupabaseAdminClient)()
    const executeSweep = deps.runSweep ?? runGmailSweep

    const result = await executeSweep(adminClient, {
      triggerType: 'cron',
      triggeredBy: null,
      ...deps.sweepOptions,
    })

    const statusCode =
      result.run.status === 'failed' && result.run.messages_scanned === 0 ? 500 : 200

    return jsonResponse(
      {
        ok: statusCode === 200,
        skipped_because_running: result.skippedBecauseRunning,
        run_id: result.run.id,
        status: result.run.status,
        query_used: result.run.query_used,
        messages_scanned: result.run.messages_scanned,
        tasks_created: result.run.tasks_created,
        skipped_count: result.run.skipped_count,
        error_count: result.run.error_count,
        error_message: result.run.error_message,
        warnings: result.warnings,
      },
      statusCode,
    )
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to execute Gmail sweep'
    console.error('[cron/gmail-sweep] Error:', message)
    return jsonResponse({ ok: false, error: message }, 500)
  }
}

export const Route = createFileRoute('/api/cron/gmail-sweep')({
  server: {
    handlers: {
      GET: async ({ request }) => handleGmailSweepCronRequest(request),
      POST: async ({ request }) => handleGmailSweepCronRequest(request),
    },
  },
})
