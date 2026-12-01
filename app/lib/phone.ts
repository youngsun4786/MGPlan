/**
 * Pure phone normalization & display formatting utilities.
 * Keeps customer lookup deterministic across manual tasks, phone AI webhooks,
 * and Google Sheets / CSV imports.
 */

export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  const digits = trimmed.replace(/\D/g, '')
  if (digits.length < 7) return null

  // North American 10-digit -> +1XXXXXXXXXX
  if (digits.length === 10) {
    return `+1${digits}`
  }

  // North American 11-digit starting with 1 -> +1XXXXXXXXXX
  if (digits.length === 11 && digits.startsWith('1')) {
    return `+${digits}`
  }

  // Other international numbers -> +<digits>
  return `+${digits}`
}

export function formatPhone(raw: string | null | undefined): string {
  if (!raw) return ''
  const normalized = normalizePhone(raw)
  if (!normalized) return raw.trim()

  const naMatch = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(normalized)
  if (naMatch) {
    return `(${naMatch[1]}) ${naMatch[2]}-${naMatch[3]}`
  }

  return normalized
}

/**
 * Generates a wallet-generator-compatible customer identity_key matching:
 * ^[a-z0-9][a-z0-9_-]{2,63}$
 */
export function generateCustomerIdentityKey(seed?: string): string {
  const randomSuffix = crypto.randomUUID().replace(/-/g, '').slice(0, 12)
  if (!seed) {
    return `cust_${randomSuffix}`
  }

  const slug = seed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)

  if (!slug) {
    return `cust_${randomSuffix}`
  }

  const prefix = /^[a-z0-9]/.test(slug) ? slug : `c-${slug}`
  return `${prefix}-${randomSuffix}`.slice(0, 64)
}
