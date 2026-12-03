-- Maison Control Tower — Supabase pg_cron + pg_net Schedule for 30-Minute Gmail Sweep
-- Compatible with Vercel Hobby (no vercel.json cron limits).
--
-- Instructions:
-- 1. Enable pg_cron and pg_net (included below).
-- 2. Replace the two placeholder values below with your real Vercel URL and CRON_SECRET.
-- 3. Run this script once in the Supabase SQL Editor.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Remove old Vault secrets if re-running setup
DELETE FROM vault.secrets WHERE name IN ('maison_app_url', 'maison_cron_secret');

-- Store app URL & CRON_SECRET encrypted in Supabase Vault
-- UPDATE THESE TWO VALUES BEFORE RUNNING:
SELECT vault.create_secret('https://your-maison-app.vercel.app', 'maison_app_url');
SELECT vault.create_secret('replace-with-your-cron-secret', 'maison_cron_secret');

-- Unschedule existing job if present so re-runs stay idempotent
SELECT cron.unschedule(jobid)
FROM cron.job
WHERE jobname = 'maison-gmail-sweep-30m';

-- Schedule 30-minute Gmail sweep with 55s pg_net timeout
SELECT cron.schedule(
  'maison-gmail-sweep-30m',
  '*/30 * * * *',
  $$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'maison_app_url') || '/api/cron/gmail-sweep',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'maison_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
  $$
);

-- Verify scheduled job:
-- SELECT jobid, jobname, schedule, active FROM cron.job WHERE jobname = 'maison-gmail-sweep-30m';
-- Inspect recent runs:
-- SELECT * FROM cron.job_run_details ORDER BY start_time DESC LIMIT 10;
