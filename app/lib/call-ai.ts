import crypto from 'node:crypto'
import {
  REQUEST_TYPE,
  REQUEST_TYPE_LABELS,
  type CallDirection,
  type RequestType,
} from '~/lib/constants'
import { formatPhone } from '~/lib/phone'

export interface CallSummaryResult {
  summary: string
  request_type: RequestType
  service: string | null
  preferred_datetime: string | null
  caller_name: string | null
  intent: string
  action_items: string[]
  confidence: number
  provider: 'claude' | 'heuristic' | 'prebuilt'
}

export interface TranscriptionInput {
  audioBuffer?: Uint8Array
  audioUrl?: string
  filename?: string
  mediaType?: string
}

export interface TranscriptionResult {
  transcript: string
  language?: string
  durationSeconds?: number
  provider: string
}

export interface TranscriptionProvider {
  readonly name: string
  transcribe(input: TranscriptionInput): Promise<TranscriptionResult>
}

export interface CallSummarizerInput {
  transcript: string
  direction: CallDirection
  callerPhone: string
  callerName?: string | null
  durationSeconds?: number | null
}

export interface CallSummarizer {
  readonly name: string
  summarize(input: CallSummarizerInput): Promise<CallSummaryResult>
}

const VALID_REQUEST_TYPES = new Set<string>(Object.values(REQUEST_TYPE))

function normalizeRequestType(value: unknown): RequestType {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    if (VALID_REQUEST_TYPES.has(normalized)) {
      return normalized as RequestType
    }
  }
  return REQUEST_TYPE.OTHER
}

/**
 * Extracts a webhook secret from either `Authorization: Bearer <secret>` or
 * `X-Webhook-Secret: <secret>` and verifies it in constant time using SHA-256 +
 * `crypto.timingSafeEqual`.
 */
export function verifyWebhookSecret(
  request: Request,
  expectedSecret: string | undefined | null,
): boolean {
  const expected = expectedSecret?.trim()
  if (!expected) return false

  let provided: string | null = null
  const authHeader = request.headers.get('authorization')?.trim()
  if (authHeader) {
    const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader)
    if (bearerMatch) {
      provided = bearerMatch[1].trim()
    }
  }

  if (!provided) {
    const headerSecret = request.headers.get('x-webhook-secret')?.trim()
    if (headerSecret) {
      provided = headerSecret
    }
  }

  if (!provided) return false

  const expectedDigest = crypto.createHash('sha256').update(expected, 'utf8').digest()
  const providedDigest = crypto.createHash('sha256').update(provided, 'utf8').digest()
  return crypto.timingSafeEqual(expectedDigest, providedDigest)
}

export interface OpenAiWhisperProviderOptions {
  apiKey?: string
  model?: string
  endpoint?: string
  fetchImpl?: typeof fetch
}

export class OpenAiWhisperProvider implements TranscriptionProvider {
  readonly name = 'openai-whisper'
  private readonly apiKey: string
  private readonly model: string
  private readonly endpoint: string
  private readonly fetchImpl: typeof fetch

  constructor(options: OpenAiWhisperProviderOptions = {}) {
    this.apiKey = (options.apiKey ?? process.env.OPENAI_API_KEY ?? '').trim()
    this.model = options.model ?? 'whisper-1'
    this.endpoint =
      options.endpoint ?? 'https://api.openai.com/v1/audio/transcriptions'
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch
  }

  async transcribe(input: TranscriptionInput): Promise<TranscriptionResult> {
    if (!this.apiKey) {
      throw new Error('OPENAI_API_KEY is not configured for audio transcription.')
    }

    let bytes = input.audioBuffer
    let mediaType = input.mediaType || 'audio/mpeg'
    let filename = input.filename || 'recording.mp3'

    if (!bytes && input.audioUrl) {
      const audioRes = await this.fetchImpl(input.audioUrl)
      if (!audioRes.ok) {
        throw new Error(
          `Failed to download audio from URL (${audioRes.status} ${audioRes.statusText}).`,
        )
      }
      const headerType = audioRes.headers.get('content-type')
      if (headerType && !input.mediaType) {
        mediaType = headerType.split(';')[0].trim()
      }
      bytes = new Uint8Array(await audioRes.arrayBuffer())
    }

    if (!bytes || bytes.byteLength === 0) {
      throw new Error('No audio data provided for transcription.')
    }

    const form = new FormData()
    const copy = new Uint8Array(bytes.byteLength)
    copy.set(bytes)
    const blob = new Blob([copy], { type: mediaType })
    form.append('file', blob, filename)
    form.append('model', this.model)
    form.append('response_format', 'verbose_json')

    const response = await this.fetchImpl(this.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: form,
    })

    if (!response.ok) {
      const errBody = await response.text().catch(() => '')
      throw new Error(
        `OpenAI Whisper transcription failed (${response.status}): ${errBody.slice(0, 200)}`,
      )
    }

    const payload = (await response.json()) as {
      text?: string
      language?: string
      duration?: number
    }

    const transcript = (payload.text ?? '').trim()
    return {
      transcript,
      language: payload.language,
      durationSeconds:
        typeof payload.duration === 'number' && Number.isFinite(payload.duration)
          ? Math.round(payload.duration)
          : undefined,
      provider: this.name,
    }
  }
}

function detectRequestType(text: string): {
  requestType: RequestType
  matchedStrong: boolean
} {
  const lower = text.toLowerCase()

  if (
    /\b(store\s*credit|gift\s*card|credit\s*balance|prepaid|wallet\s*pass|balance|credit\s*account)\b/.test(
      lower,
    ) ||
    /(선불|적립|크레딧|회원권|잔액)/.test(text)
  ) {
    return { requestType: REQUEST_TYPE.STORE_CREDIT, matchedStrong: true }
  }

  if (
    /\b(change\s+therapist|different\s+therapist|switch\s+therapist|request\s+therapist|another\s+therapist|same\s+therapist)\b/.test(
      lower,
    ) ||
    /(관리사|테라피스트|선생님\s*변경)/.test(text)
  ) {
    return { requestType: REQUEST_TYPE.CHANGE_THERAPIST, matchedStrong: true }
  }

  if (
    /\b(reschedule|change\s+(the\s+)?time|move\s+(my|the)\s+(appointment|booking|time)|push\s+back|earlier|later|postpone|cancel)\b/.test(
      lower,
    ) ||
    /(시간\s*변경|예약\s*변경|일정\s*변경|취소)/.test(text)
  ) {
    return { requestType: REQUEST_TYPE.CHANGE_TIME, matchedStrong: true }
  }

  const hasExplicitBookingVerb =
    /\b(book|booking|appointment|reserve|reservation|schedule\s+a|availability|slot)\b/.test(
      lower,
    ) || /(예약|받고\s*싶)/.test(text)

  const hasInquirySignal =
    /\b(price|pricing|cost|how\s+much|hours|open|location|address|parking|question|info|information|do\s+you\s+offer)\b/.test(
      lower,
    ) || /(가격|얼마|영업시간|위치|주차|문의)/.test(text)

  if (hasInquirySignal && !hasExplicitBookingVerb) {
    return { requestType: REQUEST_TYPE.INQUIRY, matchedStrong: true }
  }

  if (
    hasExplicitBookingVerb ||
    /\b(massage|session)\b/.test(lower) ||
    /(마사지)/.test(text)
  ) {
    return { requestType: REQUEST_TYPE.NEW_BOOKING, matchedStrong: true }
  }

  if (hasInquirySignal) {
    return { requestType: REQUEST_TYPE.INQUIRY, matchedStrong: true }
  }

  return { requestType: REQUEST_TYPE.OTHER, matchedStrong: false }
}

function extractService(text: string): string | null {
  const durationServiceMatch =
    /\b(\d{2,3}\s*(?:-|\s)?(?:min(?:ute)?s?|hr|hour)\s+(?:deep\s+tissue|swedish|hot\s+stone|aromatherapy|thai|foot|couples?|prenatal|lymphatic|reflexology|sports|relaxation)?\s*(?:massage|facial|treatment|session)?)\b/i.exec(
      text,
    )
  if (durationServiceMatch) {
    return durationServiceMatch[1].replace(/\s+/g, ' ').trim()
  }

  const namedServiceMatch =
    /\b(deep\s+tissue(?:\s+massage)?|swedish(?:\s+massage)?|hot\s+stone(?:\s+massage)?|aromatherapy(?:\s+massage)?|thai\s+massage|foot\s+massage|couples?\s+massage|prenatal\s+massage|lymphatic(?:\s+drainage)?|reflexology|sports\s+massage|facial\s+treatment)\b/i.exec(
      text,
    )
  if (namedServiceMatch) {
    return namedServiceMatch[1].replace(/\s+/g, ' ').trim()
  }

  return null
}

function extractPreferredDatetime(text: string): string | null {
  const isoMatch = /\b(\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2})?)\b/.exec(text)
  if (isoMatch) return isoMatch[1]

  const dayTimeMatch =
    /\b((?:today|tomorrow|this\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|next\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?:\s+(?:morning|afternoon|evening|night|at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?))?)\b/i.exec(
      text,
    )
  if (dayTimeMatch) {
    return dayTimeMatch[1].replace(/\s+/g, ' ').trim()
  }

  const timeOnlyMatch = /\b(at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm))\b/i.exec(text)
  if (timeOnlyMatch) {
    return timeOnlyMatch[1].replace(/\s+/g, ' ').trim()
  }

  return null
}

function extractCallerName(text: string): string | null {
  const patterns = [
    /\b(?:my\s+name\s+is|this\s+is|i'?m|i\s+am)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/,
    /\bcaller\s*:\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/i,
  ]

  const stopWords = new Set([
    'calling',
    'looking',
    'interested',
    'hoping',
    'trying',
    'wanting',
    'here',
    'just',
    'available',
    'booking',
  ])

  for (const pattern of patterns) {
    const match = pattern.exec(text)
    if (match) {
      const candidate = match[1].trim()
      const firstWord = candidate.split(/\s+/)[0].toLowerCase()
      if (!stopWords.has(firstWord)) {
        return candidate
      }
    }
  }
  return null
}

function buildConciseSummary(
  transcript: string,
  direction: CallDirection,
  callerLabel: string,
): string {
  const cleaned = transcript.replace(/\s+/g, ' ').trim()
  if (!cleaned) {
    return direction === 'inbound'
      ? `Incoming call from ${callerLabel}. No transcript available.`
      : `Outgoing call to ${callerLabel}. No transcript available.`
  }

  const sentences = cleaned.split(/(?<=[.!?])\s+/).filter(Boolean)
  let summary = sentences.slice(0, 2).join(' ')
  if (summary.length > 240) {
    summary = `${summary.slice(0, 237).trimEnd()}...`
  }
  return summary
}

function buildActionItems(
  requestType: RequestType,
  service: string | null,
  preferredDatetime: string | null,
  callerLabel: string,
): string[] {
  const items: string[] = []
  switch (requestType) {
    case REQUEST_TYPE.NEW_BOOKING:
      items.push(
        `Confirm booking${service ? ` for ${service}` : ''}${preferredDatetime ? ` (${preferredDatetime})` : ''}.`,
      )
      break
    case REQUEST_TYPE.CHANGE_TIME:
      items.push(
        `Update appointment time${preferredDatetime ? ` to ${preferredDatetime}` : ''}.`,
      )
      break
    case REQUEST_TYPE.CHANGE_THERAPIST:
      items.push('Review therapist assignment and update booking.')
      break
    case REQUEST_TYPE.STORE_CREDIT:
      items.push('Check CAD store credit account or onboarding request.')
      break
    case REQUEST_TYPE.INQUIRY:
      items.push(`Follow up with ${callerLabel} to answer inquiry.`)
      break
    default:
      items.push(`Review call and follow up with ${callerLabel}.`)
      break
  }
  return items
}

/**
 * Deterministic, zero-network heuristic summarizer used in tests, local dev
 * without ANTHROPIC_API_KEY, and as an automatic fallback if Claude fails.
 */
export class FallbackHeuristicSummarizer implements CallSummarizer {
  readonly name = 'heuristic'

  async summarize(input: CallSummarizerInput): Promise<CallSummaryResult> {
    const transcript = input.transcript.trim()
    const { requestType, matchedStrong } = detectRequestType(transcript)
    const service = extractService(transcript)
    const preferredDatetime = extractPreferredDatetime(transcript)
    const extractedName = extractCallerName(transcript)
    const callerName = input.callerName?.trim() || extractedName || null
    const callerLabel = callerName || formatPhone(input.callerPhone) || input.callerPhone

    const summary = buildConciseSummary(transcript, input.direction, callerLabel)
    const intent = REQUEST_TYPE_LABELS[requestType]
    const actionItems = buildActionItems(
      requestType,
      service,
      preferredDatetime,
      callerLabel,
    )

    const confidence = transcript
      ? matchedStrong
        ? 0.78
        : 0.58
      : 0.4

    return {
      summary,
      request_type: requestType,
      service,
      preferred_datetime: preferredDatetime,
      caller_name: callerName,
      intent,
      action_items: actionItems,
      confidence,
      provider: 'heuristic',
    }
  }
}

/**
 * Parses JSON returned by Claude (including optional markdown fences) and
 * normalizes every field safely against a fallback extraction.
 */
export function parseClaudeExtractionJson(
  rawText: string,
  fallback: CallSummaryResult,
): CallSummaryResult {
  const trimmed = rawText.trim()
  const fencedMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed)
  let jsonCandidate = fencedMatch ? fencedMatch[1].trim() : trimmed

  if (!jsonCandidate.startsWith('{')) {
    const firstBrace = jsonCandidate.indexOf('{')
    const lastBrace = jsonCandidate.lastIndexOf('}')
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      jsonCandidate = jsonCandidate.slice(firstBrace, lastBrace + 1)
    }
  }

  const parsed = JSON.parse(jsonCandidate) as Record<string, unknown>

  const requestType = parsed.request_type
    ? normalizeRequestType(parsed.request_type)
    : fallback.request_type

  const summary =
    typeof parsed.summary === 'string' && parsed.summary.trim().length > 0
      ? parsed.summary.trim()
      : fallback.summary

  const service =
    typeof parsed.service === 'string' && parsed.service.trim().length > 0
      ? parsed.service.trim()
      : parsed.service === null
        ? null
        : fallback.service

  const preferredDatetime =
    typeof parsed.preferred_datetime === 'string' &&
    parsed.preferred_datetime.trim().length > 0
      ? parsed.preferred_datetime.trim()
      : parsed.preferred_datetime === null
        ? null
        : fallback.preferred_datetime

  const callerName =
    typeof parsed.caller_name === 'string' && parsed.caller_name.trim().length > 0
      ? parsed.caller_name.trim()
      : parsed.caller_name === null
        ? null
        : fallback.caller_name

  const intent =
    typeof parsed.intent === 'string' && parsed.intent.trim().length > 0
      ? parsed.intent.trim()
      : REQUEST_TYPE_LABELS[requestType]

  const actionItems = Array.isArray(parsed.action_items)
    ? parsed.action_items
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
    : fallback.action_items

  const rawConfidence =
    typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
      ? parsed.confidence
      : fallback.confidence
  const confidence = Math.max(0, Math.min(1, rawConfidence))

  return {
    summary,
    request_type: requestType,
    service,
    preferred_datetime: preferredDatetime,
    caller_name: callerName,
    intent,
    action_items: actionItems.length > 0 ? actionItems : fallback.action_items,
    confidence,
    provider: 'claude',
  }
}

export interface ClaudeCallSummarizerOptions {
  apiKey?: string
  model?: string
  endpoint?: string
  fetchImpl?: typeof fetch
}

export class ClaudeCallSummarizer implements CallSummarizer {
  readonly name = 'claude'
  private readonly apiKey: string
  private readonly model: string
  private readonly endpoint: string
  private readonly fetchImpl: typeof fetch
  private readonly fallback = new FallbackHeuristicSummarizer()

  constructor(options: ClaudeCallSummarizerOptions = {}) {
    this.apiKey = (options.apiKey ?? process.env.ANTHROPIC_API_KEY ?? '').trim()
    this.model = options.model ?? 'claude-3-5-haiku-latest'
    this.endpoint = options.endpoint ?? 'https://api.anthropic.com/v1/messages'
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch
  }

  async summarize(input: CallSummarizerInput): Promise<CallSummaryResult> {
    if (!this.apiKey) {
      throw new Error('ANTHROPIC_API_KEY is not configured for Claude summarization.')
    }

    const fallbackResult = await this.fallback.summarize(input)

    const systemPrompt = [
      'You are the Maison salon Control Tower AI assistant.',
      'Analyze a phone call transcript and return ONLY a valid JSON object with keys:',
      'summary (string, 1-2 crisp operational sentences),',
      'request_type (one of: new_booking, change_time, change_therapist, store_credit, inquiry, other),',
      'service (string or null),',
      'preferred_datetime (string or null),',
      'caller_name (string or null),',
      'intent (short 2-4 word label),',
      'action_items (array of concise strings),',
      'confidence (number between 0 and 1).',
      'Never include extra commentary outside the JSON.',
    ].join(' ')

    const userMessage = [
      `Direction: ${input.direction}`,
      `Caller phone: ${input.callerPhone}`,
      input.callerName ? `Known caller name: ${input.callerName}` : null,
      typeof input.durationSeconds === 'number'
        ? `Duration: ${input.durationSeconds}s`
        : null,
      '',
      'Transcript:',
      input.transcript,
    ]
      .filter((line): line is string => line !== null)
      .join('\n')

    const response = await this.fetchImpl(this.endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 512,
        temperature: 0,
        system: systemPrompt,
        messages: [{ role: 'user', content: userMessage }],
      }),
    })

    if (!response.ok) {
      const errBody = await response.text().catch(() => '')
      throw new Error(
        `Anthropic API error (${response.status}): ${errBody.slice(0, 200)}`,
      )
    }

    const body = (await response.json()) as {
      content?: Array<{ type?: string; text?: string }>
    }

    const textBlock = body.content?.find((block) => block.type === 'text')?.text
    if (!textBlock) {
      throw new Error('Anthropic API returned no text content.')
    }

    return parseClaudeExtractionJson(textBlock, fallbackResult)
  }
}

export interface AnalyzeCallInputParams {
  direction: CallDirection
  caller_phone: string
  caller_name?: string | null
  duration_seconds?: number | null
  transcript?: string | null
  summary?: string | null
  request_type?: RequestType | null
  service?: string | null
  preferred_datetime?: string | null
  audioBuffer?: Uint8Array | null
  audioUrl?: string | null
  audioFilename?: string | null
  audioMediaType?: string | null
}

export interface AnalyzeCallOptions {
  transcriptionProvider?: TranscriptionProvider
  summarizer?: CallSummarizer
  openAiApiKey?: string
  anthropicApiKey?: string
  forceSummarize?: boolean
  fetchImpl?: typeof fetch
}

export interface AnalyzeCallOutput {
  transcript: string | null
  durationSeconds: number | null
  extraction: CallSummaryResult
  transcriptionProvider: string | null
  warnings: string[]
}

/**
 * Orchestrates optional audio transcription + AI summarization + structured extraction.
 * Gracefully degrades to FallbackHeuristicSummarizer when ANTHROPIC_API_KEY is unset.
 */
export async function analyzeCallInput(
  input: AnalyzeCallInputParams,
  options: AnalyzeCallOptions = {},
): Promise<AnalyzeCallOutput> {
  const warnings: string[] = []
  let transcript = input.transcript?.trim() || null
  let durationSeconds =
    typeof input.duration_seconds === 'number' ? input.duration_seconds : null
  let transcriptionProviderName: string | null = null

  const hasAudio =
    Boolean(input.audioBuffer && input.audioBuffer.byteLength > 0) ||
    Boolean(input.audioUrl)

  // 1. Transcribe audio if no transcript was provided
  if (!transcript && hasAudio) {
    const openAiKey = (
      options.openAiApiKey ??
      process.env.OPENAI_API_KEY ??
      ''
    ).trim()

    const transcriber =
      options.transcriptionProvider ??
      (openAiKey
        ? new OpenAiWhisperProvider({
            apiKey: openAiKey,
            fetchImpl: options.fetchImpl,
          })
        : null)

    if (transcriber) {
      try {
        const result = await transcriber.transcribe({
          audioBuffer: input.audioBuffer ?? undefined,
          audioUrl: input.audioUrl ?? undefined,
          filename: input.audioFilename ?? undefined,
          mediaType: input.audioMediaType ?? undefined,
        })
        if (result.transcript) {
          transcript = result.transcript
        }
        if (durationSeconds === null && typeof result.durationSeconds === 'number') {
          durationSeconds = result.durationSeconds
        }
        transcriptionProviderName = result.provider
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        warnings.push(`Transcription failed: ${msg}`)
      }
    } else {
      warnings.push(
        'Audio attached without transcript; set OPENAI_API_KEY to enable Whisper transcription.',
      )
    }
  }

  const heuristic = new FallbackHeuristicSummarizer()
  const prebuiltSummary = !options.forceSummarize
    ? input.summary?.trim() || null
    : null

  // 2. Summarize & extract structured task fields
  let extraction: CallSummaryResult

  if (prebuiltSummary) {
    const baseExtraction = await heuristic.summarize({
      transcript: transcript || prebuiltSummary,
      direction: input.direction,
      callerPhone: input.caller_phone,
      callerName: input.caller_name,
      durationSeconds,
    })
    extraction = {
      ...baseExtraction,
      summary: prebuiltSummary,
      provider: 'prebuilt',
    }
  } else if (transcript) {
    const anthropicKey = (
      options.anthropicApiKey ??
      process.env.ANTHROPIC_API_KEY ??
      ''
    ).trim()

    const summarizer =
      options.summarizer ??
      (anthropicKey
        ? new ClaudeCallSummarizer({
            apiKey: anthropicKey,
            fetchImpl: options.fetchImpl,
          })
        : heuristic)

    try {
      extraction = await summarizer.summarize({
        transcript,
        direction: input.direction,
        callerPhone: input.caller_phone,
        callerName: input.caller_name,
        durationSeconds,
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      warnings.push(`Primary summarizer failed, fell back to heuristics: ${msg}`)
      extraction = await heuristic.summarize({
        transcript,
        direction: input.direction,
        callerPhone: input.caller_phone,
        callerName: input.caller_name,
        durationSeconds,
      })
    }
  } else {
    const callerLabel =
      input.caller_name?.trim() ||
      formatPhone(input.caller_phone) ||
      input.caller_phone
    const directionText = input.direction === 'inbound' ? 'Incoming' : 'Outgoing'
    extraction = {
      summary: hasAudio
        ? `${directionText} call with ${callerLabel}. Recording saved; transcript unavailable.`
        : `${directionText} call with ${callerLabel}. No transcript or recording attached.`,
      request_type: REQUEST_TYPE.OTHER,
      service: null,
      preferred_datetime: null,
      caller_name: input.caller_name?.trim() || null,
      intent: REQUEST_TYPE_LABELS[REQUEST_TYPE.OTHER],
      action_items: [`Follow up with ${callerLabel}.`],
      confidence: 0.4,
      provider: 'heuristic',
    }
  }

  // 3. Apply explicit caller overrides from webhook payload / manual form
  const finalRequestType = input.request_type ?? extraction.request_type
  extraction = {
    ...extraction,
    request_type: finalRequestType,
    intent:
      input.request_type && input.request_type !== extraction.request_type
        ? REQUEST_TYPE_LABELS[finalRequestType]
        : extraction.intent,
    service:
      input.service !== undefined && input.service !== null && input.service.trim()
        ? input.service.trim()
        : extraction.service,
    preferred_datetime:
      input.preferred_datetime !== undefined &&
      input.preferred_datetime !== null &&
      input.preferred_datetime.trim()
        ? input.preferred_datetime.trim()
        : extraction.preferred_datetime,
    caller_name:
      input.caller_name?.trim() || extraction.caller_name || null,
  }

  return {
    transcript,
    durationSeconds,
    extraction,
    transcriptionProvider: transcriptionProviderName,
    warnings,
  }
}
