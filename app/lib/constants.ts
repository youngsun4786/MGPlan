export const TASK_STATUS = {
  OPEN: 'open',
  IN_PROGRESS: 'in_progress',
  DONE: 'done',
} as const
export type TaskStatus = (typeof TASK_STATUS)[keyof typeof TASK_STATUS]

export const REQUEST_TYPE = {
  NEW_BOOKING: 'new_booking',
  CHANGE_TIME: 'change_time',
  CHANGE_THERAPIST: 'change_therapist',
  STORE_CREDIT: 'store_credit',
  INQUIRY: 'inquiry',
  PURCHASE_ORDER: 'purchase_order',
  OTHER: 'other',
} as const
export type RequestType = (typeof REQUEST_TYPE)[keyof typeof REQUEST_TYPE]

export const TASK_SOURCE = {
  MANUAL: 'manual',
  PHONE_AI: 'phone_ai',
  KAKAOTALK: 'kakaotalk',
  STORE_CREDIT: 'store_credit',
  WALK_IN: 'walk_in',
  GMAIL: 'gmail',
  WEBSITE_FORM: 'website_form',
  OTHER: 'other',
} as const
export type TaskSource = (typeof TASK_SOURCE)[keyof typeof TASK_SOURCE]

export const EMAIL_CATEGORY = {
  WEBSITE_FORM: 'website_form',
  CUSTOMER_BOOKING: 'customer_booking',
  CUSTOMER_INQUIRY: 'customer_inquiry',
  STORE_CREDIT: 'store_credit',
  PURCHASE_ORDER: 'purchase_order',
  VENDOR_OPS: 'vendor_ops',
  NON_BUSINESS: 'non_business',
} as const
export type EmailCategory = (typeof EMAIL_CATEGORY)[keyof typeof EMAIL_CATEGORY]

export const EMAIL_TRIAGE_STATUS = {
  TASK_CREATED: 'task_created',
  SKIPPED: 'skipped',
  PROMOTED: 'promoted',
  FAILED: 'failed',
} as const
export type EmailTriageStatus =
  (typeof EMAIL_TRIAGE_STATUS)[keyof typeof EMAIL_TRIAGE_STATUS]

export const EMAIL_SWEEP_STATUS = {
  RUNNING: 'running',
  COMPLETED: 'completed',
  PARTIAL: 'partial',
  FAILED: 'failed',
} as const
export type EmailSweepStatus =
  (typeof EMAIL_SWEEP_STATUS)[keyof typeof EMAIL_SWEEP_STATUS]

export const CALL_DIRECTION = {
  INBOUND: 'inbound',
  OUTBOUND: 'outbound',
} as const
export type CallDirection = (typeof CALL_DIRECTION)[keyof typeof CALL_DIRECTION]

export const CALL_PROCESSING_STATUS = {
  PENDING: 'pending',
  TRANSCRIBING: 'transcribing',
  SUMMARIZING: 'summarizing',
  COMPLETED: 'completed',
  FAILED: 'failed',
} as const
export type CallProcessingStatus =
  (typeof CALL_PROCESSING_STATUS)[keyof typeof CALL_PROCESSING_STATUS]

export const STORE_CREDIT_STATUS = {
  REQUESTED: 'requested',
  ONBOARDING: 'onboarding',
  ACTIVE: 'active',
  PAUSED: 'paused',
  DEPLETED: 'depleted',
} as const
export type StoreCreditStatus =
  (typeof STORE_CREDIT_STATUS)[keyof typeof STORE_CREDIT_STATUS]

export const STORE_CREDIT_TX_TYPE = {
  CREDIT_ADD: 'credit_add',
  CREDIT_REDEEM: 'credit_redeem',
  ADJUSTMENT: 'adjustment',
  IMPORT_OPENING: 'import_opening',
} as const
export type StoreCreditTxType =
  (typeof STORE_CREDIT_TX_TYPE)[keyof typeof STORE_CREDIT_TX_TYPE]

export const REQUEST_TYPE_LABELS: Record<RequestType, string> = {
  new_booking: 'New Booking',
  change_time: 'Change Time',
  change_therapist: 'Change Therapist',
  store_credit: 'Store Credit',
  inquiry: 'Inquiry',
  purchase_order: 'Purchase Order',
  other: 'Other',
}

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  open: 'Open',
  in_progress: 'In Progress',
  done: 'Done',
}

export const TASK_SOURCE_LABELS: Record<TaskSource, string> = {
  manual: 'Manual',
  phone_ai: 'Phone AI',
  kakaotalk: 'KakaoTalk',
  store_credit: 'Store Credit',
  walk_in: 'Walk-in',
  gmail: 'Email',
  website_form: 'Website Form',
  other: 'Other',
}

export const EMAIL_CATEGORY_LABELS: Record<EmailCategory, string> = {
  website_form: 'Website Form',
  customer_booking: 'Customer Booking',
  customer_inquiry: 'Customer Inquiry',
  store_credit: 'Store Credit',
  purchase_order: 'Purchase Order',
  vendor_ops: 'Vendor / Ops',
  non_business: 'Non-Business',
}

export const EMAIL_TRIAGE_STATUS_LABELS: Record<EmailTriageStatus, string> = {
  task_created: 'Task Created',
  skipped: 'Skipped',
  promoted: 'Promoted',
  failed: 'Failed',
}

export const EMAIL_SWEEP_STATUS_LABELS: Record<EmailSweepStatus, string> = {
  running: 'Running',
  completed: 'Completed',
  partial: 'Partial',
  failed: 'Failed',
}

export const CALL_DIRECTION_LABELS: Record<CallDirection, string> = {
  inbound: 'Incoming',
  outbound: 'Outgoing',
}

export const CALL_PROCESSING_STATUS_LABELS: Record<CallProcessingStatus, string> = {
  pending: 'Pending',
  transcribing: 'Transcribing',
  summarizing: 'Summarizing',
  completed: 'Completed',
  failed: 'Failed',
}

export const STORE_CREDIT_STATUS_LABELS: Record<StoreCreditStatus, string> = {
  requested: 'Requested',
  onboarding: 'Onboarding',
  active: 'Active',
  paused: 'Paused',
  depleted: 'Depleted',
}

export const STORE_CREDIT_TX_TYPE_LABELS: Record<StoreCreditTxType, string> = {
  credit_add: 'Credit Added',
  credit_redeem: 'Redeemed',
  adjustment: 'Adjustment',
  import_opening: 'Sheet Import',
}
