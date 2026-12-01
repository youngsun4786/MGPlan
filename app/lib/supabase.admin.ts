import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

/**
 * Server-only Supabase service-role client.
 * Used exclusively by authenticated webhook endpoints (e.g., POST /api/webhooks/calls)
 * and server-side admin workflows. NEVER import from client components or expose via VITE_.
 */
export function getSupabaseAdminClient() {
  const url = process.env.SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !serviceRoleKey) {
    throw new Error(
      'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variable for admin client.',
    )
  }

  return createClient<Database>(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })
}
