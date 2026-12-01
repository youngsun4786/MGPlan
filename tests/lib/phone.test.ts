import { describe, it, expect } from 'vitest'
import {
  normalizePhone,
  formatPhone,
  generateCustomerIdentityKey,
} from '~/lib/phone'

describe('phone utilities', () => {
  it('normalizes 10-digit and 11-digit North American numbers to +1XXXXXXXXXX', () => {
    expect(normalizePhone('416-555-0199')).toBe('+14165550199')
    expect(normalizePhone('(416) 555-0199')).toBe('+14165550199')
    expect(normalizePhone('+1 (416) 555 0199')).toBe('+14165550199')
    expect(normalizePhone('14165550199')).toBe('+14165550199')
  })

  it('normalizes international numbers and rejects too-short strings', () => {
    expect(normalizePhone('+82 10-1234-5678')).toBe('+821012345678')
    expect(normalizePhone('12345')).toBeNull()
    expect(normalizePhone('')).toBeNull()
    expect(normalizePhone(null)).toBeNull()
  })

  it('formats North American numbers cleanly', () => {
    expect(formatPhone('+14165550199')).toBe('(416) 555-0199')
    expect(formatPhone('4165550199')).toBe('(416) 555-0199')
  })

  it('generates wallet-generator-compatible customer identity keys', () => {
    const key1 = generateCustomerIdentityKey('Jane Doe')
    const key2 = generateCustomerIdentityKey()
    const pattern = /^[a-z0-9][a-z0-9_-]{2,63}$/
    expect(pattern.test(key1)).toBe(true)
    expect(pattern.test(key2)).toBe(true)
    expect(key1).not.toBe(key2)
  })
})
