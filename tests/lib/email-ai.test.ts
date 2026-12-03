import { describe, it, expect } from 'vitest'
import {
  analyzeEmailInput,
  parseEmailAiJson,
  preFilterEmail,
  FallbackHeuristicEmailClassifier,
} from '~/lib/email-ai'
import type { ParsedGmailMessage } from '~/lib/gmail'

function makeParsedEmail(
  overrides: Partial<ParsedGmailMessage> = {},
): ParsedGmailMessage {
  return {
    gmailMessageId: 'msg_1',
    gmailThreadId: 'thr_1',
    receivedAt: '2026-12-02T19:00:00.000Z',
    senderName: 'Jane Kim',
    senderEmail: 'jane.kim@example.com',
    replyToName: null,
    replyToEmail: null,
    subject: 'Booking inquiry',
    snippet: 'Hello',
    bodyText: 'Hi, I would like to book a 60 min deep tissue massage tomorrow at 2pm.',
    hasAttachments: false,
    attachmentNames: [],
    listUnsubscribe: null,
    autoSubmitted: null,
    precedence: null,
    labelIds: ['INBOX'],
    goDaddyForm: {
      isGoDaddyForm: false,
      name: null,
      email: null,
      phone: null,
      message: null,
      service: null,
      preferredDatetime: null,
    },
    ...overrides,
  }
}

describe('app/lib/email-ai', () => {
  it('pre-filters newsletters, promos, bounces, and self-sent mail without LLM calls', () => {
    const newsletter = makeParsedEmail({
      senderEmail: 'news@saasdigest.com',
      subject: 'Weekly Growth Tips',
      bodyText: 'Read our top 10 marketing hacks!',
      listUnsubscribe: '<mailto:unsub@saasdigest.com>',
    })
    const res1 = preFilterEmail(newsletter, 'info@maisonglow.ca')
    expect(res1?.is_business_relevant).toBe(false)
    expect(res1?.provider).toBe('prefilter')

    const selfSent = makeParsedEmail({
      senderEmail: 'info@maisonglow.ca',
      subject: 'Test',
    })
    expect(preFilterEmail(selfSent, 'info@maisonglow.ca')?.is_business_relevant).toBe(
      false,
    )
  })

  it('never drops GoDaddy website form submissions in pre-filter', () => {
    const formEmail = makeParsedEmail({
      senderEmail: 'no-reply@godaddy.com',
      listUnsubscribe: '<https://godaddy.com/unsub>',
      goDaddyForm: {
        isGoDaddyForm: true,
        name: 'David Park',
        email: 'david@example.com',
        phone: '416-555-0111',
        message: 'Looking to book a couples massage Saturday.',
        service: 'Couples Massage',
        preferredDatetime: 'Saturday',
      },
    })
    expect(preFilterEmail(formEmail)).toBeNull()
  })

  it('classifies GoDaddy forms, customer bookings, purchase orders, and spam via heuristics', async () => {
    const formEmail = makeParsedEmail({
      senderEmail: 'no-reply@godaddy.com',
      senderName: 'GoDaddy',
      subject: 'New form submission from maisonglow.ca',
      bodyText: 'Name: David Park\nEmail: david@example.com\nMessage: Book couples massage',
      goDaddyForm: {
        isGoDaddyForm: true,
        name: 'David Park',
        email: 'david@example.com',
        phone: '416-555-0111',
        message: 'Book couples massage Saturday afternoon.',
        service: 'Couples Massage',
        preferredDatetime: 'Saturday afternoon',
      },
    })
    const { analysis: formRes } = await analyzeEmailInput(formEmail, {
      anthropicApiKey: '',
      openAiApiKey: '',
    })
    expect(formRes.is_business_relevant).toBe(true)
    expect(formRes.category).toBe('website_form')
    expect(formRes.source).toBe('website_form')
    expect(formRes.client_name).toBe('David Park')
    expect(formRes.client_email).toBe('david@example.com')

    const poEmail = makeParsedEmail({
      senderName: 'Spa Supply Co',
      senderEmail: 'orders@spasupply.ca',
      subject: 'Purchase Order #PO-9910 — Organic Massage Oils',
      bodyText: 'Your wholesale supply order PO-9910 is ready for delivery confirmation.',
    })
    const { analysis: poRes } = await analyzeEmailInput(poEmail, {
      anthropicApiKey: '',
      openAiApiKey: '',
    })
    expect(poRes.is_business_relevant).toBe(true)
    expect(poRes.category).toBe('purchase_order')
    expect(poRes.request_type).toBe('purchase_order')
    expect(poRes.source).toBe('gmail')

    const coldOutreach = makeParsedEmail({
      senderName: 'Alex Growth',
      senderEmail: 'alex@seoboost.io',
      subject: 'Double your Google rankings in 30 days',
      bodyText: 'Hey there, want to jump on a quick 15 minute intro call next week?',
    })
    const { analysis: spamRes } = await analyzeEmailInput(coldOutreach, {
      anthropicApiKey: '',
      openAiApiKey: '',
    })
    expect(spamRes.is_business_relevant).toBe(false)
    expect(spamRes.category).toBe('non_business')
  })

  it('guards GoDaddy sender name/email when parsing AI JSON output', async () => {
    const email = makeParsedEmail({
      senderName: 'GoDaddy',
      senderEmail: 'no-reply@godaddy.com',
      goDaddyForm: {
        isGoDaddyForm: true,
        name: 'Minji Lee',
        email: 'minji@example.com',
        phone: '647-555-0190',
        message: 'Can I book a 60 min Swedish massage?',
        service: '60 min Swedish massage',
        preferredDatetime: null,
      },
    })
    const fallback = await new FallbackHeuristicEmailClassifier().classify(email)
    const rawJson = JSON.stringify({
      is_business_relevant: true,
      category: 'website_form',
      confidence: 0.96,
      relevance_reason: 'Website booking form from customer.',
      summary: 'Minji Lee requested a 60 min Swedish massage via website form.',
      request_type: 'new_booking',
      client_name: 'GoDaddy',
      client_email: 'no-reply@godaddy.com',
      client_phone: null,
      service: '60 min Swedish massage',
      preferred_datetime: null,
      action_items: ['Confirm slot with Minji Lee'],
    })

    const parsed = parseEmailAiJson(rawJson, email, fallback, 'claude')
    expect(parsed.client_name).toBe('Minji Lee')
    expect(parsed.client_email).toBe('minji@example.com')
    expect(parsed.client_phone).toBe('647-555-0190')
    expect(parsed.source).toBe('website_form')
  })
})
