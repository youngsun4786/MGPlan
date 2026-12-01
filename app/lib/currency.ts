/**
 * Pure Canadian Dollar (CAD) integer-cent formatting and parsing utilities.
 * Money is ALWAYS stored and manipulated as integer cents -- never floats.
 */

const cadFormatter = new Intl.NumberFormat('en-CA', {
  style: 'currency',
  currency: 'CAD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function formatCad(
  cents: number,
  options?: { showCode?: boolean; showSign?: boolean },
): string {
  if (!Number.isFinite(cents)) {
    throw new TypeError(`Expected finite integer cents, received: ${cents}`)
  }
  const rounded = Math.trunc(cents)
  const absFormatted = cadFormatter.format(Math.abs(rounded) / 100)
  const prefix =
    rounded < 0 ? '-' : options?.showSign && rounded > 0 ? '+' : ''
  const suffix = options?.showCode ? ' CAD' : ''
  return `${prefix}${absFormatted}${suffix}`
}

/**
 * Strictly parses a CAD dollar string (e.g. "$123.45", "1,200.50", "-45", "CAD 80.00")
 * into exact integer cents using string arithmetic (zero floating-point drift).
 * Returns null if the string cannot be parsed safely.
 */
export function parseCadToCents(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null

  const raw = typeof input === 'number' ? String(input) : input.trim()
  if (!raw) return null

  // Strip optional CAD label, $, commas, and internal spaces around currency symbol
  const cleaned = raw
    .replace(/\bCAD\b/gi, '')
    .replace(/[$,\s]/g, '')
    .trim()

  if (!cleaned) return null

  const match = /^([+-])?(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned)
  if (!match) return null

  const sign = match[1] === '-' ? -1 : 1
  const wholePart = Number.parseInt(match[2], 10)
  const fracRaw = match[3] ?? ''
  const fracPart =
    fracRaw.length === 0
      ? 0
      : fracRaw.length === 1
        ? Number.parseInt(fracRaw, 10) * 10
        : Number.parseInt(fracRaw, 10)

  const totalCents = sign * (wholePart * 100 + fracPart)
  if (!Number.isSafeInteger(totalCents)) return null
  return totalCents
}
