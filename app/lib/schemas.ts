import { z } from 'zod'

export const requestTypeEnum = z.enum([
  'new_booking',
  'change_time',
  'change_therapist',
  'store_credit',
  'inquiry',
  'purchase_order',
  'other',
])

export const taskStatusEnum = z.enum(['open', 'in_progress', 'done'])

export const taskSourceEnum = z.enum([
  'manual',
  'phone_ai',
  'kakaotalk',
  'store_credit',
  'walk_in',
  'gmail',
  'website_form',
  'other',
])

export const emailCategoryEnum = z.enum([
  'website_form',
  'customer_booking',
  'customer_inquiry',
  'store_credit',
  'purchase_order',
  'vendor_ops',
  'non_business',
])

export const emailTriageStatusEnum = z.enum([
  'task_created',
  'skipped',
  'promoted',
  'failed',
])

export const callDirectionEnum = z.enum(['inbound', 'outbound'])

export const storeCreditStatusEnum = z.enum([
  'requested',
  'onboarding',
  'active',
  'paused',
  'depleted',
])

export const storeCreditTxTypeEnum = z.enum([
  'credit_add',
  'credit_redeem',
  'adjustment',
  'import_opening',
])

// Create task schema -- validates the form input (TASK-01, TASK-08)
// .trim() on all string inputs prevents whitespace-only bypass of .min(1)
export const createTaskSchema = z.object({
  client_name: z.string().trim().min(1, 'Client name is required'),
  phone: z.string().trim().min(1, 'Phone number is required'),
  service: z.string().trim().optional().default(''),
  preferred_datetime: z.string().nullable().optional().default(null),
  notes: z.string().trim().optional().default(''),
  summary: z.string().trim().nullable().optional().default(null),
  request_type: requestTypeEnum,
  source: taskSourceEnum.optional().default('manual'),
  customer_id: z.string().uuid().nullable().optional().default(null),
  screenshot_url: z.string().nullable().optional().default(null),
})

export type CreateTaskInput = z.infer<typeof createTaskSchema>

// Update task schema -- all fields optional except id (TASK-05)
export const updateTaskSchema = z.object({
  id: z.string().uuid(),
  client_name: z.string().trim().min(1, 'Client name is required').optional(),
  phone: z.string().trim().optional(),
  service: z.string().trim().optional(),
  preferred_datetime: z.string().nullable().optional(),
  notes: z.string().trim().optional(),
  summary: z.string().trim().nullable().optional(),
  request_type: requestTypeEnum.optional(),
  source: taskSourceEnum.optional(),
  customer_id: z.string().uuid().nullable().optional(),
  status: taskStatusEnum.optional(),
  screenshot_url: z.string().nullable().optional(),
})

export type UpdateTaskInput = z.infer<typeof updateTaskSchema>

// Status-only update -- for quick badge cycling (TASK-04)
export const updateTaskStatusSchema = z.object({
  id: z.string().uuid(),
  status: taskStatusEnum,
})

export type UpdateTaskStatusInput = z.infer<typeof updateTaskStatusSchema>

// Delete task -- just needs the ID (TASK-06)
export const deleteTaskSchema = z.object({
  id: z.string().uuid(),
})

export type DeleteTaskInput = z.infer<typeof deleteTaskSchema>

// Screenshot upload input (Phase 3)
export const screenshotInputSchema = z.object({
  imageBase64: z.string().min(1, 'Image data is required'),
  mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
})

export type ScreenshotInput = z.infer<typeof screenshotInputSchema>

// Customer CRM schemas
export const createCustomerSchema = z.object({
  name: z.string().trim().min(1, 'Customer name is required'),
  phone: z.string().trim().nullable().optional().default(null),
  email: z
    .string()
    .trim()
    .email('Invalid email address')
    .or(z.literal(''))
    .nullable()
    .optional()
    .default(null),
  notes: z.string().trim().nullable().optional().default(null),
  tags: z.array(z.string().trim().min(1)).optional().default([]),
})

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>

export const updateCustomerSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1, 'Customer name is required').optional(),
  phone: z.string().trim().nullable().optional(),
  email: z
    .string()
    .trim()
    .email('Invalid email address')
    .or(z.literal(''))
    .nullable()
    .optional(),
  notes: z.string().trim().nullable().optional(),
  tags: z.array(z.string().trim().min(1)).optional(),
})

export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>

// Work Phone AI Agent Webhook & Call Ingestion schemas
export const callWebhookPayloadSchema = z.object({
  external_call_id: z.string().trim().min(1).max(255).optional(),
  direction: callDirectionEnum.default('inbound'),
  caller_phone: z.string().trim().min(1, 'caller_phone is required'),
  caller_name: z.string().trim().optional(),
  duration_seconds: z.number().int().nonnegative().optional(),
  recorded_at: z.string().datetime({ offset: true }).optional(),
  audio_url: z.string().url().optional(),
  transcript: z.string().trim().optional(),
  summary: z.string().trim().optional(),
  request_type: requestTypeEnum.optional(),
  service: z.string().trim().optional(),
  preferred_datetime: z.string().nullable().optional(),
  create_task: z.boolean().optional().default(true),
  a2ui_messages: z.array(z.record(z.unknown())).optional(),
})

export type CallWebhookPayload = z.infer<typeof callWebhookPayloadSchema>

export const manualCallIngestSchema = z.object({
  direction: callDirectionEnum.default('inbound'),
  caller_phone: z.string().trim().min(1, 'Caller phone is required'),
  caller_name: z.string().trim().optional().default(''),
  duration_seconds: z.number().int().nonnegative().optional(),
  transcript: z.string().trim().optional().default(''),
  summary: z.string().trim().optional().default(''),
  audioBase64: z.string().optional(),
  audioMediaType: z.string().optional(),
  audioFilename: z.string().optional(),
  create_task: z.boolean().optional().default(true),
})

export type ManualCallIngestInput = z.infer<typeof manualCallIngestSchema>

// Store Credit schemas (CAD integer cents)
export const createStoreCreditAccountSchema = z.object({
  customer_id: z.string().uuid().optional(),
  customer_name: z.string().trim().min(1).optional(),
  customer_phone: z.string().trim().optional(),
  status: storeCreditStatusEnum.optional().default('requested'),
  initial_balance_cents: z.number().int().nonnegative().optional().default(0),
  notes: z.string().trim().nullable().optional().default(null),
  external_sheet_workbook_id: z.string().trim().nullable().optional().default(null),
  external_sheet_row_id: z.string().trim().nullable().optional().default(null),
})

export type CreateStoreCreditAccountInput = z.infer<
  typeof createStoreCreditAccountSchema
>

export const recordStoreCreditTxSchema = z.object({
  account_id: z.string().uuid(),
  type: storeCreditTxTypeEnum,
  delta_cents: z
    .number()
    .int()
    .refine((v) => v !== 0, 'Transaction amount must be non-zero'),
  reason: z.string().trim().min(1, 'Reason is required'),
  reference_note: z.string().trim().nullable().optional().default(null),
  expected_version: z.number().int().nonnegative().nullable().optional(),
})

export type RecordStoreCreditTxInput = z.infer<typeof recordStoreCreditTxSchema>

export const updateStoreCreditStatusSchema = z.object({
  account_id: z.string().uuid(),
  status: storeCreditStatusEnum,
  notes: z.string().trim().nullable().optional(),
})

export const sheetImportRowSchema = z.object({
  customer_name: z.string().trim().min(1, 'Customer name is required'),
  phone: z.string().trim().nullable().optional().default(null),
  balance_cents: z.number().int().nonnegative(),
  status: storeCreditStatusEnum.optional().default('active'),
  notes: z.string().trim().nullable().optional().default(null),
  external_sheet_workbook_id: z.string().trim().nullable().optional().default(null),
  external_sheet_row_id: z.string().trim().nullable().optional().default(null),
})

export const sheetImportBatchSchema = z.object({
  rows: z.array(sheetImportRowSchema).min(1, 'At least one row is required'),
})

export type SheetImportRowInput = z.infer<typeof sheetImportRowSchema>

// Gmail Sweep & Business-Email Triage schemas
export const emailClassificationSchema = z.object({
  is_business_relevant: z.boolean(),
  category: emailCategoryEnum,
  confidence: z.number().min(0).max(1),
  relevance_reason: z.string().trim().min(1),
  summary: z.string().trim().min(1),
  request_type: requestTypeEnum,
  client_name: z.string().trim().nullable().optional().default(null),
  client_email: z.string().trim().nullable().optional().default(null),
  client_phone: z.string().trim().nullable().optional().default(null),
  service: z.string().trim().nullable().optional().default(null),
  preferred_datetime: z.string().trim().nullable().optional().default(null),
  action_items: z.array(z.string().trim().min(1)).optional().default([]),
})

export type EmailClassificationPayload = z.infer<typeof emailClassificationSchema>

export const promoteEmailSchema = z.object({
  emailRecordId: z.string().uuid(),
})

export const manualSweepOptionsSchema = z
  .object({
    maxMessages: z.number().int().min(1).max(50).optional(),
  })
  .optional()
