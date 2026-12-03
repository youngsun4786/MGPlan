import { describe, it, expect, vi } from 'vitest'
import {
  buildSweepQuery,
  decodeBase64Url,
  parseEmailAddressHeader,
  parseGmailMessage,
  parseGoDaddyFormSubmission,
  refreshGmailAccessToken,
  stripHtmlToText,
} from '~/lib/gmail'

function encodeBase64Url(text: string): string {
  return Buffer.from(text, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

describe('app/lib/gmail', () => {
  it('decodes URL-safe base64 UTF-8 strings cleanly', () => {
    const raw = 'Hello MaisonGlow — 예약 문의 $120.00 CAD'
    expect(decodeBase64Url(encodeBase64Url(raw))).toBe(raw)
  })

  it('strips HTML tags, scripts, styles, and entities into readable text', () => {
    const html =
      '<html><head><style>.a{color:red}</style><script>alert(1)</script></head>' +
      '<body><p>Name: Jane Kim</p><p>Phone: 416-555-0199</p><p>Message: Deep tissue &amp; hot stone</p></body></html>'
    const text = stripHtmlToText(html)
    expect(text).toContain('Name: Jane Kim')
    expect(text).toContain('Phone: 416-555-0199')
    expect(text).toContain('Deep tissue & hot stone')
    expect(text).not.toContain('alert(1)')
  })

  it('parses RFC-5322 address headers with display names and bare addresses', () => {
    expect(parseEmailAddressHeader('"Sarah Park" <Sarah.Park@Example.com>')).toEqual({
      name: 'Sarah Park',
      email: 'sarah.park@example.com',
    })
    expect(parseEmailAddressHeader('orders@spasupply.ca')).toEqual({
      name: null,
      email: 'orders@spasupply.ca',
    })
  })

  it('builds incremental sweep query with 15-minute overlap buffer', () => {
    const nowMs = Date.parse('2026-12-02T20:30:00.000Z')
    const lastRun = '2026-12-02T20:00:00.000Z'
    const query = buildSweepQuery(lastRun, null, nowMs)
    const expectedUnix = Math.floor(Date.parse('2026-12-02T19:45:00.000Z') / 1000)
    expect(query).toBe(
      `in:inbox -in:sent -in:drafts -in:spam -in:trash after:${expectedUnix}`,
    )

    const initialQuery = buildSweepQuery(null, null, nowMs)
    expect(initialQuery).toContain('newer_than:2d')
  })

  it('extracts customer Name, Email, Phone, and Message from GoDaddy form notifications', () => {
    const parsed = parseGoDaddyFormSubmission({
      senderEmail: 'no-reply@godaddy.com',
      senderName: 'GoDaddy',
      replyToEmail: 'emily.chen@gmail.com',
      replyToName: 'Emily Chen',
      subject: 'New form submission from maisonglow.ca',
      bodyText: [
        'You have a new message submitted via your website:',
        'Name: Emily Chen',
        'Email: emily.chen@gmail.com',
        'Phone: (647) 555-0182',
        'Service: 90 min Deep Tissue Massage',
        'Preferred Date: Friday at 3pm',
        'Message: Hi, I would like to book a 90 minute massage this Friday afternoon.',
        'Powered by GoDaddy',
      ].join('\n'),
    })

    expect(parsed.isGoDaddyForm).toBe(true)
    expect(parsed.name).toBe('Emily Chen')
    expect(parsed.email).toBe('emily.chen@gmail.com')
    expect(parsed.phone).toBe('(647) 555-0182')
    expect(parsed.service).toBe('90 min Deep Tissue Massage')
    expect(parsed.preferredDatetime).toBe('Friday at 3pm')
    expect(parsed.message).toContain('90 minute massage')
  })

  it('parses multipart Gmail messages including attachments and HTML fallback', () => {
    const htmlBody = '<p>Please find attached Purchase Order PO-4821 for massage oils.</p>'
    const parsed = parseGmailMessage({
      id: 'msg_101',
      threadId: 'thr_101',
      internalDate: String(Date.parse('2026-12-02T18:00:00.000Z')),
      snippet: 'Please find attached Purchase Order PO-4821',
      labelIds: ['INBOX'],
      payload: {
        mimeType: 'multipart/mixed',
        headers: [
          { name: 'From', value: 'Spa Wholesale Supply <orders@spawholesale.ca>' },
          { name: 'Subject', value: 'Purchase Order #PO-4821 Confirmed' },
        ],
        parts: [
          {
            mimeType: 'text/html',
            body: { data: encodeBase64Url(htmlBody) },
          },
          {
            mimeType: 'application/pdf',
            filename: 'PO-4821.pdf',
            body: { attachmentId: 'att_1', size: 12040 },
          },
        ],
      },
    })

    expect(parsed.gmailMessageId).toBe('msg_101')
    expect(parsed.senderName).toBe('Spa Wholesale Supply')
    expect(parsed.senderEmail).toBe('orders@spawholesale.ca')
    expect(parsed.bodyText).toContain('Purchase Order PO-4821')
    expect(parsed.hasAttachments).toBe(true)
    expect(parsed.attachmentNames).toEqual(['PO-4821.pdf'])
  })

  it('refreshes Gmail OAuth2 access token and surfaces errors cleanly', async () => {
    const okFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ access_token: 'ya29.test', expires_in: 3600 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )

    const token = await refreshGmailAccessToken(
      { clientId: 'cid', clientSecret: 'csec', refreshToken: 'rtok' },
      okFetch as unknown as typeof fetch,
    )
    expect(token.accessToken).toBe('ya29.test')

    const failFetch = vi
      .fn()
      .mockResolvedValue(new Response('invalid_grant', { status: 400 }))
    await expect(
      refreshGmailAccessToken(
        { clientId: 'cid', clientSecret: 'csec', refreshToken: 'bad' },
        failFetch as unknown as typeof fetch,
      ),
    ).rejects.toThrow(/token refresh failed/i)
  })
})
