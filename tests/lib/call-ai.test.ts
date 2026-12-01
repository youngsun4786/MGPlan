import { describe, it, expect, vi } from 'vitest'
import {
  verifyWebhookSecret,
  FallbackHeuristicSummarizer,
  parseClaudeExtractionJson,
  ClaudeCallSummarizer,
  analyzeCallInput,
  type TranscriptionProvider,
  type CallSummarizer,
} from '~/lib/call-ai'
import { createMaisonA2uiProcessor } from '~/lib/a2ui/processor'
import { buildCallsKpiSurface } from '~/components/calls/calls-kpi-surface'

describe('verifyWebhookSecret', () => {
  const secret = 'super-secret-maison-phone-agent-key-2026'

  it('accepts a matching Authorization Bearer token', () => {
    const req = new Request('https://maison.test/api/webhooks/calls', {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}` },
    })
    expect(verifyWebhookSecret(req, secret)).toBe(true)
  })

  it('accepts a matching X-Webhook-Secret header', () => {
    const req = new Request('https://maison.test/api/webhooks/calls', {
      method: 'POST',
      headers: { 'X-Webhook-Secret': secret },
    })
    expect(verifyWebhookSecret(req, secret)).toBe(true)
  })

  it('rejects missing headers, wrong secrets, and different lengths safely', () => {
    const noHeader = new Request('https://maison.test/api/webhooks/calls', {
      method: 'POST',
    })
    const wrongSameLen = new Request('https://maison.test/api/webhooks/calls', {
      method: 'POST',
      headers: { Authorization: `Bearer ${'x'.repeat(secret.length)}` },
    })
    const wrongShort = new Request('https://maison.test/api/webhooks/calls', {
      method: 'POST',
      headers: { 'X-Webhook-Secret': 'short' },
    })

    expect(verifyWebhookSecret(noHeader, secret)).toBe(false)
    expect(verifyWebhookSecret(wrongSameLen, secret)).toBe(false)
    expect(verifyWebhookSecret(wrongShort, secret)).toBe(false)
    expect(verifyWebhookSecret(noHeader, '')).toBe(false)
    expect(verifyWebhookSecret(noHeader, undefined)).toBe(false)
  })
})

describe('FallbackHeuristicSummarizer', () => {
  const summarizer = new FallbackHeuristicSummarizer()

  it('extracts booking intent, service, datetime, and caller name from English transcript', async () => {
    const result = await summarizer.summarize({
      transcript:
        'Hi, this is Mina Park calling to book a 90-minute deep tissue massage on Friday afternoon. Please let me know if 2pm is open.',
      direction: 'inbound',
      callerPhone: '+14165550199',
    })

    expect(result.request_type).toBe('new_booking')
    expect(result.caller_name).toBe('Mina Park')
    expect(result.service?.toLowerCase()).toContain('90-minute deep tissue massage')
    expect(result.preferred_datetime?.toLowerCase()).toContain('friday afternoon')
    expect(result.intent).toBe('New Booking')
    expect(result.summary).toContain('Mina Park')
    expect(result.action_items.length).toBeGreaterThan(0)
    expect(result.confidence).toBeGreaterThan(0.5)
    expect(result.provider).toBe('heuristic')
  })

  it('classifies store credit, reschedule, therapist change, and inquiry transcripts', async () => {
    const credit = await summarizer.summarize({
      transcript: 'Hello, I want to check my store credit balance before my visit.',
      direction: 'inbound',
      callerPhone: '4165550100',
    })
    expect(credit.request_type).toBe('store_credit')

    const reschedule = await summarizer.summarize({
      transcript: 'Can I reschedule my appointment to tomorrow at 4pm?',
      direction: 'inbound',
      callerPhone: '4165550101',
    })
    expect(reschedule.request_type).toBe('change_time')
    expect(reschedule.preferred_datetime?.toLowerCase()).toContain('tomorrow at 4pm')

    const therapist = await summarizer.summarize({
      transcript: 'I would like to switch therapist for my session next week.',
      direction: 'inbound',
      callerPhone: '4165550102',
    })
    expect(therapist.request_type).toBe('change_therapist')

    const inquiry = await summarizer.summarize({
      transcript: 'How much is a hot stone massage and do you have parking?',
      direction: 'inbound',
      callerPhone: '4165550103',
    })
    expect(inquiry.request_type).toBe('inquiry')
    expect(inquiry.service?.toLowerCase()).toContain('hot stone massage')
  })
})

describe('ClaudeCallSummarizer & parseClaudeExtractionJson', () => {
  const baseFallback = {
    summary: 'Fallback summary',
    request_type: 'other' as const,
    service: null,
    preferred_datetime: null,
    caller_name: null,
    intent: 'Other',
    action_items: ['Follow up'],
    confidence: 0.5,
    provider: 'heuristic' as const,
  }

  it('parses markdown-fenced JSON and clamps confidence & request_type safely', () => {
    const fenced = [
      'Here is the extracted JSON:',
      '```json',
      JSON.stringify({
        summary: 'Client wants to move her Swedish massage to Saturday at 3pm.',
        request_type: 'change_time',
        service: '60-min Swedish massage',
        preferred_datetime: 'Saturday 3:00 PM',
        caller_name: 'Hannah Lee',
        intent: 'Reschedule',
        action_items: ['Move Saturday slot to 3:00 PM', 'Send confirmation text'],
        confidence: 1.4,
      }),
      '```',
    ].join('\n')

    const parsed = parseClaudeExtractionJson(fenced, baseFallback)
    expect(parsed.summary).toBe(
      'Client wants to move her Swedish massage to Saturday at 3pm.',
    )
    expect(parsed.request_type).toBe('change_time')
    expect(parsed.service).toBe('60-min Swedish massage')
    expect(parsed.preferred_datetime).toBe('Saturday 3:00 PM')
    expect(parsed.caller_name).toBe('Hannah Lee')
    expect(parsed.intent).toBe('Reschedule')
    expect(parsed.action_items).toEqual([
      'Move Saturday slot to 3:00 PM',
      'Send confirmation text',
    ])
    expect(parsed.confidence).toBe(1)
    expect(parsed.provider).toBe('claude')
  })

  it('calls Anthropic Messages API with x-api-key and parses the response', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                summary: 'Client requested a CAD store credit setup for $200.',
                request_type: 'store_credit',
                service: null,
                preferred_datetime: null,
                caller_name: 'David Choi',
                intent: 'Store Credit',
                action_items: ['Create store credit account for David Choi'],
                confidence: 0.93,
              }),
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )

    const summarizer = new ClaudeCallSummarizer({
      apiKey: 'test-anthropic-key',
      fetchImpl: mockFetch as unknown as typeof fetch,
    })

    const result = await summarizer.summarize({
      transcript: 'Hi, this is David Choi. I want to add $200 store credit.',
      direction: 'inbound',
      callerPhone: '+14165550188',
    })

    expect(mockFetch).toHaveBeenCalledTimes(1)
    const [url, init] = mockFetch.mock.calls[0]
    expect(url).toBe('https://api.anthropic.com/v1/messages')
    expect((init?.headers as Record<string, string>)['x-api-key']).toBe(
      'test-anthropic-key',
    )
    expect(result.request_type).toBe('store_credit')
    expect(result.caller_name).toBe('David Choi')
    expect(result.confidence).toBe(0.93)
    expect(result.provider).toBe('claude')
  })
})

describe('analyzeCallInput orchestration', () => {
  it('transcribes audio when transcript is missing and falls back to heuristics when Claude fails', async () => {
    const fakeTranscriber: TranscriptionProvider = {
      name: 'mock-whisper',
      transcribe: vi.fn().mockResolvedValue({
        transcript:
          'Hi, this is Chloe Kim. Please book a 60-minute aromatherapy massage tomorrow at 2pm.',
        durationSeconds: 74,
        provider: 'mock-whisper',
      }),
    }

    const failingSummarizer: CallSummarizer = {
      name: 'broken-claude',
      summarize: vi.fn().mockRejectedValue(new Error('rate limited')),
    }

    const result = await analyzeCallInput(
      {
        direction: 'inbound',
        caller_phone: '+14165550155',
        audioBuffer: new Uint8Array([1, 2, 3, 4]),
        audioFilename: 'call.m4a',
      },
      {
        transcriptionProvider: fakeTranscriber,
        summarizer: failingSummarizer,
      },
    )

    expect(fakeTranscriber.transcribe).toHaveBeenCalledTimes(1)
    expect(result.transcript).toContain('Chloe Kim')
    expect(result.durationSeconds).toBe(74)
    expect(result.transcriptionProvider).toBe('mock-whisper')
    expect(result.extraction.provider).toBe('heuristic')
    expect(result.extraction.request_type).toBe('new_booking')
    expect(result.extraction.caller_name).toBe('Chloe Kim')
    expect(result.warnings.length).toBe(1)
  })
})

describe('Calls page A2UI v1.0 KPI surface', () => {
  it('validates buildCallsKpiSurface with zero A2UI v1.0 protocol errors', () => {
    const processor = createMaisonA2uiProcessor()
    const messages = buildCallsKpiSurface({
      totalCalls: 12,
      inboundCalls: 9,
      outboundCalls: 3,
      linkedTasks: 8,
    })
    const errors = processor.processMessagesWithErrors(messages)
    expect(errors).toEqual([])
    processor.dispose()
  })
})
