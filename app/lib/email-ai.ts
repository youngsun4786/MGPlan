import {
  EMAIL_CATEGORY,
  REQUEST_TYPE,
  TASK_SOURCE,
  type EmailCategory,
  type RequestType,
  type TaskSource,
} from '~/lib/constants'
import type { ParsedGmailMessage } from '~/lib/gmail'
import { emailClassificationSchema } from '~/lib/schemas'

export interface EmailAnalysisResult {
  is_business_relevant: boolean
  category: EmailCategory
  confidence: number
  relevance_reason: string
  summary: string
  request_type: RequestType
  source: TaskSource
  client_name: string | null
  client_email: string | null
  client_phone: string | null
  service: string | null
  preferred_datetime: string | null
  action_items: string[]
  provider: 'prefilter' | 'claude' | 'openai' | 'heuristic'
}

export interface EmailClassifier {
  readonly name: string
  classify(email: ParsedGmailMessage): Promise<EmailAnalysisResult>
}

export interface AnalyzeEmailOptions {
  classifier?: EmailClassifier
  anthropicApiKey?: string
  openAiApiKey?: string
  userEmail?: string | null
  fetchImpl?: typeof fetch
}

export interface AnalyzeEmailOutput {
  analysis: EmailAnalysisResult
  warnings: string[]
}

const VALID_REQUEST_TYPES = new Set<string>(Object.values(REQUEST_TYPE))
const VALID_CATEGORIES = new Set<string>(Object.values(EMAIL_CATEGORY))

function normalizeRequestType(value: unknown): RequestType {
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase()
    if (VALID_REQUEST_TYPES.has(lower)) return lower as RequestType
  }
  return REQUEST_TYPE.OTHER
}

function normalizeCategory(value: unknown): EmailCategory {
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase()
    if (VALID_CATEGORIES.has(lower)) return lower as EmailCategory
  }
  return EMAIL_CATEGORY.NON_BUSINESS
}

function extractPhoneFromText(text: string): string | null {
  const match =
    /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/.exec(text)
  return match ? match[0].trim() : null
}

function extractServiceFromText(text: string): string | null {
  const durationMatch =
    /\b(\d{2,3}\s*(?:-|\s)?(?:min(?:ute)?s?|hr|hour)\s+(?:deep\s+tissue|swedish|hot\s+stone|aromatherapy|thai|foot|couples?|prenatal|lymphatic|reflexology|sports|relaxation|facial)?\s*(?:massage|facial|treatment|session)?)\b/i.exec(
      text,
    )
  if (durationMatch) {
    return durationMatch[1].replace(/\s+/g, ' ').trim()
  }

  const namedMatch =
    /\b(deep\s+tissue(?:\s+massage)?|swedish(?:\s+massage)?|hot\s+stone(?:\s+massage)?|aromatherapy(?:\s+massage)?|thai\s+massage|foot\s+massage|couples?\s+massage|prenatal\s+massage|lymphatic(?:\s+drainage)?|reflexology|sports\s+massage|facial(?:\s+treatment)?|head\s+spa|acupuncture)\b/i.exec(
      text,
    )
  if (namedMatch) {
    return namedMatch[1].replace(/\s+/g, ' ').trim()
  }

  return null
}

function extractPoNumber(text: string): string | null {
  const match =
    /\b(?:purchase\s+order|p\.?o\.?)\s*(?:#|no\.?|number)?\s*[:#-]?\s*([A-Z0-9-]{3,24})\b/i.exec(
      text,
    )
  return match ? `PO #${match[1].trim()}` : null
}

function extractPreferredDatetime(text: string): string | null {
  const isoMatch = /\b(\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2})?)\b/.exec(text)
  if (isoMatch) return isoMatch[1]

  const dayTimeMatch =
    /\b((?:today|tomorrow|this\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|next\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?:\s+(?:morning|afternoon|evening|at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?))?)\b/i.exec(
      text,
    )
  if (dayTimeMatch) {
    return dayTimeMatch[1].replace(/\s+/g, ' ').trim()
  }

  const monthDayMatch =
    /\b((?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:\s+at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm))?)\b/i.exec(
      text,
    )
  if (monthDayMatch) {
    return monthDayMatch[1].replace(/\s+/g, ' ').trim()
  }

  return null
}

function hasStrongPurchaseOrderSignal(text: string): boolean {
  return /\b(purchase\s+order|p\.?o\.?\s*#|po\s+number|wholesale\s+order|supply\s+order|invoice\s+#?\d+|backorder|shipment\s+confirmation|delivery\s+schedule|order\s+confirmation\s+for\s+maison)\b/i.test(
    text,
  )
}

function hasStrongCustomerSpaSignal(text: string): boolean {
  return (
    /\b(book(?:ing)?|appointment|reschedule|cancel\s+(?:my\s+)?appointment|therapist|massage|facial|spa|store\s*credit|gift\s*card|voucher|package|availability|couples?|deep\s+tissue|swedish|hot\s+stone|rmt|insurance\s+receipt)\b/i.test(
      text,
    ) || /(예약|마사지|관리사|시간\s*변경|선불|크레딧|회원권|문의)/.test(text)
  )
}

function isAutomatedNoiseSender(senderEmail: string): boolean {
  const lower = senderEmail.toLowerCase()
  return (
    lower.startsWith('mailer-daemon@') ||
    lower.startsWith('postmaster@') ||
    lower.includes('accounts.google.com') ||
    lower.includes('facebookmail.com') ||
    lower.includes('linkedin.com') ||
    lower.includes('twitter.com') ||
    lower.includes('x.com') ||
    lower.includes('instagram.com') ||
    lower.includes('pinterest.com') ||
    lower.includes('tiktok.com') ||
    lower.includes('mailchimp.com') ||
    lower.includes('constantcontact.com') ||
    lower.includes('substack.com') ||
    lower.includes('medium.com') ||
    lower.includes('redditmail.com') ||
    lower.includes('quora.com') ||
    lower.includes('github.com')
  )
}

function deriveClientNameFromEmail(email: string): string {
  const localPart = email.split('@')[0] ?? 'Email Contact'
  const words = localPart
    .replace(/[._+-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
  return words.join(' ') || 'Email Contact'
}

/**
 * Fast deterministic Stage-1 filter that drops obvious bulk/automated non-business
 * mail before calling an LLM, while never dropping GoDaddy forms or strong PO signals.
 */
export function preFilterEmail(
  email: ParsedGmailMessage,
  userEmail?: string | null,
): EmailAnalysisResult | null {
  // Never drop GoDaddy / website form notifications in pre-filter
  if (email.goDaddyForm.isGoDaddyForm) {
    return null
  }

  const senderLower = email.senderEmail.toLowerCase()
  const combinedText = `${email.subject}\n${email.bodyText.slice(0, 2000)}`

  // 1. Self-sent email
  if (userEmail && senderLower === userEmail.trim().toLowerCase()) {
    return {
      is_business_relevant: false,
      category: EMAIL_CATEGORY.NON_BUSINESS,
      confidence: 0.99,
      relevance_reason: 'Sent from Maison work mailbox itself.',
      summary: `Internal/self-sent email: ${email.subject}`,
      request_type: REQUEST_TYPE.OTHER,
      source: TASK_SOURCE.GMAIL,
      client_name: null,
      client_email: email.senderEmail,
      client_phone: null,
      service: null,
      preferred_datetime: null,
      action_items: [],
      provider: 'prefilter',
    }
  }

  // 2. Delivery bounces & automated social/security alerts
  if (isAutomatedNoiseSender(senderLower)) {
    return {
      is_business_relevant: false,
      category: EMAIL_CATEGORY.NON_BUSINESS,
      confidence: 0.97,
      relevance_reason: 'Automated platform alert, bounce, or social notification.',
      summary: `Automated alert: ${email.subject}`,
      request_type: REQUEST_TYPE.OTHER,
      source: TASK_SOURCE.GMAIL,
      client_name: null,
      client_email: email.senderEmail,
      client_phone: null,
      service: null,
      preferred_datetime: null,
      action_items: [],
      provider: 'prefilter',
    }
  }

  // 3. Bulk newsletters / promotions (unless strong purchase order or invoice signal)
  const hasBulkHeader =
    Boolean(email.listUnsubscribe) ||
    /\b(bulk|list|junk)\b/i.test(email.precedence ?? '') ||
    email.labelIds.includes('CATEGORY_PROMOTIONS') ||
    email.labelIds.includes('CATEGORY_SOCIAL') ||
    email.labelIds.includes('CATEGORY_FORUMS')

  if (hasBulkHeader && !hasStrongPurchaseOrderSignal(combinedText)) {
    return {
      is_business_relevant: false,
      category: EMAIL_CATEGORY.NON_BUSINESS,
      confidence: 0.93,
      relevance_reason: 'Bulk marketing, newsletter, or promotional mailing list.',
      summary: `Marketing/newsletter skipped: ${email.subject}`,
      request_type: REQUEST_TYPE.OTHER,
      source: TASK_SOURCE.GMAIL,
      client_name: null,
      client_email: email.senderEmail,
      client_phone: null,
      service: null,
      preferred_datetime: null,
      action_items: [],
      provider: 'prefilter',
    }
  }

  return null
}

function buildConciseSummary(subject: string, bodyText: string): string {
  const cleanedBody = bodyText.replace(/\s+/g, ' ').trim()
  if (!cleanedBody) return subject.slice(0, 220)
  const sentences = cleanedBody.split(/(?<=[.!?])\s+/).filter(Boolean)
  let candidate = sentences.slice(0, 2).join(' ')
  if (candidate.length < 25 && subject) {
    candidate = `${subject} — ${candidate}`
  }
  if (candidate.length > 240) {
    candidate = `${candidate.slice(0, 237).trimEnd()}...`
  }
  return candidate
}

/**
 * Deterministic, zero-network heuristic email classifier used in unit tests,
 * local dev without LLM keys, and automatic fallback on API errors.
 */
export class FallbackHeuristicEmailClassifier implements EmailClassifier {
  readonly name = 'heuristic'

  async classify(email: ParsedGmailMessage): Promise<EmailAnalysisResult> {
    const combined = `${email.subject}\n${email.bodyText}`
    const lower = combined.toLowerCase()
    const isForm = email.goDaddyForm.isGoDaddyForm

    const contactName =
      email.goDaddyForm.name ||
      email.replyToName ||
      email.senderName ||
      deriveClientNameFromEmail(email.goDaddyForm.email ?? email.replyToEmail ?? email.senderEmail)
    const contactEmail =
      email.goDaddyForm.email || email.replyToEmail || email.senderEmail
    const contactPhone =
      email.goDaddyForm.phone || extractPhoneFromText(email.bodyText)
    const service =
      email.goDaddyForm.service || extractServiceFromText(combined) || extractPoNumber(combined)
    const preferredDatetime =
      email.goDaddyForm.preferredDatetime || extractPreferredDatetime(combined)

    // 1. Website form submission (GoDaddy)
    if (isForm) {
      const formMsg = email.goDaddyForm.message || email.bodyText
      const formLower = `${email.subject} ${formMsg}`.toLowerCase()
      let requestType: RequestType = REQUEST_TYPE.INQUIRY
      if (/\b(store\s*credit|gift\s*card|prepaid|balance)\b/.test(formLower)) {
        requestType = REQUEST_TYPE.STORE_CREDIT
      } else if (/\b(change\s+therapist|different\s+therapist|switch\s+therapist)\b/.test(formLower)) {
        requestType = REQUEST_TYPE.CHANGE_THERAPIST
      } else if (/\b(reschedule|change\s+time|cancel|move\s+my)\b/.test(formLower)) {
        requestType = REQUEST_TYPE.CHANGE_TIME
      } else if (/\b(book|booking|appointment|schedule|massage|facial|couples?)\b/.test(formLower)) {
        requestType = REQUEST_TYPE.NEW_BOOKING
      }

      return {
        is_business_relevant: true,
        category: EMAIL_CATEGORY.WEBSITE_FORM,
        confidence: 0.94,
        relevance_reason: 'Website contact/booking form submitted via GoDaddy.',
        summary: buildConciseSummary(email.subject, formMsg),
        request_type: requestType,
        source: TASK_SOURCE.WEBSITE_FORM,
        client_name: contactName,
        client_email: contactEmail,
        client_phone: contactPhone,
        service,
        preferred_datetime: preferredDatetime,
        action_items: [`Reply to website form inquiry from ${contactName}.`],
        provider: 'heuristic',
      }
    }

    // 2. Purchase order / supplier invoice / vendor delivery
    if (hasStrongPurchaseOrderSignal(combined)) {
      const poRef = extractPoNumber(combined)
      return {
        is_business_relevant: true,
        category: EMAIL_CATEGORY.PURCHASE_ORDER,
        confidence: 0.88,
        relevance_reason: 'Purchase order, supplier invoice, or inventory shipment for the shop.',
        summary: buildConciseSummary(email.subject, email.bodyText),
        request_type: REQUEST_TYPE.PURCHASE_ORDER,
        source: TASK_SOURCE.GMAIL,
        client_name: contactName,
        client_email: contactEmail,
        client_phone: contactPhone,
        service: poRef || email.subject.slice(0, 80),
        preferred_datetime: preferredDatetime,
        action_items: [`Review purchase order / supplier notice: ${email.subject}`],
        provider: 'heuristic',
      }
    }

    // 3. Direct customer booking / reschedule / store credit / inquiry
    if (
      /\b(store\s*credit|gift\s*card|credit\s*balance|prepaid|wallet\s*pass)\b/.test(lower) ||
      /(선불|적립|크레딧|회원권|잔액)/.test(combined)
    ) {
      return {
        is_business_relevant: true,
        category: EMAIL_CATEGORY.STORE_CREDIT,
        confidence: 0.85,
        relevance_reason: 'Customer email regarding store credit or gift card balance.',
        summary: buildConciseSummary(email.subject, email.bodyText),
        request_type: REQUEST_TYPE.STORE_CREDIT,
        source: TASK_SOURCE.GMAIL,
        client_name: contactName,
        client_email: contactEmail,
        client_phone: contactPhone,
        service,
        preferred_datetime: preferredDatetime,
        action_items: [`Review store credit request from ${contactName}.`],
        provider: 'heuristic',
      }
    }

    if (
      /\b(change\s+therapist|different\s+therapist|switch\s+therapist|request\s+therapist)\b/.test(
        lower,
      ) ||
      /(관리사|테라피스트|선생님\s*변경)/.test(combined)
    ) {
      return {
        is_business_relevant: true,
        category: EMAIL_CATEGORY.CUSTOMER_BOOKING,
        confidence: 0.86,
        relevance_reason: 'Customer requested a therapist change via email.',
        summary: buildConciseSummary(email.subject, email.bodyText),
        request_type: REQUEST_TYPE.CHANGE_THERAPIST,
        source: TASK_SOURCE.GMAIL,
        client_name: contactName,
        client_email: contactEmail,
        client_phone: contactPhone,
        service,
        preferred_datetime: preferredDatetime,
        action_items: [`Update therapist preference for ${contactName}.`],
        provider: 'heuristic',
      }
    }

    if (
      /\b(reschedule|change\s+(the\s+)?time|move\s+(my|the)\s+appointment|cancel\s+(my|the)\s+(appointment|booking))\b/.test(
        lower,
      ) ||
      /(시간\s*변경|예약\s*변경|일정\s*변경|취소)/.test(combined)
    ) {
      return {
        is_business_relevant: true,
        category: EMAIL_CATEGORY.CUSTOMER_BOOKING,
        confidence: 0.87,
        relevance_reason: 'Customer requested an appointment reschedule or cancellation.',
        summary: buildConciseSummary(email.subject, email.bodyText),
        request_type: REQUEST_TYPE.CHANGE_TIME,
        source: TASK_SOURCE.GMAIL,
        client_name: contactName,
        client_email: contactEmail,
        client_phone: contactPhone,
        service,
        preferred_datetime: preferredDatetime,
        action_items: [`Update appointment time for ${contactName}.`],
        provider: 'heuristic',
      }
    }

    if (hasStrongCustomerSpaSignal(combined)) {
      const isBooking =
        /\b(book|booking|appointment|reserve|reservation|schedule\s+a|availability|slot)\b/.test(
          lower,
        ) || /(예약|받고\s*싶)/.test(combined)

      return {
        is_business_relevant: true,
        category: isBooking
          ? EMAIL_CATEGORY.CUSTOMER_BOOKING
          : EMAIL_CATEGORY.CUSTOMER_INQUIRY,
        confidence: isBooking ? 0.84 : 0.78,
        relevance_reason: isBooking
          ? 'Direct customer email requesting a spa booking.'
          : 'Direct customer inquiry about Maison services, pricing, or policies.',
        summary: buildConciseSummary(email.subject, email.bodyText),
        request_type: isBooking ? REQUEST_TYPE.NEW_BOOKING : REQUEST_TYPE.INQUIRY,
        source: TASK_SOURCE.GMAIL,
        client_name: contactName,
        client_email: contactEmail,
        client_phone: contactPhone,
        service,
        preferred_datetime: preferredDatetime,
        action_items: [`Respond to ${contactName} via email.`],
        provider: 'heuristic',
      }
    }

    // 4. Cold sales / spam / non-business default
    return {
      is_business_relevant: false,
      category: EMAIL_CATEGORY.NON_BUSINESS,
      confidence: 0.76,
      relevance_reason:
        'No direct customer request, website form, or shop purchase order detected.',
      summary: buildConciseSummary(email.subject, email.bodyText),
      request_type: REQUEST_TYPE.OTHER,
      source: TASK_SOURCE.GMAIL,
      client_name: null,
      client_email: contactEmail,
      client_phone: null,
      service: null,
      preferred_datetime: null,
      action_items: [],
      provider: 'heuristic',
    }
  }
}

const SYSTEM_PROMPT = [
  'You are the Maison (MaisonGlow Spa & Wellness) front-desk email triage assistant.',
  'Decide whether an incoming email is DIRECTLY relevant to running the shop and should become an actionable task for front-desk staff.',
  'Mark is_business_relevant=true ONLY for:',
  '(1) Website form submissions from GoDaddy / shop website (category: website_form),',
  '(2) Direct customer emails asking to book, reschedule, change therapist, cancel, ask about services/pricing/receipts, or store credit/gift cards (category: customer_booking, customer_inquiry, or store_credit),',
  '(3) Shop purchase orders, supplier invoices, wholesale supply orders, or urgent vendor/operations emails requiring staff action (category: purchase_order or vendor_ops).',
  'Mark is_business_relevant=false (category: non_business) for newsletters, marketing promos, cold B2B SEO/sales outreach, SaaS digests, social media alerts, automated security emails, or unrelated spam.',
  'For GoDaddy form submissions, NEVER set client_name to "GoDaddy" or client_email to a godaddy.com address — extract the actual customer name, email, and phone from the form fields.',
  'Return ONLY valid JSON with exact keys:',
  'is_business_relevant (boolean),',
  'category ("website_form"|"customer_booking"|"customer_inquiry"|"store_credit"|"purchase_order"|"vendor_ops"|"non_business"),',
  'confidence (number 0..1),',
  'relevance_reason (1 short sentence),',
  'summary (1-2 crisp operational sentences),',
  'request_type ("new_booking"|"change_time"|"change_therapist"|"store_credit"|"inquiry"|"purchase_order"|"other"),',
  'client_name (string or null),',
  'client_email (string or null),',
  'client_phone (string or null),',
  'service (string or null — treatment/service name, or PO # / supplier item summary for purchase orders),',
  'preferred_datetime (string or null),',
  'action_items (array of 1-3 short strings).',
].join(' ')

function buildEmailPromptMessage(email: ParsedGmailMessage): string {
  return [
    `From: ${email.senderName ? `${email.senderName} <${email.senderEmail}>` : email.senderEmail}`,
    email.replyToEmail
      ? `Reply-To: ${email.replyToName ? `${email.replyToName} <${email.replyToEmail}>` : email.replyToEmail}`
      : null,
    `Subject: ${email.subject}`,
    `Received: ${email.receivedAt}`,
    email.attachmentNames.length > 0
      ? `Attachments: ${email.attachmentNames.join(', ')}`
      : null,
    email.goDaddyForm.isGoDaddyForm
      ? `Detected GoDaddy Website Form Fields: name=${email.goDaddyForm.name ?? 'unknown'}, email=${email.goDaddyForm.email ?? 'unknown'}, phone=${email.goDaddyForm.phone ?? 'unknown'}`
      : null,
    '',
    'Email Body:',
    email.bodyText.slice(0, 6000),
  ]
    .filter((line): line is string => line !== null)
    .join('\n')
}

export function parseEmailAiJson(
  rawText: string,
  email: ParsedGmailMessage,
  fallback: EmailAnalysisResult,
  provider: 'claude' | 'openai',
): EmailAnalysisResult {
  const trimmed = rawText.trim()
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed)
  let candidate = fenced ? fenced[1].trim() : trimmed
  if (!candidate.startsWith('{')) {
    const first = candidate.indexOf('{')
    const last = candidate.lastIndexOf('}')
    if (first !== -1 && last > first) {
      candidate = candidate.slice(first, last + 1)
    }
  }

  const parsedRaw = JSON.parse(candidate) as Record<string, unknown>
  const normalizedInput = {
    is_business_relevant:
      typeof parsedRaw.is_business_relevant === 'boolean'
        ? parsedRaw.is_business_relevant
        : fallback.is_business_relevant,
    category: normalizeCategory(parsedRaw.category ?? fallback.category),
    confidence:
      typeof parsedRaw.confidence === 'number' && Number.isFinite(parsedRaw.confidence)
        ? Math.max(0, Math.min(1, parsedRaw.confidence))
        : fallback.confidence,
    relevance_reason:
      typeof parsedRaw.relevance_reason === 'string' && parsedRaw.relevance_reason.trim()
        ? parsedRaw.relevance_reason.trim()
        : fallback.relevance_reason,
    summary:
      typeof parsedRaw.summary === 'string' && parsedRaw.summary.trim()
        ? parsedRaw.summary.trim()
        : fallback.summary,
    request_type: normalizeRequestType(parsedRaw.request_type ?? fallback.request_type),
    client_name:
      typeof parsedRaw.client_name === 'string' && parsedRaw.client_name.trim()
        ? parsedRaw.client_name.trim()
        : null,
    client_email:
      typeof parsedRaw.client_email === 'string' && parsedRaw.client_email.trim()
        ? parsedRaw.client_email.trim().toLowerCase()
        : null,
    client_phone:
      typeof parsedRaw.client_phone === 'string' && parsedRaw.client_phone.trim()
        ? parsedRaw.client_phone.trim()
        : null,
    service:
      typeof parsedRaw.service === 'string' && parsedRaw.service.trim()
        ? parsedRaw.service.trim()
        : null,
    preferred_datetime:
      typeof parsedRaw.preferred_datetime === 'string' &&
      parsedRaw.preferred_datetime.trim()
        ? parsedRaw.preferred_datetime.trim()
        : null,
    action_items: Array.isArray(parsedRaw.action_items)
      ? parsedRaw.action_items
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .map((x) => x.trim())
      : fallback.action_items,
  }

  const validated = emailClassificationSchema.parse(normalizedInput)
  const isWebsiteForm =
    email.goDaddyForm.isGoDaddyForm || validated.category === EMAIL_CATEGORY.WEBSITE_FORM

  // Guard against GoDaddy being saved as the customer name/email
  const safeClientName =
    validated.client_name && !/godaddy/i.test(validated.client_name)
      ? validated.client_name
      : email.goDaddyForm.name || fallback.client_name

  const safeClientEmail =
    validated.client_email && !/godaddy\.com|secureserver\.net/i.test(validated.client_email)
      ? validated.client_email
      : email.goDaddyForm.email || fallback.client_email

  const safeClientPhone =
    validated.client_phone || email.goDaddyForm.phone || fallback.client_phone

  return {
    ...validated,
    category: isWebsiteForm ? EMAIL_CATEGORY.WEBSITE_FORM : validated.category,
    source: isWebsiteForm ? TASK_SOURCE.WEBSITE_FORM : TASK_SOURCE.GMAIL,
    client_name: safeClientName,
    client_email: safeClientEmail,
    client_phone: safeClientPhone,
    provider,
  }
}

export class ClaudeEmailClassifier implements EmailClassifier {
  readonly name = 'claude'
  private readonly apiKey: string
  private readonly model: string
  private readonly endpoint: string
  private readonly fetchImpl: typeof fetch
  private readonly fallback = new FallbackHeuristicEmailClassifier()

  constructor(options: {
    apiKey?: string
    model?: string
    endpoint?: string
    fetchImpl?: typeof fetch
  } = {}) {
    this.apiKey = (options.apiKey ?? process.env.ANTHROPIC_API_KEY ?? '').trim()
    this.model = options.model ?? 'claude-3-5-haiku-latest'
    this.endpoint = options.endpoint ?? 'https://api.anthropic.com/v1/messages'
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch
  }

  async classify(email: ParsedGmailMessage): Promise<EmailAnalysisResult> {
    if (!this.apiKey) {
      throw new Error('ANTHROPIC_API_KEY is not configured.')
    }
    const fallbackResult = await this.fallback.classify(email)

    const response = await this.fetchImpl(this.endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 600,
        temperature: 0,
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: buildEmailPromptMessage(email) }],
      }),
    })

    if (!response.ok) {
      const errBody = await response.text().catch(() => '')
      throw new Error(
        `Anthropic email classification failed (${response.status}): ${errBody.slice(0, 200)}`,
      )
    }

    const body = (await response.json()) as {
      content?: Array<{ type?: string; text?: string }>
    }
    const textBlock = body.content?.find((b) => b.type === 'text')?.text
    if (!textBlock) {
      throw new Error('Anthropic API returned no text content.')
    }

    return parseEmailAiJson(textBlock, email, fallbackResult, 'claude')
  }
}

export class OpenAiEmailClassifier implements EmailClassifier {
  readonly name = 'openai'
  private readonly apiKey: string
  private readonly model: string
  private readonly endpoint: string
  private readonly fetchImpl: typeof fetch
  private readonly fallback = new FallbackHeuristicEmailClassifier()

  constructor(options: {
    apiKey?: string
    model?: string
    endpoint?: string
    fetchImpl?: typeof fetch
  } = {}) {
    this.apiKey = (options.apiKey ?? process.env.OPENAI_API_KEY ?? '').trim()
    this.model = options.model ?? 'gpt-4o-mini'
    this.endpoint = options.endpoint ?? 'https://api.openai.com/v1/chat/completions'
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch
  }

  async classify(email: ParsedGmailMessage): Promise<EmailAnalysisResult> {
    if (!this.apiKey) {
      throw new Error('OPENAI_API_KEY is not configured.')
    }
    const fallbackResult = await this.fallback.classify(email)

    const response = await this.fetchImpl(this.endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: buildEmailPromptMessage(email) },
        ],
      }),
    })

    if (!response.ok) {
      const errBody = await response.text().catch(() => '')
      throw new Error(
        `OpenAI email classification failed (${response.status}): ${errBody.slice(0, 200)}`,
      )
    }

    const body = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    const content = body.choices?.[0]?.message?.content
    if (!content) {
      throw new Error('OpenAI API returned no message content.')
    }

    return parseEmailAiJson(content, email, fallbackResult, 'openai')
  }
}

/**
 * Orchestrates Stage-1 noise pre-filtering + Stage-2 AI classification (Claude -> OpenAI -> Heuristic).
 */
export async function analyzeEmailInput(
  email: ParsedGmailMessage,
  options: AnalyzeEmailOptions = {},
): Promise<AnalyzeEmailOutput> {
  const warnings: string[] = []

  const preFiltered = preFilterEmail(email, options.userEmail)
  if (preFiltered) {
    return { analysis: preFiltered, warnings }
  }

  const heuristic = new FallbackHeuristicEmailClassifier()
  const anthropicKey = (
    options.anthropicApiKey ??
    process.env.ANTHROPIC_API_KEY ??
    ''
  ).trim()
  const openAiKey = (options.openAiApiKey ?? process.env.OPENAI_API_KEY ?? '').trim()

  const primaryClassifier: EmailClassifier =
    options.classifier ??
    (anthropicKey
      ? new ClaudeEmailClassifier({
          apiKey: anthropicKey,
          fetchImpl: options.fetchImpl,
        })
      : openAiKey
        ? new OpenAiEmailClassifier({
            apiKey: openAiKey,
            fetchImpl: options.fetchImpl,
          })
        : heuristic)

  try {
    const analysis = await primaryClassifier.classify(email)
    return { analysis, warnings }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    warnings.push(`Primary email classifier (${primaryClassifier.name}) failed; fell back to heuristics: ${msg}`)
    const fallbackAnalysis = await heuristic.classify(email)
    return { analysis: fallbackAnalysis, warnings }
  }
}
