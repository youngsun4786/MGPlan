import { createServerFn } from '@tanstack/react-start'
import { zodValidator } from '@tanstack/zod-adapter'
import { getRequest } from '@tanstack/react-start/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseServerClient } from '~/lib/supabase.server'
import { getSupabaseAdminClient } from '~/lib/supabase.admin'
import {
  EMAIL_CATEGORY,
  EMAIL_SWEEP_STATUS,
  EMAIL_TRIAGE_STATUS,
  REQUEST_TYPE,
  TASK_SOURCE,
  type EmailCategory,
  type EmailSweepStatus,
  type RequestType,
  type TaskSource,
} from '~/lib/constants'
import type {
  Database,
  EmailRecord,
  EmailSweepRun,
  Json,
  Task,
} from '~/lib/database.types'
import {
  applyGmailLabel,
  buildSweepQuery,
  fetchGmailMessage,
  getGmailConfigFromEnv,
  isGmailConfigured,
  listGmailMessages,
  parseGmailMessage,
  refreshGmailAccessToken,
  type GmailConfig,
  type ParsedGmailMessage,
} from '~/lib/gmail'
import {
  analyzeEmailInput,
  type AnalyzeEmailOptions,
  type EmailAnalysisResult,
} from '~/lib/email-ai'
import {
  manualSweepOptionsSchema,
  promoteEmailSchema,
} from '~/lib/schemas'
import { findOrCreateCustomerByPhoneOrEmail } from '~/server/customers'

const RUNNING_LOCK_WINDOW_MS = 5 * 60 * 1000
const DEFAULT_CONCURRENCY = 3

export interface EmailSweepKpiStats {
  sweptToday: number
  tasksCreatedToday: number
  skippedToday: number
  lastSweepLabel: string
  lastSweepStatus: EmailSweepStatus | null
}

export interface RunGmailSweepOptions {
  triggerType: 'cron' | 'manual'
  triggeredBy?: string | null
  config?: GmailConfig | null
  maxMessages?: number
  budgetMs?: number
  minConfidence?: number
  concurrency?: number
  fetchImpl?: typeof fetch
  analyzeOptions?: AnalyzeEmailOptions
  nowMs?: () => number
}

export interface RunGmailSweepResult {
  run: EmailSweepRun
  skippedBecauseRunning: boolean
  warnings: string[]
}

export interface EmailRecordWithLinks extends EmailRecord {
  customer?: { id: string; name: string } | null
  task?: { id: string; status: string; client_name: string } | null
}

export interface EmailDashboardPayload {
  records: EmailRecordWithLinks[]
  runs: EmailSweepRun[]
  kpis: EmailSweepKpiStats
  isConfigured: boolean
}

function buildTaskNotesFromEmail(
  email: ParsedGmailMessage,
  analysis: EmailAnalysisResult,
): string {
  const lines = [
    `Subject: ${email.subject}`,
    `From: ${email.senderName ? `${email.senderName} <${email.senderEmail}>` : email.senderEmail}`,
  ]

  if (email.replyToEmail && email.replyToEmail !== email.senderEmail) {
    lines.push(
      `Reply-To: ${email.replyToName ? `${email.replyToName} <${email.replyToEmail}>` : email.replyToEmail}`,
    )
  }

  if (analysis.client_email && analysis.client_email !== email.senderEmail) {
    lines.push(`Contact Email: ${analysis.client_email}`)
  }

  if (email.attachmentNames.length > 0) {
    lines.push(`Attachments: ${email.attachmentNames.join(', ')}`)
  }

  if (analysis.action_items.length > 0) {
    lines.push(`Action Items: ${analysis.action_items.join(' | ')}`)
  }

  const excerpt = (email.goDaddyForm.message || email.bodyText)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 600)
  if (excerpt) {
    lines.push('', excerpt)
  }

  return lines.join('\n')
}

function resolveTaskClientName(
  email: ParsedGmailMessage,
  analysis: EmailAnalysisResult,
): string {
  if (analysis.client_name?.trim()) return analysis.client_name.trim()
  if (email.goDaddyForm.name?.trim()) return email.goDaddyForm.name.trim()
  if (email.replyToName?.trim()) return email.replyToName.trim()
  if (email.senderName?.trim() && !/godaddy/i.test(email.senderName)) {
    return email.senderName.trim()
  }
  const emailAddr =
    analysis.client_email || email.goDaddyForm.email || email.replyToEmail || email.senderEmail
  return emailAddr.split('@')[0] || emailAddr
}

function shouldAutoCreateCustomer(category: EmailCategory): boolean {
  return (
    category !== EMAIL_CATEGORY.PURCHASE_ORDER &&
    category !== EMAIL_CATEGORY.VENDOR_OPS &&
    category !== EMAIL_CATEGORY.NON_BUSINESS
  )
}

function resolveRequestTypeFromCategory(category: EmailCategory): RequestType {
  switch (category) {
    case EMAIL_CATEGORY.PURCHASE_ORDER:
      return REQUEST_TYPE.PURCHASE_ORDER
    case EMAIL_CATEGORY.STORE_CREDIT:
      return REQUEST_TYPE.STORE_CREDIT
    case EMAIL_CATEGORY.CUSTOMER_BOOKING:
      return REQUEST_TYPE.NEW_BOOKING
    case EMAIL_CATEGORY.WEBSITE_FORM:
    case EMAIL_CATEGORY.CUSTOMER_INQUIRY:
      return REQUEST_TYPE.INQUIRY
    default:
      return REQUEST_TYPE.OTHER
  }
}

/**
 * Computes flush KPI strip stats for the /emails dashboard.
 */
export function computeEmailSweepKpis(
  records: Array<Pick<EmailRecord, 'received_at' | 'created_at' | 'triage_status'>>,
  runs: Array<Pick<EmailSweepRun, 'started_at' | 'finished_at' | 'status'>>,
  now: Date = new Date(),
): EmailSweepKpiStats {
  const startOfToday = new Date(now)
  startOfToday.setUTCHours(0, 0, 0, 0)
  const todayIso = startOfToday.toISOString()

  let sweptToday = 0
  let tasksCreatedToday = 0
  let skippedToday = 0

  for (const record of records) {
    const ts = record.created_at || record.received_at
    if (ts >= todayIso) {
      sweptToday += 1
      if (
        record.triage_status === EMAIL_TRIAGE_STATUS.TASK_CREATED ||
        record.triage_status === EMAIL_TRIAGE_STATUS.PROMOTED
      ) {
        tasksCreatedToday += 1
      } else if (record.triage_status === EMAIL_TRIAGE_STATUS.SKIPPED) {
        skippedToday += 1
      }
    }
  }

  const latestRun = runs[0] ?? null
  let lastSweepLabel = 'Never'
  if (latestRun) {
    const refTime = latestRun.finished_at ?? latestRun.started_at
    const diffMs = Math.max(0, now.getTime() - Date.parse(refTime))
    const diffMins = Math.floor(diffMs / 60000)
    if (diffMins < 1) lastSweepLabel = 'Just now'
    else if (diffMins < 60) lastSweepLabel = `${diffMins}m ago`
    else {
      const diffHours = Math.floor(diffMins / 60)
      lastSweepLabel = diffHours < 24 ? `${diffHours}h ago` : `${Math.floor(diffHours / 24)}d ago`
    }
  }

  return {
    sweptToday,
    tasksCreatedToday,
    skippedToday,
    lastSweepLabel,
    lastSweepStatus: latestRun?.status ?? null,
  }
}

async function runWithBoundedConcurrency<T>(
  items: T[],
  concurrency: number,
  shouldStop: () => boolean,
  worker: (item: T) => Promise<void>,
): Promise<{ stoppedEarly: boolean }> {
  let cursor = 0
  let stoppedEarly = false

  async function next(): Promise<void> {
    while (cursor < items.length) {
      if (shouldStop()) {
        stoppedEarly = true
        return
      }
      const index = cursor
      cursor += 1
      await worker(items[index])
    }
  }

  const workerCount = Math.max(1, Math.min(concurrency, items.length))
  await Promise.all(Array.from({ length: workerCount }, () => next()))
  return { stoppedEarly }
}

/**
 * Pure, dependency-injectable 30-minute Gmail sweep orchestrator.
 * - Enforces a 5-minute running concurrency lock
 * - Deduplicates against email_records.gmail_message_id before fetching/LLM calls
 * - Bounds message count, concurrency, and wall-clock time for Vercel Hobby reliability
 * - Isolates per-message errors without aborting the run
 */
export async function runGmailSweep(
  adminClient: SupabaseClient<Database>,
  options: RunGmailSweepOptions,
): Promise<RunGmailSweepResult> {
  const nowFn = options.nowMs ?? (() => Date.now())
  const startMs = nowFn()
  const warnings: string[] = []
  const fetchImpl = options.fetchImpl ?? globalThis.fetch

  const config = options.config !== undefined ? options.config : getGmailConfigFromEnv()
  if (!config) {
    throw new Error(
      'Gmail OAuth2 is not configured. Set GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, and GMAIL_REFRESH_TOKEN.',
    )
  }

  const maxMessages = options.maxMessages ?? config.maxMessages
  const budgetMs = options.budgetMs ?? config.budgetMs
  const minConfidence = options.minConfidence ?? config.minConfidence
  const concurrency = options.concurrency ?? DEFAULT_CONCURRENCY

  // 1. Concurrency guard: avoid overlapping cron + manual runs
  const lockCutoffIso = new Date(startMs - RUNNING_LOCK_WINDOW_MS).toISOString()
  const { data: runningSweep } = await adminClient
    .from('email_sweep_runs')
    .select('*')
    .eq('status', EMAIL_SWEEP_STATUS.RUNNING)
    .gte('started_at', lockCutoffIso)
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (runningSweep) {
    return {
      run: runningSweep,
      skippedBecauseRunning: true,
      warnings: ['Another Gmail sweep is already running.'],
    }
  }

  // 2. Determine incremental search query from last successful/partial sweep
  const { data: lastRun } = await adminClient
    .from('email_sweep_runs')
    .select('started_at')
    .in('status', [EMAIL_SWEEP_STATUS.COMPLETED, EMAIL_SWEEP_STATUS.PARTIAL])
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  const queryUsed = buildSweepQuery(lastRun?.started_at ?? null, config.customQuery, startMs)

  // 3. Create sweep run record
  const { data: runRow, error: runInsertError } = await adminClient
    .from('email_sweep_runs')
    .insert({
      trigger_type: options.triggerType,
      triggered_by: options.triggeredBy ?? null,
      status: EMAIL_SWEEP_STATUS.RUNNING,
      query_used: queryUsed,
      started_at: new Date(startMs).toISOString(),
    })
    .select('*')
    .single()

  if (runInsertError || !runRow) {
    throw new Error(
      `Failed to initialize email_sweep_runs row: ${runInsertError?.message ?? 'unknown error'}`,
    )
  }

  let messagesScanned = 0
  let tasksCreated = 0
  let skippedCount = 0
  let errorCount = 0

  try {
    // 4. Refresh OAuth2 token & list recent inbox messages
    const { accessToken } = await refreshGmailAccessToken(config, fetchImpl)
    const listedRefs = await listGmailMessages(
      accessToken,
      queryUsed,
      Math.min(50, maxMessages * 2),
      fetchImpl,
    )

    const listedIds = listedRefs.map((ref) => ref.id).filter(Boolean)

    // 5. Batch dedup against existing email_records
    const existingIds = new Set<string>()
    if (listedIds.length > 0) {
      const { data: existingRows } = await adminClient
        .from('email_records')
        .select('gmail_message_id')
        .in('gmail_message_id', listedIds)

      for (const row of existingRows ?? []) {
        existingIds.add(row.gmail_message_id)
      }
    }

    const unseenIds = listedIds.filter((id) => !existingIds.has(id)).slice(0, maxMessages)

    // 6. Process unseen emails with bounded concurrency & soft time budget
    const { stoppedEarly } = await runWithBoundedConcurrency(
      unseenIds,
      concurrency,
      () => nowFn() - startMs >= budgetMs,
      async (messageId) => {
        messagesScanned += 1
        let parsedEmail: ParsedGmailMessage | null = null
        try {
          const rawMsg = await fetchGmailMessage(accessToken, messageId, fetchImpl)
          parsedEmail = parseGmailMessage(rawMsg)

          const { analysis, warnings: aiWarnings } = await analyzeEmailInput(
            parsedEmail,
            {
              ...options.analyzeOptions,
              userEmail: options.analyzeOptions?.userEmail ?? config.userEmail,
              fetchImpl,
            },
          )
          if (aiWarnings.length > 0) {
            warnings.push(...aiWarnings)
          }

          const isRelevantTask =
            analysis.is_business_relevant && analysis.confidence >= minConfidence

          const contactEmail =
            analysis.client_email ||
            parsedEmail.goDaddyForm.email ||
            parsedEmail.replyToEmail ||
            parsedEmail.senderEmail

          const clientName = resolveTaskClientName(parsedEmail, analysis)
          const contactPhone = analysis.client_phone?.trim() || ''

          let customerId: string | null = null
          if (isRelevantTask) {
            customerId = await findOrCreateCustomerByPhoneOrEmail(adminClient, {
              name: clientName,
              phone: contactPhone || null,
              email: contactEmail,
              createdBy: options.triggeredBy ?? null,
              allowCreate: shouldAutoCreateCustomer(analysis.category),
            })
          }

          // Insert email_records FIRST to claim the unique gmail_message_id
          const { data: insertedEmail, error: emailInsertErr } = await adminClient
            .from('email_records')
            .insert({
              gmail_message_id: parsedEmail.gmailMessageId,
              gmail_thread_id: parsedEmail.gmailThreadId,
              sweep_run_id: runRow.id,
              received_at: parsedEmail.receivedAt,
              sender_name: parsedEmail.senderName,
              sender_email: parsedEmail.senderEmail,
              reply_to: parsedEmail.replyToEmail,
              subject: parsedEmail.subject,
              snippet: parsedEmail.snippet,
              body_text: parsedEmail.bodyText,
              has_attachments: parsedEmail.hasAttachments,
              attachment_names: parsedEmail.attachmentNames,
              category: analysis.category,
              is_business_relevant: analysis.is_business_relevant,
              confidence: analysis.confidence,
              relevance_reason: analysis.relevance_reason,
              summary: analysis.summary,
              extracted_data: analysis as unknown as Json,
              triage_status: isRelevantTask
                ? EMAIL_TRIAGE_STATUS.TASK_CREATED
                : EMAIL_TRIAGE_STATUS.SKIPPED,
              customer_id: customerId,
            })
            .select('*')
            .single()

          // Race condition dedup: another sweep already inserted this message
          if (emailInsertErr?.code === '23505') {
            return
          }
          if (emailInsertErr || !insertedEmail) {
            throw new Error(emailInsertErr?.message ?? 'Failed to insert email_records row')
          }

          if (isRelevantTask) {
            const source: TaskSource =
              analysis.source === TASK_SOURCE.WEBSITE_FORM
                ? TASK_SOURCE.WEBSITE_FORM
                : TASK_SOURCE.GMAIL

            const { data: createdTask, error: taskInsertErr } = await adminClient
              .from('tasks')
              .insert({
                client_name: clientName,
                phone: contactPhone,
                service: analysis.service,
                preferred_datetime: null,
                notes: buildTaskNotesFromEmail(parsedEmail, analysis),
                summary: analysis.summary,
                request_type: analysis.request_type,
                source,
                customer_id: customerId,
                email_record_id: insertedEmail.id,
                status: 'open',
                created_by: null,
                last_updated_by: null,
              })
              .select('id')
              .single()

            if (taskInsertErr || !createdTask) {
              await adminClient
                .from('email_records')
                .update({
                  triage_status: EMAIL_TRIAGE_STATUS.FAILED,
                  error_message: `Task creation failed: ${taskInsertErr?.message ?? 'unknown error'}`,
                })
                .eq('id', insertedEmail.id)
              errorCount += 1
              return
            }

            await adminClient
              .from('email_records')
              .update({ task_id: createdTask.id })
              .eq('id', insertedEmail.id)

            tasksCreated += 1
          } else {
            skippedCount += 1
          }

          if (config.processedLabel) {
            await applyGmailLabel(
              accessToken,
              messageId,
              config.processedLabel,
              fetchImpl,
            ).catch(() => {
              // Optional label sync is best-effort so gmail.readonly tokens never fail
            })
          }
        } catch (err) {
          errorCount += 1
          const errMessage = err instanceof Error ? err.message : String(err)
          warnings.push(`Message ${messageId} failed: ${errMessage}`)

          // Best-effort failure record for visibility in /emails
          try {
            await adminClient.from('email_records').upsert(
              {
                gmail_message_id: messageId,
                gmail_thread_id: parsedEmail?.gmailThreadId ?? null,
                sweep_run_id: runRow.id,
                received_at: parsedEmail?.receivedAt ?? new Date(nowFn()).toISOString(),
                sender_name: parsedEmail?.senderName ?? null,
                sender_email: parsedEmail?.senderEmail ?? 'unknown@sender.invalid',
                reply_to: parsedEmail?.replyToEmail ?? null,
                subject: parsedEmail?.subject ?? '(Failed to parse email)',
                snippet: parsedEmail?.snippet ?? null,
                body_text: parsedEmail?.bodyText ?? null,
                category: EMAIL_CATEGORY.NON_BUSINESS,
                is_business_relevant: false,
                triage_status: EMAIL_TRIAGE_STATUS.FAILED,
                error_message: errMessage.slice(0, 500),
              },
              { onConflict: 'gmail_message_id' },
            )
          } catch {
            // Ignore secondary error while persisting failure audit row
          }
        }
      },
    )

    const finalStatus: EmailSweepStatus =
      errorCount > 0 && tasksCreated === 0 && skippedCount === 0
        ? EMAIL_SWEEP_STATUS.FAILED
        : errorCount > 0 || stoppedEarly
          ? EMAIL_SWEEP_STATUS.PARTIAL
          : EMAIL_SWEEP_STATUS.COMPLETED

    const finalErrorMsg = stoppedEarly
      ? `Stopped early after hitting ${budgetMs}ms time budget; remaining emails will be swept on the next run.`
      : errorCount > 0
        ? `${errorCount} email(s) failed during sweep.`
        : null

    const { data: finalizedRun } = await adminClient
      .from('email_sweep_runs')
      .update({
        status: finalStatus,
        messages_scanned: messagesScanned,
        tasks_created: tasksCreated,
        skipped_count: skippedCount,
        error_count: errorCount,
        error_message: finalErrorMsg,
        finished_at: new Date(nowFn()).toISOString(),
      })
      .eq('id', runRow.id)
      .select('*')
      .single()

    return {
      run: finalizedRun ?? {
        ...runRow,
        status: finalStatus,
        messages_scanned: messagesScanned,
        tasks_created: tasksCreated,
        skipped_count: skippedCount,
        error_count: errorCount,
        error_message: finalErrorMsg,
        finished_at: new Date(nowFn()).toISOString(),
      },
      skippedBecauseRunning: false,
      warnings,
    }
  } catch (fatalErr) {
    const fatalMessage =
      fatalErr instanceof Error ? fatalErr.message : String(fatalErr)

    const { data: failedRun } = await adminClient
      .from('email_sweep_runs')
      .update({
        status: EMAIL_SWEEP_STATUS.FAILED,
        messages_scanned: messagesScanned,
        tasks_created: tasksCreated,
        skipped_count: skippedCount,
        error_count: errorCount + 1,
        error_message: fatalMessage.slice(0, 500),
        finished_at: new Date(nowFn()).toISOString(),
      })
      .eq('id', runRow.id)
      .select('*')
      .single()

    return {
      run: failedRun ?? {
        ...runRow,
        status: EMAIL_SWEEP_STATUS.FAILED,
        error_count: errorCount + 1,
        error_message: fatalMessage.slice(0, 500),
        finished_at: new Date(nowFn()).toISOString(),
      },
      skippedBecauseRunning: false,
      warnings: [...warnings, fatalMessage],
    }
  }
}

/**
 * Promotes a skipped or failed email_records row into an active Control Tower task.
 * Idempotent: returns existing task if already promoted/created.
 */
export async function promoteEmailRecordToTask(
  supabase: SupabaseClient<Database>,
  params: {
    emailRecordId: string
    performedBy: string | null
  },
): Promise<{ deduplicated: boolean; taskId: string; task?: Task; record: EmailRecord }> {
  const { data: record, error: loadErr } = await supabase
    .from('email_records')
    .select('*')
    .eq('id', params.emailRecordId)
    .single()

  if (loadErr || !record) {
    throw new Error(loadErr?.message ?? 'Email record not found')
  }

  if (record.task_id) {
    return {
      deduplicated: true,
      taskId: record.task_id,
      record,
    }
  }

  const extracted = (record.extracted_data ?? {}) as Partial<EmailAnalysisResult>
  const clientName =
    extracted.client_name?.trim() ||
    record.sender_name?.trim() ||
    record.sender_email.split('@')[0] ||
    record.sender_email
  const contactEmail =
    extracted.client_email?.trim() || record.reply_to || record.sender_email
  const contactPhone = extracted.client_phone?.trim() || ''

  const customerId =
    record.customer_id ??
    (await findOrCreateCustomerByPhoneOrEmail(supabase, {
      name: clientName,
      phone: contactPhone || null,
      email: contactEmail,
      createdBy: params.performedBy,
      allowCreate: shouldAutoCreateCustomer(record.category),
    }))

  const source: TaskSource =
    record.category === EMAIL_CATEGORY.WEBSITE_FORM
      ? TASK_SOURCE.WEBSITE_FORM
      : TASK_SOURCE.GMAIL

  const requestType: RequestType =
    extracted.request_type &&
    Object.values(REQUEST_TYPE).includes(extracted.request_type)
      ? extracted.request_type
      : resolveRequestTypeFromCategory(record.category)

  const notesLines = [
    `Subject: ${record.subject}`,
    `From: ${record.sender_name ? `${record.sender_name} <${record.sender_email}>` : record.sender_email}`,
    record.attachment_names.length > 0
      ? `Attachments: ${record.attachment_names.join(', ')}`
      : null,
    '',
    (record.body_text || record.snippet || '').slice(0, 600),
  ].filter((l): l is string => l !== null)

  const { data: createdTask, error: taskErr } = await supabase
    .from('tasks')
    .insert({
      client_name: clientName,
      phone: contactPhone,
      service: extracted.service ?? null,
      preferred_datetime: null,
      notes: notesLines.join('\n'),
      summary: record.summary || record.subject,
      request_type: requestType,
      source,
      customer_id: customerId,
      email_record_id: record.id,
      status: 'open',
      created_by: params.performedBy,
      last_updated_by: params.performedBy,
    })
    .select('*')
    .single()

  if (taskErr || !createdTask) {
    throw new Error(taskErr?.message ?? 'Failed to create task from email')
  }

  const { data: updatedRecord, error: updateErr } = await supabase
    .from('email_records')
    .update({
      triage_status: EMAIL_TRIAGE_STATUS.PROMOTED,
      task_id: createdTask.id,
      customer_id: customerId,
      error_message: null,
    })
    .eq('id', record.id)
    .select('*')
    .single()

  if (updateErr) {
    throw new Error(updateErr.message)
  }

  return {
    deduplicated: false,
    taskId: createdTask.id,
    task: createdTask,
    record: updatedRecord ?? {
      ...record,
      triage_status: EMAIL_TRIAGE_STATUS.PROMOTED,
      task_id: createdTask.id,
      customer_id: customerId,
    },
  }
}

// Authenticated staff server functions

export const fetchEmailDashboard = createServerFn({ method: 'GET' }).handler(
  async (): Promise<EmailDashboardPayload> => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) throw new Error('Unauthorized')

    const [recordsRes, runsRes] = await Promise.all([
      supabase
        .from('email_records')
        .select(
          '*, customer:customers!email_records_customer_id_fkey(id, name), task:tasks!email_records_task_id_fkey(id, status, client_name)',
        )
        .order('received_at', { ascending: false })
        .limit(100),
      supabase
        .from('email_sweep_runs')
        .select('*')
        .order('started_at', { ascending: false })
        .limit(15),
    ])

    if (recordsRes.error) throw new Error(recordsRes.error.message)
    if (runsRes.error) throw new Error(runsRes.error.message)

    const records = (recordsRes.data ?? []) as EmailRecordWithLinks[]
    const runs = (runsRes.data ?? []) as EmailSweepRun[]

    return {
      records,
      runs,
      kpis: computeEmailSweepKpis(records, runs),
      isConfigured: isGmailConfigured(),
    }
  },
)

export const triggerManualGmailSweep = createServerFn({ method: 'POST' })
  .inputValidator(zodValidator(manualSweepOptionsSchema))
  .handler(async ({ data }): Promise<RunGmailSweepResult> => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) throw new Error('Unauthorized')

    const adminClient = getSupabaseAdminClient()
    return runGmailSweep(adminClient, {
      triggerType: 'manual',
      triggeredBy: user.id,
      maxMessages: data?.maxMessages,
    })
  })

export const promoteEmailToTask = createServerFn({ method: 'POST' })
  .inputValidator(zodValidator(promoteEmailSchema))
  .handler(async ({ data }) => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) throw new Error('Unauthorized')

    return promoteEmailRecordToTask(supabase, {
      emailRecordId: data.emailRecordId,
      performedBy: user.id,
    })
  })
