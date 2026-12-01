import { parseCadToCents } from '~/lib/currency'
import { normalizePhone } from '~/lib/phone'
import {
  STORE_CREDIT_STATUS,
  type StoreCreditStatus,
} from '~/lib/constants'
import type { SheetImportRowInput } from '~/lib/schemas'

export type CsvDelimiter = ',' | '\t'

export interface ParsedSheetData {
  delimiter: CsvDelimiter
  headers: string[]
  rows: string[][]
}

export interface SheetColumnMapping {
  customerName: number | null
  phone: number | null
  balance: number | null
  status: number | null
  notes: number | null
  externalRowId: number | null
}

export type SheetTargetField = keyof SheetColumnMapping

export interface ValidatedSheetRow {
  /** 1-indexed spreadsheet row number (row 2 is first data row after headers) */
  rowNumber: number
  customerName: string
  phoneRaw: string
  phoneNormalized: string | null
  balanceRaw: string
  balanceCents: number | null
  status: StoreCreditStatus
  notes: string | null
  externalRowId: string | null
  errors: string[]
  warnings: string[]
  isValid: boolean
}

export interface SheetDryRunResult {
  rows: ValidatedSheetRow[]
  validRows: ValidatedSheetRow[]
  invalidRows: ValidatedSheetRow[]
  totalBalanceCents: number
  warningCount: number
  errorCount: number
}

/**
 * Auto-detects whether pasted/uploaded spreadsheet text uses tab (Google Sheets TSV)
 * or comma (RFC-4180 CSV) by inspecting the first non-empty line outside quotes.
 */
export function detectDelimiter(text: string): CsvDelimiter {
  const cleaned = text.replace(/^\uFEFF/, '')
  let inQuotes = false
  let tabCount = 0
  let commaCount = 0
  let startedLine = false

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i]
    if (!startedLine && (ch === '\r' || ch === '\n')) {
      continue
    }
    startedLine = true

    if (ch === '"') {
      if (inQuotes && cleaned[i + 1] === '"') {
        i++
      } else {
        inQuotes = !inQuotes
      }
      continue
    }

    if (!inQuotes) {
      if (ch === '\n' || ch === '\r') {
        break
      }
      if (ch === '\t') tabCount++
      if (ch === ',') commaCount++
    }
  }

  return tabCount > 0 && tabCount >= commaCount ? '\t' : ','
}

/**
 * Pure RFC-4180 CSV / Google Sheets TSV parser.
 * Handles quoted fields, escaped double-quotes (""), embedded delimiters and newlines,
 * CRLF / LF / CR line endings, UTF-8 BOM, and skips completely blank lines.
 */
export function parseDelimitedText(
  input: string,
  explicitDelimiter?: CsvDelimiter,
): ParsedSheetData {
  const text = input.replace(/^\uFEFF/, '')
  const delimiter = explicitDelimiter ?? detectDelimiter(text)

  if (!text.trim()) {
    return { delimiter, headers: [], rows: [] }
  }

  const records: string[][] = []
  let currentRow: string[] = []
  let currentField = ''
  let inQuotes = false
  let fieldStarted = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        currentField += ch
      }
      continue
    }

    if (!fieldStarted && ch === '"') {
      inQuotes = true
      fieldStarted = true
      continue
    }

    if (ch === delimiter) {
      currentRow.push(currentField)
      currentField = ''
      fieldStarted = false
      continue
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') {
        i++
      }
      currentRow.push(currentField)
      if (currentRow.some((cell) => cell.trim() !== '')) {
        records.push(currentRow)
      }
      currentRow = []
      currentField = ''
      fieldStarted = false
      continue
    }

    currentField += ch
    fieldStarted = true
  }

  // Push trailing record if non-empty
  if (fieldStarted || currentRow.length > 0) {
    currentRow.push(currentField)
    if (currentRow.some((cell) => cell.trim() !== '')) {
      records.push(currentRow)
    }
  }

  if (records.length === 0) {
    return { delimiter, headers: [], rows: [] }
  }

  const headers = records[0].map((h, idx) => h.trim() || `Column ${idx + 1}`)
  const width = headers.length
  const rows = records.slice(1).map((row) => {
    const normalized = row.map((cell) => cell.trim())
    while (normalized.length < width) {
      normalized.push('')
    }
    return normalized
  })

  return { delimiter, headers, rows }
}

const HEADER_PATTERNS: Record<SheetTargetField, RegExp[]> = {
  customerName: [
    /^customer\s*name$/i,
    /^client\s*name$/i,
    /^full\s*name$/i,
    /^name$/i,
    /^customer$/i,
    /^client$/i,
    /^guest$/i,
    /^member$/i,
    /이름|고객명|고객/,
  ],
  phone: [
    /^phone\s*(number|#|no\.?)?$/i,
    /^mobile(\s*number)?$/i,
    /^cell(\s*phone)?$/i,
    /^tel(ephone)?$/i,
    /^contact(\s*number)?$/i,
    /전화|연락처|휴대폰/,
  ],
  balance: [
    /^balance(\s*\(?\s*(cad|\$)\s*\)?)?$/i,
    /^credit\s*balance$/i,
    /^store\s*credit(\s*(cad|\$))?$/i,
    /^amount(\s*\(?\s*(cad|\$)\s*\)?)?$/i,
    /^credits?$/i,
    /^cad$/i,
    /balance|credit|amount|잔액|크레딧/i,
  ],
  status: [/^status$/i, /^account\s*status$/i, /^state$/i, /^stage$/i, /상태/],
  notes: [/^notes?$/i, /^memo$/i, /^comments?$/i, /^remarks?$/i, /메모|비고/],
  externalRowId: [
    /^external[_\s]*sheet[_\s]*row[_\s]*id$/i,
    /^external[_\s]*row[_\s]*id$/i,
    /^sheet[_\s]*row[_\s]*id$/i,
    /^row[_\s]*id$/i,
    /^external[_\s]*id$/i,
    /^customer[_\s]*id$/i,
    /^ref(erence)?(\s*id)?$/i,
    /^id$/i,
  ],
}

/**
 * Automatically maps parsed column headers to Maison store credit import fields.
 * Guarantees each column index is assigned to at most one target field.
 */
export function autoDetectColumnMapping(headers: string[]): SheetColumnMapping {
  const mapping: SheetColumnMapping = {
    customerName: null,
    phone: null,
    balance: null,
    status: null,
    notes: null,
    externalRowId: null,
  }

  const usedIndices = new Set<number>()
  const fields: SheetTargetField[] = [
    'customerName',
    'phone',
    'balance',
    'status',
    'notes',
    'externalRowId',
  ]

  for (const field of fields) {
    const patterns = HEADER_PATTERNS[field]
    for (const pattern of patterns) {
      const idx = headers.findIndex(
        (header, i) => !usedIndices.has(i) && pattern.test(header.trim()),
      )
      if (idx !== -1) {
        mapping[field] = idx
        usedIndices.add(idx)
        break
      }
    }
  }

  return mapping
}

const STATUS_ALIASES: Record<string, StoreCreditStatus> = {
  requested: STORE_CREDIT_STATUS.REQUESTED,
  request: STORE_CREDIT_STATUS.REQUESTED,
  pending: STORE_CREDIT_STATUS.REQUESTED,
  new: STORE_CREDIT_STATUS.REQUESTED,
  onboarding: STORE_CREDIT_STATUS.ONBOARDING,
  setup: STORE_CREDIT_STATUS.ONBOARDING,
  'in progress': STORE_CREDIT_STATUS.ONBOARDING,
  in_progress: STORE_CREDIT_STATUS.ONBOARDING,
  active: STORE_CREDIT_STATUS.ACTIVE,
  open: STORE_CREDIT_STATUS.ACTIVE,
  enabled: STORE_CREDIT_STATUS.ACTIVE,
  paused: STORE_CREDIT_STATUS.PAUSED,
  hold: STORE_CREDIT_STATUS.PAUSED,
  'on hold': STORE_CREDIT_STATUS.PAUSED,
  frozen: STORE_CREDIT_STATUS.PAUSED,
  depleted: STORE_CREDIT_STATUS.DEPLETED,
  empty: STORE_CREDIT_STATUS.DEPLETED,
  zero: STORE_CREDIT_STATUS.DEPLETED,
  used: STORE_CREDIT_STATUS.DEPLETED,
}

function getCell(row: string[], index: number | null): string {
  if (index === null || index < 0 || index >= row.length) return ''
  return row[index]?.trim() ?? ''
}

export interface ValidateSheetRowsOptions {
  workbookId?: string
  defaultStatus?: StoreCreditStatus
}

/**
 * Validates parsed spreadsheet rows against Maison CAD store credit invariants:
 * - Customer name required
 * - Balance parsed strictly as non-negative CAD integer cents via parseCadToCents
 * - Phone normalized via normalizePhone
 * - Duplicate phones / externalRowIds within the same sheet flagged as warnings
 */
export function validateSheetRows(
  rows: string[][],
  mapping: SheetColumnMapping,
  options?: ValidateSheetRowsOptions,
): SheetDryRunResult {
  const workbookId = options?.workbookId?.trim() || null
  const seenPhones = new Map<string, number>()
  const seenRowIds = new Map<string, number>()

  const validatedRows: ValidatedSheetRow[] = rows.map((row, idx) => {
    const rowNumber = idx + 2 // Row 1 is headers
    const errors: string[] = []
    const warnings: string[] = []

    const customerName = getCell(row, mapping.customerName)
    if (!customerName) {
      errors.push('Missing customer name')
    }

    const phoneRaw = getCell(row, mapping.phone)
    const phoneNormalized = phoneRaw ? normalizePhone(phoneRaw) : null
    if (phoneRaw && !phoneNormalized) {
      warnings.push(`Could not normalize phone "${phoneRaw}"`)
    }

    const balanceRaw = getCell(row, mapping.balance)
    let balanceCents: number | null = 0
    if (mapping.balance !== null && balanceRaw !== '') {
      const parsed = parseCadToCents(balanceRaw)
      if (parsed === null) {
        errors.push(`Invalid CAD amount "${balanceRaw}"`)
        balanceCents = null
      } else if (parsed < 0) {
        errors.push(`Negative balance "${balanceRaw}" is not allowed`)
        balanceCents = null
      } else {
        balanceCents = parsed
      }
    } else if (mapping.balance !== null && balanceRaw === '') {
      balanceCents = 0
      warnings.push('Blank balance defaulted to $0.00 CAD')
    }

    const statusRaw = getCell(row, mapping.status)
    const fallbackStatus: StoreCreditStatus =
      balanceCents !== null && balanceCents > 0
        ? STORE_CREDIT_STATUS.ACTIVE
        : (options?.defaultStatus ?? STORE_CREDIT_STATUS.REQUESTED)

    let status: StoreCreditStatus = fallbackStatus
    if (statusRaw) {
      const normalizedStatus = STATUS_ALIASES[statusRaw.toLowerCase()]
      if (normalizedStatus) {
        status = normalizedStatus
      } else {
        warnings.push(`Unknown status "${statusRaw}" defaulted to ${fallbackStatus}`)
      }
    }

    const notesRaw = getCell(row, mapping.notes)
    const notes = notesRaw || null

    const externalIdRaw = getCell(row, mapping.externalRowId)
    const externalRowId =
      externalIdRaw || (workbookId ? `${workbookId}:row_${rowNumber}` : null)

    if (externalRowId) {
      const prev = seenRowIds.get(externalRowId)
      if (prev !== undefined) {
        warnings.push(`Duplicate row ID "${externalRowId}" (also on row ${prev})`)
      } else {
        seenRowIds.set(externalRowId, rowNumber)
      }
    }

    if (phoneNormalized) {
      const prev = seenPhones.get(phoneNormalized)
      if (prev !== undefined) {
        warnings.push(
          `Duplicate phone ${phoneNormalized} in batch (also on row ${prev})`,
        )
      } else {
        seenPhones.set(phoneNormalized, rowNumber)
      }
    }

    return {
      rowNumber,
      customerName,
      phoneRaw,
      phoneNormalized,
      balanceRaw,
      balanceCents,
      status,
      notes,
      externalRowId,
      errors,
      warnings,
      isValid: errors.length === 0,
    }
  })

  const validRows = validatedRows.filter((r) => r.isValid)
  const invalidRows = validatedRows.filter((r) => !r.isValid)
  const totalBalanceCents = validRows.reduce(
    (sum, r) => sum + (r.balanceCents ?? 0),
    0,
  )
  const warningCount = validatedRows.reduce((sum, r) => sum + r.warnings.length, 0)
  const errorCount = invalidRows.length

  return {
    rows: validatedRows,
    validRows,
    invalidRows,
    totalBalanceCents,
    warningCount,
    errorCount,
  }
}

/**
 * Converts validated dry-run rows into the exact payload accepted by `importStoreCreditsBatch`.
 */
export function toSheetImportPayload(
  validRows: ValidatedSheetRow[],
  workbookId?: string | null,
): SheetImportRowInput[] {
  const cleanWorkbookId = workbookId?.trim() || null
  return validRows
    .filter((row) => row.isValid && row.balanceCents !== null)
    .map((row) => ({
      customer_name: row.customerName,
      phone: row.phoneRaw || null,
      balance_cents: row.balanceCents ?? 0,
      status: row.status,
      notes: row.notes,
      external_sheet_workbook_id: cleanWorkbookId,
      external_sheet_row_id: row.externalRowId,
    }))
}
