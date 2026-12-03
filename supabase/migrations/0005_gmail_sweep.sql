-- Maison Control Tower — 30-Minute Gmail Sweep & Inbox Triage (0005)
-- Additive & backward-compatible with 0001..0004 and wallet-generator merge.
-- Reserved wallet-generator table names remain untouched.

-- 1. Extend existing enums & add email triage enums
ALTER TYPE public.task_source ADD VALUE IF NOT EXISTS 'gmail';
ALTER TYPE public.task_source ADD VALUE IF NOT EXISTS 'website_form';

ALTER TYPE public.request_type ADD VALUE IF NOT EXISTS 'purchase_order';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'email_category') THEN
    CREATE TYPE public.email_category AS ENUM (
      'website_form',
      'customer_booking',
      'customer_inquiry',
      'store_credit',
      'purchase_order',
      'vendor_ops',
      'non_business'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'email_triage_status') THEN
    CREATE TYPE public.email_triage_status AS ENUM (
      'task_created',
      'skipped',
      'promoted',
      'failed'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'email_sweep_status') THEN
    CREATE TYPE public.email_sweep_status AS ENUM (
      'running',
      'completed',
      'partial',
      'failed'
    );
  END IF;
END
$$;

-- 2. Email-based customer lookup index (for email-only customers & website forms)
CREATE INDEX IF NOT EXISTS customers_email_lower_idx
  ON public.customers (lower(email))
  WHERE email IS NOT NULL;

-- 3. Email Sweep Runs (Cron & manual audit trail + concurrency guard)
CREATE TABLE IF NOT EXISTS public.email_sweep_runs (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger_type      text NOT NULL CHECK (trigger_type IN ('cron', 'manual')),
  triggered_by      uuid REFERENCES public.staff(id) ON DELETE SET NULL,
  status            public.email_sweep_status NOT NULL DEFAULT 'running',
  query_used        text NOT NULL DEFAULT '',
  messages_scanned  integer NOT NULL DEFAULT 0 CHECK (messages_scanned >= 0),
  tasks_created     integer NOT NULL DEFAULT 0 CHECK (tasks_created >= 0),
  skipped_count     integer NOT NULL DEFAULT 0 CHECK (skipped_count >= 0),
  error_count       integer NOT NULL DEFAULT 0 CHECK (error_count >= 0),
  error_message     text,
  started_at        timestamptz NOT NULL DEFAULT now(),
  finished_at       timestamptz
);

CREATE INDEX IF NOT EXISTS email_sweep_runs_started_at_idx
  ON public.email_sweep_runs (started_at DESC);

ALTER TABLE public.email_sweep_runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated staff can select email_sweep_runs"
  ON public.email_sweep_runs FOR SELECT TO authenticated USING (true);
CREATE POLICY "authenticated staff can insert email_sweep_runs"
  ON public.email_sweep_runs FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "authenticated staff can update email_sweep_runs"
  ON public.email_sweep_runs FOR UPDATE TO authenticated USING (true);

-- 4. Email Records (Idempotent archive of swept Gmail messages)
CREATE TABLE IF NOT EXISTS public.email_records (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gmail_message_id      text NOT NULL UNIQUE,
  gmail_thread_id       text,
  sweep_run_id          uuid REFERENCES public.email_sweep_runs(id) ON DELETE SET NULL,
  received_at           timestamptz NOT NULL DEFAULT now(),
  sender_name           text,
  sender_email          text NOT NULL,
  reply_to              text,
  subject               text NOT NULL DEFAULT '',
  snippet               text,
  body_text             text,
  has_attachments       boolean NOT NULL DEFAULT false,
  attachment_names      text[] NOT NULL DEFAULT '{}',
  category              public.email_category NOT NULL DEFAULT 'non_business',
  is_business_relevant  boolean NOT NULL DEFAULT false,
  confidence            numeric(4,3),
  relevance_reason      text,
  summary               text,
  extracted_data        jsonb,
  a2ui_messages         jsonb,
  triage_status         public.email_triage_status NOT NULL DEFAULT 'skipped',
  customer_id           uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  task_id               uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  error_message         text,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS email_records_received_at_idx
  ON public.email_records (received_at DESC);
CREATE INDEX IF NOT EXISTS email_records_triage_status_idx
  ON public.email_records (triage_status);
CREATE INDEX IF NOT EXISTS email_records_customer_id_idx
  ON public.email_records (customer_id);

CREATE TRIGGER email_records_updated_at
  BEFORE UPDATE ON public.email_records
  FOR EACH ROW EXECUTE PROCEDURE public.update_updated_at();

ALTER TABLE public.email_records ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated staff can select email_records"
  ON public.email_records FOR SELECT TO authenticated USING (true);
CREATE POLICY "authenticated staff can insert email_records"
  ON public.email_records FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "authenticated staff can update email_records"
  ON public.email_records FOR UPDATE TO authenticated USING (true);
CREATE POLICY "authenticated staff can delete email_records"
  ON public.email_records FOR DELETE TO authenticated USING (true);

-- 5. Evolve Tasks for Email Linking & Email-Only Contacts
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS email_record_id uuid REFERENCES public.email_records(id) ON DELETE SET NULL;

ALTER TABLE public.tasks
  ALTER COLUMN phone SET DEFAULT '';

CREATE INDEX IF NOT EXISTS tasks_email_record_id_idx
  ON public.tasks (email_record_id);

-- 6. Realtime Publication
ALTER PUBLICATION supabase_realtime ADD TABLE public.email_sweep_runs;
ALTER PUBLICATION supabase_realtime ADD TABLE public.email_records;
