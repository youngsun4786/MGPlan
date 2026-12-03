const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me'
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
const MAX_BODY_CHARS = 16000
const DEFAULT_MAX_MESSAGES = 12
const DEFAULT_SWEEP_BUDGET_MS = 20000
const DEFAULT_MIN_CONFIDENCE = 0.65

export interface GmailConfig {
  clientId: string
  clientSecret: string
  refreshToken: string
  userEmail: string | null
  customQuery: string | null
  processedLabel: string | null
  maxMessages: number
  budgetMs: number
  minConfidence: number
}

export interface GmailHeader {
  name?: string
  value?: string
}

export interface GmailMessagePartBody {
  size?: number
  data?: string
  attachmentId?: string
}

export interface GmailMessagePart {
  partId?: string
  mimeType?: string
  filename?: string
  headers?: GmailHeader[]
  body?: GmailMessagePartBody
  parts?: GmailMessagePart[]
}

export interface GmailRawMessage {
  id: string
  threadId?: string
  labelIds?: string[]
  snippet?: string
  internalDate?: string
  payload?: GmailMessagePart
}

export interface GoDaddyFormFields {
  isGoDaddyForm: boolean
  name: string | null
  email: string | null
  phone: string | null
  message: string | null
  service: string | null
  preferredDatetime: string | null
}

export interface ParsedGmailMessage {
  gmailMessageId: string
  gmailThreadId: string | null
  receivedAt: string
  senderName: string | null
  senderEmail: string
  replyToName: string | null
  replyToEmail: string | null
  subject: string
  snippet: string
  bodyText: string
  hasAttachments: boolean
  attachmentNames: string[]
  listUnsubscribe: string | null
  autoSubmitted: string | null
  precedence: string | null
  labelIds: string[]
  goDaddyForm: GoDaddyFormFields
}

export interface GmailListMessageRef {
  id: string
  threadId?: string
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback
  const n = Number.parseInt(raw.trim(), 10)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

function parseConfidence(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback
  const n = Number.parseFloat(raw.trim())
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : fallback
}

export function getGmailConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): GmailConfig | null {
  const clientId = (env.GMAIL_CLIENT_ID ?? '').trim()
  const clientSecret = (env.GMAIL_CLIENT_SECRET ?? '').trim()
  const refreshToken = (env.GMAIL_REFRESH_TOKEN ?? '').trim()

  if (!clientId || !clientSecret || !refreshToken) {
    return null
  }

  return {
    clientId,
    clientSecret,
    refreshToken,
    userEmail: (env.GMAIL_USER_EMAIL ?? '').trim().toLowerCase() || null,
    customQuery: (env.GMAIL_SWEEP_QUERY ?? '').trim() || null,
    processedLabel: (env.GMAIL_PROCESSED_LABEL ?? '').trim() || null,
    maxMessages: Math.min(
      50,
      parsePositiveInt(env.GMAIL_SWEEP_MAX_MESSAGES, DEFAULT_MAX_MESSAGES),
    ),
    budgetMs: parsePositiveInt(env.GMAIL_SWEEP_BUDGET_MS, DEFAULT_SWEEP_BUDGET_MS),
    minConfidence: parseConfidence(env.GMAIL_MIN_CONFIDENCE, DEFAULT_MIN_CONFIDENCE),
  }
}

export function isGmailConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return getGmailConfigFromEnv(env) !== null
}

/**
 * Exchanges the server-side Gmail OAuth2 refresh token for a short-lived access token.
 */
export async function refreshGmailAccessToken(
  config: Pick<GmailConfig, 'clientId' | 'clientSecret' | 'refreshToken'>,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<{ accessToken: string; expiresIn: number }> {
  const params = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: config.refreshToken,
    grant_type: 'refresh_token',
  })

  const response = await fetchImpl(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  })

  if (!response.ok) {
    const errText = await response.text().catch(() => '')
    throw new Error(
      `Gmail OAuth2 token refresh failed (${response.status}): ${errText.slice(0, 220)}`,
    )
  }

  const data = (await response.json()) as {
    access_token?: string
    expires_in?: number
  }

  if (!data.access_token) {
    throw new Error('Gmail OAuth2 token endpoint did not return an access_token.')
  }

  return {
    accessToken: data.access_token,
    expiresIn: typeof data.expires_in === 'number' ? data.expires_in : 3600,
  }
}

/**
 * Builds the Gmail search query for a 30-minute sweep with a 15-minute overlap buffer
 * so messages arriving near a sweep boundary are never skipped.
 */
export function buildSweepQuery(
  lastSweepStartedAt?: string | null,
  customQuery?: string | null,
  nowMs: number = Date.now(),
): string {
  const baseFilter =
    customQuery && customQuery.trim().length > 0
      ? customQuery.trim()
      : 'in:inbox -in:sent -in:drafts -in:spam -in:trash'

  if (/\b(after|newer_than):/i.test(baseFilter)) {
    return baseFilter
  }

  if (lastSweepStartedAt) {
    const parsed = Date.parse(lastSweepStartedAt)
    if (Number.isFinite(parsed)) {
      const twoDaysAgoMs = nowMs - 48 * 60 * 60 * 1000
      const bufferedMs = Math.max(twoDaysAgoMs, parsed - 15 * 60 * 1000)
      const afterUnix = Math.floor(bufferedMs / 1000)
      return `${baseFilter} after:${afterUnix}`
    }
  }

  return `${baseFilter} newer_than:2d`
}

export async function listGmailMessages(
  accessToken: string,
  query: string,
  maxResults: number = DEFAULT_MAX_MESSAGES,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<GmailListMessageRef[]> {
  const url = new URL(`${GMAIL_API_BASE}/messages`)
  url.searchParams.set('q', query)
  url.searchParams.set('maxResults', String(Math.max(1, Math.min(50, maxResults))))

  const response = await fetchImpl(url.toString(), {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  })

  if (!response.ok) {
    const errText = await response.text().catch(() => '')
    throw new Error(
      `Gmail messages.list failed (${response.status}): ${errText.slice(0, 220)}`,
    )
  }

  const payload = (await response.json()) as {
    messages?: GmailListMessageRef[]
  }

  return Array.isArray(payload.messages) ? payload.messages : []
}

export async function fetchGmailMessage(
  accessToken: string,
  messageId: string,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<GmailRawMessage> {
  const url = `${GMAIL_API_BASE}/messages/${encodeURIComponent(messageId)}?format=full`
  const response = await fetchImpl(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  })

  if (!response.ok) {
    const errText = await response.text().catch(() => '')
    throw new Error(
      `Gmail messages.get(${messageId}) failed (${response.status}): ${errText.slice(0, 220)}`,
    )
  }

  return (await response.json()) as GmailRawMessage
}

/**
 * Optionally adds a Gmail label to a processed message when GMAIL_PROCESSED_LABEL is set
 * and the token includes gmail.modify scope. Safe no-op if labelName is empty.
 */
export async function applyGmailLabel(
  accessToken: string,
  messageId: string,
  labelName: string,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<void> {
  const target = labelName.trim()
  if (!target) return

  const labelsRes = await fetchImpl(`${GMAIL_API_BASE}/labels`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!labelsRes.ok) return

  const labelsData = (await labelsRes.json()) as {
    labels?: Array<{ id?: string; name?: string }>
  }
  let labelId = labelsData.labels?.find(
    (l) => l.name?.toLowerCase() === target.toLowerCase(),
  )?.id

  if (!labelId) {
    const createRes = await fetchImpl(`${GMAIL_API_BASE}/labels`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        name: target,
        labelListVisibility: 'labelShow',
        messageListVisibility: 'show',
      }),
    })
    if (!createRes.ok) return
    const created = (await createRes.json()) as { id?: string }
    labelId = created.id
  }

  if (!labelId) return

  await fetchImpl(
    `${GMAIL_API_BASE}/messages/${encodeURIComponent(messageId)}/modify`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ addLabelIds: [labelId] }),
    },
  )
}

/**
 * Decodes Gmail's URL-safe base64 payload into UTF-8 text.
 */
export function decodeBase64Url(encoded: string): string {
  if (!encoded) return ''
  const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  return Buffer.from(padded, 'base64').toString('utf8')
}

/**
 * Converts HTML email bodies into readable plain text while stripping scripts/styles.
 */
export function stripHtmlToText(html: string): string {
  if (!html) return ''
  const withoutBlocks = html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<head[\s\S]*?<\/head>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/tr|\/li|\/h[1-6])\b[^>]*>/gi, '\n')
    .replace(/<\/td>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')

  const decoded = withoutBlocks
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))

  return decoded
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

/**
 * Parses RFC-5322 From / Reply-To headers such as `"Jane Kim" <jane@example.com>`.
 */
export function parseEmailAddressHeader(raw: string | null | undefined): {
  name: string | null
  email: string | null
} {
  if (!raw || !raw.trim()) {
    return { name: null, email: null }
  }

  const trimmed = raw.trim()
  const angleMatch = /^(.*?)<([^<>@\s]+@[^<>@\s]+)>/.exec(trimmed)
  if (angleMatch) {
    const rawName = angleMatch[1]
      .trim()
      .replace(/^["']+|["']+$/g, '')
      .trim()
    return {
      name: rawName || null,
      email: angleMatch[2].trim().toLowerCase(),
    }
  }

  const plainEmailMatch = /([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i.exec(trimmed)
  if (plainEmailMatch) {
    return {
      name: null,
      email: plainEmailMatch[1].trim().toLowerCase(),
    }
  }

  return { name: null, email: null }
}

function getHeader(headers: GmailHeader[] | undefined, name: string): string | null {
  if (!headers) return null
  const lower = name.toLowerCase()
  const found = headers.find((h) => h.name?.toLowerCase() === lower)
  return found?.value?.trim() || null
}

function collectMimeParts(
  part: GmailMessagePart | undefined,
  acc: {
    plainTexts: string[]
    htmlTexts: string[]
    attachments: string[]
  },
): void {
  if (!part) return

  const mime = (part.mimeType ?? '').toLowerCase()
  const filename = (part.filename ?? '').trim()

  if (filename) {
    acc.attachments.push(filename)
  }

  if (part.body?.data && !filename) {
    if (mime === 'text/plain' || (!mime && !part.parts)) {
      acc.plainTexts.push(decodeBase64Url(part.body.data))
    } else if (mime === 'text/html') {
      acc.htmlTexts.push(decodeBase64Url(part.body.data))
    }
  }

  if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      collectMimeParts(child, acc)
    }
  }
}

function extractLabeledField(text: string, labels: string[]): string | null {
  for (const label of labels) {
    const regex = new RegExp(
      `(?:^|\\n)\\s*${label}\\s*[:\\-]\\s*([^\\n]+)`,
      'i',
    )
    const match = regex.exec(text)
    if (match && match[1].trim()) {
      return match[1].trim()
    }
  }
  return null
}

function extractMultilineMessage(text: string): string | null {
  const match =
    /(?:^|\n)\s*(?:message|comments?|details?|inquiry|notes?|how can we help\??)\s*[:\-]\s*([\s\S]+?)(?=\n\s*(?:sent from|submitted on|this email was sent|powered by godaddy|unsubscribe|---|$))/i.exec(
      text,
    )
  if (match && match[1].trim()) {
    return match[1].replace(/\s+/g, ' ').trim()
  }
  return null
}

/**
 * Detects GoDaddy Website Builder / Airo / Contact Form notification emails and
 * extracts the actual customer's Name, Email, Phone, Service, and Message.
 */
export function parseGoDaddyFormSubmission(params: {
  senderEmail: string
  senderName: string | null
  replyToEmail: string | null
  replyToName: string | null
  subject: string
  bodyText: string
}): GoDaddyFormFields {
  const senderLower = params.senderEmail.toLowerCase()
  const subjectLower = params.subject.toLowerCase()
  const bodyLower = params.bodyText.toLowerCase()

  const isGoDaddySender =
    senderLower.includes('godaddy.com') ||
    senderLower.includes('secureserver.net') ||
    senderLower.includes('godaddysites.com') ||
    (params.senderName ?? '').toLowerCase().includes('godaddy')

  const hasFormSubject =
    /\b(new form submission|contact form|website inquiry|new message from|you have a new message|new contact|form submission|appointment request from)\b/i.test(
      subjectLower,
    )

  const hasFormBodySignature =
    bodyLower.includes('godaddy') ||
    bodyLower.includes('submitted via your website') ||
    bodyLower.includes('contact us form') ||
    (/(?:^|\n)\s*name\s*:/i.test(params.bodyText) &&
      /(?:^|\n)\s*(?:email|phone|message)\s*:/i.test(params.bodyText))

  const isGoDaddyForm =
    (isGoDaddySender && (hasFormSubject || hasFormBodySignature)) ||
    (hasFormSubject && hasFormBodySignature)

  if (!isGoDaddyForm) {
    return {
      isGoDaddyForm: false,
      name: null,
      email: null,
      phone: null,
      message: null,
      service: null,
      preferredDatetime: null,
    }
  }

  const name =
    extractLabeledField(params.bodyText, [
      'full name',
      'your name',
      'client name',
      'customer name',
      'name',
    ]) ||
    params.replyToName ||
    null

  const rawEmail =
    extractLabeledField(params.bodyText, ['email address', 'e-mail', 'email']) ||
    params.replyToEmail ||
    null
  const emailParsed = parseEmailAddressHeader(rawEmail)

  const phone =
    extractLabeledField(params.bodyText, [
      'phone number',
      'mobile',
      'telephone',
      'tel',
      'phone',
    ]) || null

  const service =
    extractLabeledField(params.bodyText, [
      'service',
      'treatment',
      'massage type',
      'interested in',
    ]) || null

  const preferredDatetime =
    extractLabeledField(params.bodyText, [
      'preferred date(?:\\s*&\\s*time|\\s*and\\s*time)?',
      'preferred time',
      'appointment date',
      'date',
    ]) || null

  const message = extractMultilineMessage(params.bodyText)

  return {
    isGoDaddyForm: true,
    name,
    email: emailParsed.email ?? (rawEmail?.includes('@') ? rawEmail.toLowerCase() : null),
    phone,
    message,
    service,
    preferredDatetime,
  }
}

/**
 * Parses a raw Gmail REST v1 message into a normalized, text-only structure ready
 * for AI classification and Supabase persistence.
 */
export function parseGmailMessage(raw: GmailRawMessage): ParsedGmailMessage {
  const headers = raw.payload?.headers ?? []
  const fromHeader = parseEmailAddressHeader(getHeader(headers, 'From'))
  const replyToHeader = parseEmailAddressHeader(getHeader(headers, 'Reply-To'))
  const subject = getHeader(headers, 'Subject') ?? '(No Subject)'
  const dateHeader = getHeader(headers, 'Date')
  const listUnsubscribe = getHeader(headers, 'List-Unsubscribe')
  const autoSubmitted = getHeader(headers, 'Auto-Submitted')
  const precedence = getHeader(headers, 'Precedence')

  let receivedAtIso: string
  if (raw.internalDate && /^\d+$/.test(raw.internalDate)) {
    receivedAtIso = new Date(Number(raw.internalDate)).toISOString()
  } else if (dateHeader && Number.isFinite(Date.parse(dateHeader))) {
    receivedAtIso = new Date(Date.parse(dateHeader)).toISOString()
  } else {
    receivedAtIso = new Date().toISOString()
  }

  const partsAcc = {
    plainTexts: [] as string[],
    htmlTexts: [] as string[],
    attachments: [] as string[],
  }
  collectMimeParts(raw.payload, partsAcc)

  let bodyText = ''
  if (partsAcc.plainTexts.length > 0) {
    bodyText = partsAcc.plainTexts.join('\n\n').replace(/\r\n/g, '\n').trim()
  } else if (partsAcc.htmlTexts.length > 0) {
    bodyText = stripHtmlToText(partsAcc.htmlTexts.join('\n\n'))
  } else if (raw.snippet) {
    bodyText = raw.snippet.trim()
  }

  if (bodyText.length > MAX_BODY_CHARS) {
    bodyText = `${bodyText.slice(0, MAX_BODY_CHARS - 3).trimEnd()}...`
  }

  const senderEmail = fromHeader.email ?? 'unknown@sender.invalid'
  const senderName = fromHeader.name
  const attachmentNames = Array.from(new Set(partsAcc.attachments))

  const goDaddyForm = parseGoDaddyFormSubmission({
    senderEmail,
    senderName,
    replyToEmail: replyToHeader.email,
    replyToName: replyToHeader.name,
    subject,
    bodyText,
  })

  return {
    gmailMessageId: raw.id,
    gmailThreadId: raw.threadId ?? null,
    receivedAt: receivedAtIso,
    senderName,
    senderEmail,
    replyToName: replyToHeader.name,
    replyToEmail: replyToHeader.email,
    subject,
    snippet: (raw.snippet ?? bodyText.slice(0, 200)).trim(),
    bodyText,
    hasAttachments: attachmentNames.length > 0,
    attachmentNames,
    listUnsubscribe,
    autoSubmitted,
    precedence,
    labelIds: Array.isArray(raw.labelIds) ? raw.labelIds : [],
    goDaddyForm,
  }
}
