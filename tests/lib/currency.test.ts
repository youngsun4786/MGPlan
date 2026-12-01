import { describe, it, expect } from 'vitest'
import { formatCad, parseCadToCents } from '~/lib/currency'

describe('CAD currency utilities', () => {
  describe('formatCad', () => {
    it('formats positive CAD integer cents accurately', () => {
      expect(formatCad(0)).toBe('$0.00')
      expect(formatCad(12345)).toBe('$123.45')
      expect(formatCad(100000)).toBe('$1,000.00')
    })

    it('supports negative values, currency code, and explicit plus sign', () => {
      expect(formatCad(-5025)).toBe('-$50.25')
      expect(formatCad(8000, { showCode: true })).toBe('$80.00 CAD')
      expect(formatCad(2500, { showSign: true })).toBe('+$25.00')
      expect(formatCad(-2500, { showSign: true, showCode: true })).toBe('-$25.00 CAD')
    })

    it('throws on non-finite numbers', () => {
      expect(() => formatCad(Number.NaN)).toThrow(TypeError)
      expect(() => formatCad(Number.POSITIVE_INFINITY)).toThrow(TypeError)
    })
  })

  describe('parseCadToCents', () => {
    it('parses clean dollar strings without float drift', () => {
      expect(parseCadToCents('19.99')).toBe(1999)
      expect(parseCadToCents('$123.45')).toBe(12345)
      expect(parseCadToCents('$1,200.50 CAD')).toBe(120050)
      expect(parseCadToCents('45')).toBe(4500)
      expect(parseCadToCents('12.5')).toBe(1250)
      expect(parseCadToCents('-30.10')).toBe(-3010)
      expect(parseCadToCents(0)).toBe(0)
    })

    it('returns null for malformed inputs or more than 2 decimals', () => {
      expect(parseCadToCents('')).toBeNull()
      expect(parseCadToCents('   ')).toBeNull()
      expect(parseCadToCents('abc')).toBeNull()
      expect(parseCadToCents('12.345')).toBeNull()
      expect(parseCadToCents(null)).toBeNull()
      expect(parseCadToCents(undefined)).toBeNull()
    })
  })
})
