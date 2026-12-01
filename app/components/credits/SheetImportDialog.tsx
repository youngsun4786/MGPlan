import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import {
  autoDetectColumnMapping,
  parseDelimitedText,
  toSheetImportPayload,
  validateSheetRows,
  type SheetColumnMapping,
  type SheetTargetField,
} from '~/lib/csv'
import {
  STORE_CREDIT_STATUS,
  STORE_CREDIT_STATUS_LABELS,
  type StoreCreditStatus,
} from '~/lib/constants'
import { formatCad } from '~/lib/currency'
import {
  importStoreCreditsBatch,
  type BatchImportResult,
} from '~/server/credits'
import { toast } from 'sonner'
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Upload,
  XCircle,
} from 'lucide-react'

interface SheetImportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onImported: () => void | Promise<void>
}

const SAMPLE_TSV = [
  'Customer Name\tPhone\tBalance (CAD)\tStatus\tNotes\tRow ID',
  'Mina Park\t(416) 555-0199\t$250.00\tactive\t5-session package\tsheet-row-101',
  'David Chen\t647-555-0142\t120.50\tactive\tMigrated from Q1 tab\tsheet-row-102',
  'Soojin Lee\t4165550188\t$0.00\trequested\tRequested pass setup\tsheet-row-103',
].join('\n')

const FIELD_METADATA: Array<{
  key: SheetTargetField
  label: string
  required?: boolean
  hint: string
}> = [
  {
    key: 'customerName',
    label: 'Customer Name',
    required: true,
    hint: 'Full name from spreadsheet',
  },
  {
    key: 'phone',
    label: 'Phone Number',
    hint: 'Normalized to E.164 for deduplication',
  },
  {
    key: 'balance',
    label: 'Balance (CAD $)',
    hint: 'Parsed strictly to CAD integer cents',
  },
  {
    key: 'status',
    label: 'Status',
    hint: 'requested / onboarding / active / paused / depleted',
  },
  {
    key: 'notes',
    label: 'Notes',
    hint: 'Optional package or migration memo',
  },
  {
    key: 'externalRowId',
    label: 'External Row ID',
    hint: 'Primary idempotent key for re-imports',
  },
]

export function SheetImportDialog({
  open,
  onOpenChange,
  onImported,
}: SheetImportDialogProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [rawText, setRawText] = useState('')
  const [workbookId, setWorkbookId] = useState('')
  const [defaultStatus, setDefaultStatus] = useState<StoreCreditStatus>(
    STORE_CREDIT_STATUS.REQUESTED,
  )
  const [mapping, setMapping] = useState<SheetColumnMapping>({
    customerName: null,
    phone: null,
    balance: null,
    status: null,
    notes: null,
    externalRowId: null,
  })
  const [isImporting, setIsImporting] = useState(false)
  const [importResult, setImportResult] = useState<BatchImportResult | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setStep(1)
      setRawText('')
      setWorkbookId('')
      setDefaultStatus(STORE_CREDIT_STATUS.REQUESTED)
      setImportResult(null)
      setIsImporting(false)
    }
  }, [open])

  const parsed = useMemo(() => parseDelimitedText(rawText), [rawText])

  // Auto-detect columns whenever headers change
  useEffect(() => {
    if (parsed.headers.length > 0) {
      setMapping(autoDetectColumnMapping(parsed.headers))
    }
  }, [parsed.headers])

  const dryRun = useMemo(() => {
    if (parsed.rows.length === 0) {
      return {
        rows: [],
        validRows: [],
        invalidRows: [],
        totalBalanceCents: 0,
        warningCount: 0,
        errorCount: 0,
      }
    }
    return validateSheetRows(parsed.rows, mapping, {
      workbookId,
      defaultStatus,
    })
  }, [parsed.rows, mapping, workbookId, defaultStatus])

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''

    const text = await file.text()
    setRawText(text)
    if (!workbookId.trim()) {
      setWorkbookId(file.name.replace(/\.(csv|tsv|txt)$/i, ''))
    }
  }

  function handleMappingChange(field: SheetTargetField, rawVal: string) {
    setMapping((prev) => ({
      ...prev,
      [field]: rawVal === '' ? null : Number.parseInt(rawVal, 10),
    }))
  }

  async function handleCommitImport() {
    const payloadRows = toSheetImportPayload(dryRun.validRows, workbookId)
    if (payloadRows.length === 0) {
      toast.error('No valid rows to import.')
      return
    }

    setIsImporting(true)
    try {
      const result = await importStoreCreditsBatch({
        data: { rows: payloadRows },
      })
      setImportResult(result)
      toast.success(
        `Import complete: ${result.created} created, ${result.updated} updated, ${result.skipped} unchanged.`,
      )
      await onImported()
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to import store credits.',
      )
    } finally {
      setIsImporting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] flex flex-col overflow-hidden bg-card border border-border">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-primary" />
            Import Google Sheets / CSV Store Credits (CAD)
          </DialogTitle>
          <DialogDescription>
            Gradually migrate rows from Google Sheets into Maison&apos;s auditable CAD
            ledger. Re-importing is idempotent by External Row ID or normalized phone.
          </DialogDescription>
        </DialogHeader>

        {/* Step Indicator */}
        <div className="grid grid-cols-3 gap-2 shrink-0">
          {[
            { num: 1, label: '1. Paste / Upload' },
            { num: 2, label: '2. Map Columns' },
            { num: 3, label: '3. Dry-Run & Commit' },
          ].map((s) => (
            <div
              key={s.num}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium text-center transition-colors ${
                step === s.num
                  ? 'border-primary/50 bg-primary/15 text-primary'
                  : step > s.num
                    ? 'border-[var(--state-success-border)] bg-[var(--state-success-bg)] text-[var(--state-success)]'
                    : 'border-border/50 bg-secondary/30 text-muted-foreground'
              }`}
            >
              {s.label}
            </div>
          ))}
        </div>

        {/* Step Body */}
        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          {step === 1 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="sheet-paste-input">
                  Paste from Google Sheets (TSV) or CSV
                </Label>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                    className="gap-1.5"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Upload .csv / .tsv
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setRawText(SAMPLE_TSV)
                      if (!workbookId) setWorkbookId('maison-google-sheet-demo')
                    }}
                  >
                    Load sample
                  </Button>
                </div>
              </div>

              <textarea
                id="sheet-paste-input"
                rows={8}
                placeholder="Copy rows (including the header row) directly from Google Sheets and paste here..."
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                className="flex w-full rounded-xl border border-input bg-secondary/25 px-3 py-2.5 text-xs font-mono text-foreground placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="sheet-workbook-id" className="text-xs">
                    Google Sheet Workbook ID / Tab Label (optional)
                  </Label>
                  <Input
                    id="sheet-workbook-id"
                    placeholder="e.g. maison-credits-2026"
                    value={workbookId}
                    onChange={(e) => setWorkbookId(e.target.value)}
                  />
                </div>
                <div className="flex items-end">
                  {parsed.headers.length > 0 ? (
                    <div className="w-full rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-foreground">
                      Detected{' '}
                      <strong>
                        {parsed.delimiter === '\t'
                          ? 'Tab (Google Sheets TSV)'
                          : 'Comma (CSV)'}
                      </strong>{' '}
                      · {parsed.headers.length} columns · {parsed.rows.length}{' '}
                      data row{parsed.rows.length === 1 ? '' : 's'}
                    </div>
                  ) : (
                    <div className="w-full rounded-lg border border-border/50 bg-secondary/20 px-3 py-2 text-xs text-muted-foreground">
                      Include a header row (Name, Phone, Balance, Status, Notes)
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div className="text-xs text-muted-foreground">
                Verify how your spreadsheet columns map to Maison&apos;s CAD store credit
                fields. Auto-detected defaults are pre-selected.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {FIELD_METADATA.map((field) => {
                  const selectedIdx = mapping[field.key]
                  const sampleVal =
                    selectedIdx !== null && parsed.rows[0]
                      ? parsed.rows[0][selectedIdx]
                      : ''
                  return (
                    <div
                      key={field.key}
                      className="rounded-xl border border-border/60 bg-secondary/20 p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Label
                          htmlFor={`map-${field.key}`}
                          className="text-xs font-medium"
                        >
                          {field.label}
                          {field.required && (
                            <span className="text-destructive ml-0.5">*</span>
                          )}
                        </Label>
                        {sampleVal && (
                          <span className="text-[11px] text-primary truncate max-w-[140px]">
                            e.g. {sampleVal}
                          </span>
                        )}
                      </div>
                      <select
                        id={`map-${field.key}`}
                        value={selectedIdx === null ? '' : String(selectedIdx)}
                        onChange={(e) =>
                          handleMappingChange(field.key, e.target.value)
                        }
                        className="flex h-8 w-full rounded-lg border border-input bg-background/70 px-2.5 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                      >
                        <option value="">— Not mapped —</option>
                        {parsed.headers.map((header, idx) => (
                          <option key={`${header}-${idx}`} value={String(idx)}>
                            {header} (Col {idx + 1})
                          </option>
                        ))}
                      </select>
                      <p className="text-[11px] text-muted-foreground">
                        {field.hint}
                      </p>
                    </div>
                  )
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1">
                  <Label htmlFor="map-workbook-id" className="text-xs">
                    Workbook ID (for deterministic row keys)
                  </Label>
                  <Input
                    id="map-workbook-id"
                    value={workbookId}
                    onChange={(e) => setWorkbookId(e.target.value)}
                    placeholder="e.g. maison-credits-2026"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="map-default-status" className="text-xs">
                    Default Status (when blank &amp; $0.00)
                  </Label>
                  <select
                    id="map-default-status"
                    value={defaultStatus}
                    onChange={(e) =>
                      setDefaultStatus(e.target.value as StoreCreditStatus)
                    }
                    className="flex h-9 w-full rounded-lg border border-input bg-secondary/40 px-2.5 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                  >
                    {(
                      Object.entries(STORE_CREDIT_STATUS_LABELS) as [
                        StoreCreditStatus,
                        string,
                      ][]
                    ).map(([val, label]) => (
                      <option key={val} value={val}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              {/* Dry-Run KPI Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-md border border-[var(--state-success-border)] bg-[var(--state-success-bg)] p-2.5">
                  <div className="text-[11px] font-medium text-[var(--state-success)]">
                    Valid CAD Rows
                  </div>
                  <div className="font-heading text-lg font-semibold text-foreground tabular-nums">
                    {dryRun.validRows.length}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--state-progress-border)] bg-[var(--state-progress-bg)] p-2.5">
                  <div className="text-[11px] font-medium text-primary">
                    Total CAD Value
                  </div>
                  <div className="font-heading text-lg font-semibold text-primary tabular-nums">
                    {formatCad(dryRun.totalBalanceCents, { showCode: true })}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--state-open-border)] bg-[var(--state-open-bg)] p-2.5">
                  <div className="text-[11px] font-medium text-[var(--state-open)]">
                    Warnings
                  </div>
                  <div className="font-heading text-lg font-semibold text-foreground tabular-nums">
                    {dryRun.warningCount}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--state-danger-border)] bg-[var(--state-danger-bg)] p-2.5">
                  <div className="text-[11px] font-medium text-[var(--state-danger)]">
                    Invalid (Skipped)
                  </div>
                  <div className="font-heading text-lg font-bold text-foreground tabular-nums">
                    {dryRun.errorCount}
                  </div>
                </div>
              </div>

              {/* Commit Result Summary */}
              {importResult && (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 space-y-1.5"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-[var(--state-success)]">
                    <CheckCircle2 className="h-4 w-4" />
                    Import Committed
                  </div>
                  <div className="text-xs text-foreground flex flex-wrap gap-3">
                    <span>
                      Created: <strong>{importResult.created}</strong>
                    </span>
                    <span>
                      Updated: <strong>{importResult.updated}</strong>
                    </span>
                    <span>
                      Skipped (unchanged): <strong>{importResult.skipped}</strong>
                    </span>
                    <span>
                      Server errors: <strong>{importResult.errors.length}</strong>
                    </span>
                  </div>
                  {importResult.errors.length > 0 && (
                    <ul className="mt-2 space-y-1 text-xs text-[var(--state-danger)] list-disc pl-4">
                      {importResult.errors.map((err) => (
                        <li key={`${err.rowIndex}-${err.customerName}`}>
                          Row {err.rowIndex} ({err.customerName}): {err.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Preview Table */}
              <div className="rounded-xl border border-border/60 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-secondary/50 text-muted-foreground border-b border-border/60">
                    <tr>
                      <th className="px-3 py-2 font-medium">Row</th>
                      <th className="px-3 py-2 font-medium">Customer</th>
                      <th className="px-3 py-2 font-medium">Phone</th>
                      <th className="px-3 py-2 font-medium text-right">
                        Balance (CAD)
                      </th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium">Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {dryRun.rows.map((row) => (
                      <tr
                        key={row.rowNumber}
                        className={
                          row.isValid ? 'hover:bg-secondary/20' : 'bg-rose-500/5'
                        }
                      >
                        <td className="px-3 py-2 font-mono text-muted-foreground">
                          #{row.rowNumber}
                        </td>
                        <td className="px-3 py-2 font-medium text-foreground">
                          {row.customerName || (
                            <span className="italic text-[var(--state-danger)]">Missing</span>
                          )}
                          {row.externalRowId && (
                            <div className="text-[11px] font-mono text-muted-foreground">
                              {row.externalRowId}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 tabular-nums text-muted-foreground">
                          {row.phoneNormalized ?? (row.phoneRaw || '—')}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums text-primary">
                          {row.balanceCents !== null
                            ? formatCad(row.balanceCents, { showCode: true })
                            : row.balanceRaw || 'Invalid'}
                        </td>
                        <td className="px-3 py-2">
                          <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px]">
                            {STORE_CREDIT_STATUS_LABELS[row.status]}
                          </span>
                        </td>
                        <td className="px-3 py-2 space-y-0.5">
                          {row.errors.length > 0 ? (
                            row.errors.map((err, i) => (
                              <div
                                key={i}
                                className="flex items-center gap-1 text-[var(--state-danger)]"
                              >
                                <XCircle className="h-3 w-3 shrink-0" />
                                <span>{err}</span>
                              </div>
                            ))
                          ) : row.warnings.length > 0 ? (
                            row.warnings.map((warn, i) => (
                              <div
                                key={i}
                                className="flex items-center gap-1 text-[var(--state-open)]"
                              >
                                <AlertTriangle className="h-3 w-3 shrink-0" />
                                <span>{warn}</span>
                              </div>
                            ))
                          ) : (
                            <div className="flex items-center gap-1 text-[var(--state-success)]">
                              <CheckCircle2 className="h-3 w-3 shrink-0" />
                              <span>Ready</span>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="shrink-0 flex-wrap">
          {step === 1 && (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={parsed.headers.length === 0 || parsed.rows.length === 0}
                onClick={() => setStep(2)}
                className="bg-primary text-primary-foreground hover:bg-primary/90"
              >
                Next: Map Columns
              </Button>
            </>
          )}

          {step === 2 && (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep(1)}
              >
                Back
              </Button>
              <Button
                type="button"
                disabled={mapping.customerName === null}
                onClick={() => setStep(3)}
                className="bg-primary text-primary-foreground hover:bg-primary/90"
              >
                Next: Dry-Run Preview
              </Button>
            </>
          )}

          {step === 3 && (
            <>
              {!importResult ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStep(2)}
                    disabled={isImporting}
                  >
                    Back to Mapping
                  </Button>
                  <Button
                    type="button"
                    disabled={isImporting || dryRun.validRows.length === 0}
                    onClick={handleCommitImport}
                    className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-md cursor-pointer"
                  >
                    {isImporting
                      ? 'Importing...'
                      : `Commit Import (${dryRun.validRows.length} row${
                          dryRun.validRows.length === 1 ? '' : 's'
                        })`}
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  className="bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  Done
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
