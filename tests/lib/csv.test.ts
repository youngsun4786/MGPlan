import { describe, it, expect } from 'vitest'
import {
  autoDetectColumnMapping,
  detectDelimiter,
  parseDelimitedText,
  toSheetImportPayload,
  validateSheetRows,
} from '~/lib/csv'

describe('CSV & Google Sheets TSV parser', () => {
  it('auto-detects Google Sheets TSV vs CSV delimiters', () => {
    expect(detectDelimiter('Name\tPhone\tBalance\nAlice\t4165550101\t$50.00')).toBe(
      '\t',
    )
    expect(detectDelimiter('Name,Phone,Balance\nAlice,4165550101,$50.00')).toBe(
      ',',
    )
    // Comma inside quoted header should not confuse tab detection
    expect(detectDelimiter('"Last, First"\tPhone\tBalance (CAD)\n')).toBe('\t')
  })

  it('parses RFC-4180 CSV with quoted commas, escaped quotes, CRLF, and multiline notes', () => {
    const csv =
      '\uFEFF"Customer Name",Phone,"Balance (CAD)",Status,Notes\r\n' +
      '"Park, Mina","(416) 555-0199","$1,250.50",active,"Prefers ""deep tissue""\r\nEvening only"\r\n' +
      '\r\n' +
      'David Chen,647-555-0142,80,requested,Walk-in request\r\n'

    const parsed = parseDelimitedText(csv)
    expect(parsed.delimiter).toBe(',')
    expect(parsed.headers).toEqual([
      'Customer Name',
      'Phone',
      'Balance (CAD)',
      'Status',
      'Notes',
    ])
    expect(parsed.rows).toHaveLength(2)
    expect(parsed.rows[0]).toEqual([
      'Park, Mina',
      '(416) 555-0199',
      '$1,250.50',
      'active',
      'Prefers "deep tissue"\r\nEvening only',
    ])
    expect(parsed.rows[1]).toEqual([
      'David Chen',
      '647-555-0142',
      '80',
      'requested',
      'Walk-in request',
    ])
  })

  it('parses Google Sheets tab-separated paste cleanly', () => {
    const tsv = [
      'Name\tPhone Number\tCredit Balance\tStatus\tMemo\tRow ID',
      'Soojin Lee\t416-555-0188\tCAD 320.25\tActive\t5-pack\trow-42',
      'Alex Kim\t6475550100\t$0.00\tPending\t\trow-43',
    ].join('\n')

    const parsed = parseDelimitedText(tsv)
    expect(parsed.delimiter).toBe('\t')
    expect(parsed.rows).toHaveLength(2)
    expect(parsed.rows[0][0]).toBe('Soojin Lee')
    expect(parsed.rows[0][2]).toBe('CAD 320.25')
    expect(parsed.rows[1][4]).toBe('')
  })
})

describe('column auto-detection', () => {
  it('auto-maps standard English headers without duplicate assignments', () => {
    const mapping = autoDetectColumnMapping([
      'Row ID',
      'Customer Name',
      'Mobile',
      'Balance (CAD)',
      'Account Status',
      'Notes',
    ])

    expect(mapping).toEqual({
      customerName: 1,
      phone: 2,
      balance: 3,
      status: 4,
      notes: 5,
      externalRowId: 0,
    })
  })

  it('auto-maps Korean spreadsheet headers', () => {
    const mapping = autoDetectColumnMapping(['고객명', '전화번호', '잔액', '메모'])
    expect(mapping.customerName).toBe(0)
    expect(mapping.phone).toBe(1)
    expect(mapping.balance).toBe(2)
    expect(mapping.notes).toBe(3)
    expect(mapping.status).toBeNull()
  })
})

describe('dry-run CAD validation & payload conversion', () => {
  it('validates valid CAD rows, flags invalid amounts/missing names, and warns on duplicates', () => {
    const tsv = [
      'Customer Name\tPhone\tBalance (CAD)\tStatus\tNotes\tRow ID',
      'Mina Park\t(416) 555-0199\t$1,250.50\tactive\tVIP\trow-1',
      '\t647-555-0100\t$50.00\tactive\tMissing name\trow-2',
      'Bad Amount\t416-555-0111\tabc\tactive\tInvalid CAD\trow-3',
      'Negative Guy\t416-555-0112\t-$20.00\tactive\tNegative CAD\trow-4',
      'Duplicate Phone\t4165550199\t$100.00\tpending\tSame phone as Mina\trow-5',
    ].join('\n')

    const parsed = parseDelimitedText(tsv)
    const mapping = autoDetectColumnMapping(parsed.headers)
    const dryRun = validateSheetRows(parsed.rows, mapping, {
      workbookId: 'sheet-2026',
    })

    expect(dryRun.rows).toHaveLength(5)
    expect(dryRun.validRows).toHaveLength(2)
    expect(dryRun.invalidRows).toHaveLength(3)
    expect(dryRun.errorCount).toBe(3)
    // $1,250.50 + $100.00 = $1,350.50 = 135050 cents
    expect(dryRun.totalBalanceCents).toBe(135050)

    // Row 2: Mina Park
    expect(dryRun.rows[0].isValid).toBe(true)
    expect(dryRun.rows[0].balanceCents).toBe(125050)
    expect(dryRun.rows[0].phoneNormalized).toBe('+14165550199')
    expect(dryRun.rows[0].externalRowId).toBe('row-1')

    // Row 3: Missing name
    expect(dryRun.rows[1].isValid).toBe(false)
    expect(dryRun.rows[1].errors).toContain('Missing customer name')

    // Row 4: Invalid CAD
    expect(dryRun.rows[2].isValid).toBe(false)
    expect(dryRun.rows[2].errors[0]).toMatch(/Invalid CAD amount/)

    // Row 5: Negative CAD
    expect(dryRun.rows[3].isValid).toBe(false)
    expect(dryRun.rows[3].errors[0]).toMatch(/Negative balance/)

    // Row 6: Duplicate phone warning + 'pending' mapped to 'requested'
    expect(dryRun.rows[4].isValid).toBe(true)
    expect(dryRun.rows[4].status).toBe('requested')
    expect(dryRun.rows[4].warnings[0]).toMatch(/Duplicate phone/)

    const payload = toSheetImportPayload(dryRun.validRows, 'sheet-2026')
    expect(payload).toEqual([
      {
        customer_name: 'Mina Park',
        phone: '(416) 555-0199',
        balance_cents: 125050,
        status: 'active',
        notes: 'VIP',
        external_sheet_workbook_id: 'sheet-2026',
        external_sheet_row_id: 'row-1',
      },
      {
        customer_name: 'Duplicate Phone',
        phone: '4165550199',
        balance_cents: 10000,
        status: 'requested',
        notes: 'Same phone as Mina',
        external_sheet_workbook_id: 'sheet-2026',
        external_sheet_row_id: 'row-5',
      },
    ])
  })

  it('synthesizes deterministic externalRowId from workbookId when Row ID column is unmapped', () => {
    const parsed = parseDelimitedText('Name,Balance\nAlice,45.25')
    const mapping = autoDetectColumnMapping(parsed.headers)
    const dryRun = validateSheetRows(parsed.rows, mapping, {
      workbookId: 'q1-credits',
    })

    expect(dryRun.validRows[0].externalRowId).toBe('q1-credits:row_2')
    expect(dryRun.validRows[0].balanceCents).toBe(4525)
    expect(dryRun.validRows[0].status).toBe('active')
  })
})
