-- Maison Control Tower CRM Refactor (0004)
-- Additive & backward-compatible with existing staff, tasks, and push_subscriptions.
-- Aligned with ~/Developer/wallet-generator:
--   - public.customers retains immutable identity_key matching ^[a-z0-9][a-z0-9_-]{2,63}$
--   - Pre-merge CAD store credits use store_credit_accounts / store_credit_transactions
--     (leaving customer_balances, ledger_transactions, wallet_passes, wallet_links,
--     sheet_sources, etc. free for the future wallet-generator merge).

-- 1. New Enums & Request Type Extensions
CREATE TYPE public.task_source AS ENUM (
  'manual',
  'phone_ai',
  'kakaotalk',
  'store_credit',
  'walk_in',
  'other'
);

CREATE TYPE public.call_direction AS ENUM ('inbound', 'outbound');

CREATE TYPE public.call_processing_status AS ENUM (
  'pending',
  'transcribing',
  'summarizing',
  'completed',
  'failed'
);

CREATE TYPE public.store_credit_status AS ENUM (
  'requested',
  'onboarding',
  'active',
  'paused',
  'depleted'
);

CREATE TYPE public.store_credit_tx_type AS ENUM (
  'credit_add',
  'credit_redeem',
  'adjustment',
  'import_opening'
);

ALTER TYPE public.request_type ADD VALUE IF NOT EXISTS 'store_credit';
ALTER TYPE public.request_type ADD VALUE IF NOT EXISTS 'inquiry';

-- 2. Customers (Central CRM entity + wallet-generator anchor)
CREATE TABLE public.customers (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  identity_key      text NOT NULL UNIQUE
    DEFAULT ('cust_' || replace(gen_random_uuid()::text, '-', '')),
  name              text NOT NULL,
  phone             text,
  phone_normalized  text,
  email             text,
  notes             text,
  tags              text[] NOT NULL DEFAULT '{}',
  created_by        uuid REFERENCES public.staff(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customers_identity_key_format
    CHECK (identity_key ~ '^[a-z0-9][a-z0-9_-]{2,63}$')
);

CREATE UNIQUE INDEX customers_phone_normalized_unique
  ON public.customers (phone_normalized)
  WHERE phone_normalized IS NOT NULL;

CREATE INDEX customers_name_idx ON public.customers (lower(name));

CREATE OR REPLACE FUNCTION public.protect_customer_identity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.identity_key <> OLD.identity_key THEN
    RAISE EXCEPTION 'customer identity key is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER customers_protect_identity
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE PROCEDURE public.protect_customer_identity();

CREATE TRIGGER customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE PROCEDURE public.update_updated_at();

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated staff can select customers"
  ON public.customers FOR SELECT TO authenticated USING (true);
CREATE POLICY "authenticated staff can insert customers"
  ON public.customers FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "authenticated staff can update customers"
  ON public.customers FOR UPDATE TO authenticated USING (true);
CREATE POLICY "authenticated staff can delete customers"
  ON public.customers FOR DELETE TO authenticated USING (true);

-- 3. Call Records (Work Phone AI Agent archive)
CREATE TABLE public.call_records (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  external_call_id    text UNIQUE,
  direction           public.call_direction NOT NULL,
  caller_phone        text NOT NULL,
  caller_name         text,
  customer_id         uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  duration_seconds    integer CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  recorded_at         timestamptz NOT NULL DEFAULT now(),
  audio_storage_path  text,
  audio_url           text,
  transcript          text,
  summary             text,
  extracted_data      jsonb,
  a2ui_messages       jsonb,
  processing_status   public.call_processing_status NOT NULL DEFAULT 'pending',
  error_message       text,
  task_id             uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  created_by          uuid REFERENCES public.staff(id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX call_records_customer_idx ON public.call_records (customer_id);
CREATE INDEX call_records_recorded_at_idx ON public.call_records (recorded_at DESC);

CREATE TRIGGER call_records_updated_at
  BEFORE UPDATE ON public.call_records
  FOR EACH ROW EXECUTE PROCEDURE public.update_updated_at();

ALTER TABLE public.call_records ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated staff can select call_records"
  ON public.call_records FOR SELECT TO authenticated USING (true);
CREATE POLICY "authenticated staff can insert call_records"
  ON public.call_records FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "authenticated staff can update call_records"
  ON public.call_records FOR UPDATE TO authenticated USING (true);
CREATE POLICY "authenticated staff can delete call_records"
  ON public.call_records FOR DELETE TO authenticated USING (true);

-- Private storage bucket for call recordings
INSERT INTO storage.buckets (id, name, public)
  VALUES ('call-recordings', 'call-recordings', false)
  ON CONFLICT (id) DO NOTHING;

CREATE POLICY "authenticated staff can upload call recordings"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'call-recordings');

CREATE POLICY "authenticated staff can read call recordings"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'call-recordings');

-- 4. Evolve Tasks for Unified Control Tower
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS source public.task_source NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS call_record_id uuid REFERENCES public.call_records(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS summary text;

ALTER TABLE public.tasks
  ALTER COLUMN created_by DROP NOT NULL,
  ALTER COLUMN last_updated_by DROP NOT NULL;

CREATE INDEX IF NOT EXISTS tasks_customer_id_idx ON public.tasks (customer_id);
CREATE INDEX IF NOT EXISTS tasks_source_idx ON public.tasks (source);

-- Backfill customers from existing tasks (digits-only normalization for NA 10/11 digits)
WITH normalized_tasks AS (
  SELECT
    id AS task_id,
    trim(client_name) AS name,
    trim(phone) AS phone,
    CASE
      WHEN length(regexp_replace(phone, '[^0-9]', '', 'g')) = 10
        THEN '+1' || regexp_replace(phone, '[^0-9]', '', 'g')
      WHEN length(regexp_replace(phone, '[^0-9]', '', 'g')) = 11
        AND left(regexp_replace(phone, '[^0-9]', '', 'g'), 1) = '1'
        THEN '+' || regexp_replace(phone, '[^0-9]', '', 'g')
      WHEN length(regexp_replace(phone, '[^0-9]', '', 'g')) >= 7
        THEN '+' || regexp_replace(phone, '[^0-9]', '', 'g')
      ELSE NULL
    END AS phone_normalized,
    created_by,
    created_at
  FROM public.tasks
  WHERE trim(phone) <> ''
),
distinct_phones AS (
  SELECT DISTINCT ON (phone_normalized)
    name,
    phone,
    phone_normalized,
    created_by
  FROM normalized_tasks
  WHERE phone_normalized IS NOT NULL
  ORDER BY phone_normalized, created_at ASC
)
INSERT INTO public.customers (name, phone, phone_normalized, created_by)
SELECT name, phone, phone_normalized, created_by
FROM distinct_phones
ON CONFLICT (phone_normalized) WHERE phone_normalized IS NOT NULL DO NOTHING;

UPDATE public.tasks t
SET customer_id = c.id
FROM public.customers c
WHERE t.customer_id IS NULL
  AND c.phone_normalized IS NOT NULL
  AND c.phone_normalized = CASE
    WHEN length(regexp_replace(t.phone, '[^0-9]', '', 'g')) = 10
      THEN '+1' || regexp_replace(t.phone, '[^0-9]', '', 'g')
    WHEN length(regexp_replace(t.phone, '[^0-9]', '', 'g')) = 11
      AND left(regexp_replace(t.phone, '[^0-9]', '', 'g'), 1) = '1'
      THEN '+' || regexp_replace(t.phone, '[^0-9]', '', 'g')
    WHEN length(regexp_replace(t.phone, '[^0-9]', '', 'g')) >= 7
      THEN '+' || regexp_replace(t.phone, '[^0-9]', '', 'g')
    ELSE NULL
  END;

-- 5. Store Credits (CAD integer cents, pre-merge ledger)
CREATE TABLE public.store_credit_accounts (
  id                         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id                uuid NOT NULL UNIQUE REFERENCES public.customers(id) ON DELETE CASCADE,
  balance_cents              integer NOT NULL DEFAULT 0 CHECK (balance_cents >= 0),
  currency                   text NOT NULL DEFAULT 'CAD' CHECK (currency = 'CAD'),
  version                    bigint NOT NULL DEFAULT 0 CHECK (version >= 0),
  status                     public.store_credit_status NOT NULL DEFAULT 'requested',
  notes                      text,
  external_sheet_workbook_id text,
  external_sheet_row_id      text UNIQUE,
  requested_at               timestamptz NOT NULL DEFAULT now(),
  created_by                 uuid REFERENCES public.staff(id) ON DELETE SET NULL,
  created_at                 timestamptz NOT NULL DEFAULT now(),
  updated_at                 timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX store_credit_accounts_status_idx ON public.store_credit_accounts (status);

CREATE TRIGGER store_credit_accounts_updated_at
  BEFORE UPDATE ON public.store_credit_accounts
  FOR EACH ROW EXECUTE PROCEDURE public.update_updated_at();

ALTER TABLE public.store_credit_accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated staff can select store_credit_accounts"
  ON public.store_credit_accounts FOR SELECT TO authenticated USING (true);
CREATE POLICY "authenticated staff can insert store_credit_accounts"
  ON public.store_credit_accounts FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "authenticated staff can update store_credit_accounts"
  ON public.store_credit_accounts FOR UPDATE TO authenticated USING (true);
CREATE POLICY "authenticated staff can delete store_credit_accounts"
  ON public.store_credit_accounts FOR DELETE TO authenticated USING (true);

CREATE TABLE public.store_credit_transactions (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id          uuid NOT NULL REFERENCES public.store_credit_accounts(id) ON DELETE CASCADE,
  type                public.store_credit_tx_type NOT NULL,
  delta_cents         integer NOT NULL CHECK (delta_cents <> 0),
  currency            text NOT NULL DEFAULT 'CAD' CHECK (currency = 'CAD'),
  balance_after_cents integer NOT NULL CHECK (balance_after_cents >= 0),
  balance_version     bigint NOT NULL CHECK (balance_version >= 1),
  reason              text NOT NULL,
  reference_note      text,
  performed_by        uuid REFERENCES public.staff(id) ON DELETE SET NULL,
  occurred_at         timestamptz NOT NULL DEFAULT now(),
  created_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, balance_version)
);

CREATE INDEX store_credit_transactions_account_idx
  ON public.store_credit_transactions (account_id, occurred_at DESC);

ALTER TABLE public.store_credit_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated staff can select store_credit_transactions"
  ON public.store_credit_transactions FOR SELECT TO authenticated USING (true);
CREATE POLICY "authenticated staff can insert store_credit_transactions"
  ON public.store_credit_transactions FOR INSERT TO authenticated WITH CHECK (true);

-- Atomic RPC for CAD store credit mutations with row-level lock & optimistic version check
CREATE OR REPLACE FUNCTION public.record_store_credit_transaction(
  p_account_id       uuid,
  p_type             public.store_credit_tx_type,
  p_delta_cents      integer,
  p_reason           text,
  p_reference_note   text DEFAULT NULL,
  p_performed_by     uuid DEFAULT NULL,
  p_expected_version bigint DEFAULT NULL
)
RETURNS public.store_credit_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account public.store_credit_accounts%ROWTYPE;
  v_new_balance integer;
  v_new_version bigint;
  v_new_status public.store_credit_status;
  v_tx public.store_credit_transactions%ROWTYPE;
BEGIN
  IF p_delta_cents = 0 THEN
    RAISE EXCEPTION 'delta_cents cannot be zero' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_account
  FROM public.store_credit_accounts
  WHERE id = p_account_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'store_credit_account not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_expected_version IS NOT NULL AND v_account.version <> p_expected_version THEN
    RAISE EXCEPTION 'stale balance version: expected %, actual %', p_expected_version, v_account.version
      USING ERRCODE = '40001';
  END IF;

  v_new_balance := v_account.balance_cents + p_delta_cents;
  IF v_new_balance < 0 THEN
    RAISE EXCEPTION 'insufficient store credit balance' USING ERRCODE = '23514';
  END IF;

  v_new_version := v_account.version + 1;

  v_new_status := v_account.status;
  IF v_new_balance > 0 AND v_account.status IN ('requested', 'onboarding', 'depleted') THEN
    v_new_status := 'active';
  ELSIF v_new_balance = 0 AND v_account.status = 'active' THEN
    v_new_status := 'depleted';
  END IF;

  UPDATE public.store_credit_accounts
  SET
    balance_cents = v_new_balance,
    version = v_new_version,
    status = v_new_status,
    updated_at = now()
  WHERE id = p_account_id;

  INSERT INTO public.store_credit_transactions (
    account_id,
    type,
    delta_cents,
    currency,
    balance_after_cents,
    balance_version,
    reason,
    reference_note,
    performed_by
  )
  VALUES (
    p_account_id,
    p_type,
    p_delta_cents,
    'CAD',
    v_new_balance,
    v_new_version,
    p_reason,
    p_reference_note,
    COALESCE(p_performed_by, auth.uid())
  )
  RETURNING * INTO v_tx;

  RETURN v_tx;
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_store_credit_transaction(
  uuid, public.store_credit_tx_type, integer, text, text, uuid, bigint
) TO authenticated, service_role;

-- 6. Realtime publication
ALTER PUBLICATION supabase_realtime ADD TABLE public.customers;
ALTER PUBLICATION supabase_realtime ADD TABLE public.call_records;
ALTER PUBLICATION supabase_realtime ADD TABLE public.store_credit_accounts;
ALTER PUBLICATION supabase_realtime ADD TABLE public.store_credit_transactions;
