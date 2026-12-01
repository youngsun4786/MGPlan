import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { getSupabaseServerClient } from '~/lib/supabase.server'
import type { ControlTowerKpiMetrics } from '~/lib/a2ui/surfaces'
import type { StoreCreditStatus, TaskStatus } from '~/lib/constants'

/**
 * Pure KPI aggregation helper using integer-cent arithmetic for CAD credits.
 */
export function computeControlTowerKpis(input: {
  tasks: Array<{ status: TaskStatus }>
  aiCallsToday: number
  creditAccounts: Array<{ status: StoreCreditStatus; balance_cents: number }>
}): ControlTowerKpiMetrics {
  let openTasks = 0
  let inProgressTasks = 0
  for (const task of input.tasks) {
    if (task.status === 'open') openTasks += 1
    else if (task.status === 'in_progress') inProgressTasks += 1
  }

  let pendingCreditRequests = 0
  let totalActiveCreditsCents = 0
  for (const account of input.creditAccounts) {
    if (account.status === 'requested') {
      pendingCreditRequests += 1
    }
    if (account.balance_cents > 0) {
      totalActiveCreditsCents += Math.trunc(account.balance_cents)
    }
  }

  return {
    openTasks,
    inProgressTasks,
    aiCallsToday: input.aiCallsToday,
    pendingCreditRequests,
    totalActiveCreditsCents,
  }
}

// Fetch live Control Tower KPI metrics for the A2UI v1.0 KPI strip
export const fetchControlTowerKpis = createServerFn({ method: 'GET' }).handler(
  async (): Promise<ControlTowerKpiMetrics> => {
    const request = getRequest()
    const supabase = getSupabaseServerClient(request.headers)

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) throw new Error('Unauthorized')

    const startOfToday = new Date()
    startOfToday.setUTCHours(0, 0, 0, 0)

    const [tasksRes, callsRes, creditsRes] = await Promise.all([
      supabase
        .from('tasks')
        .select('status')
        .in('status', ['open', 'in_progress']),
      supabase
        .from('call_records')
        .select('id', { count: 'exact', head: true })
        .gte('recorded_at', startOfToday.toISOString()),
      supabase.from('store_credit_accounts').select('status, balance_cents'),
    ])

    if (tasksRes.error) throw new Error(tasksRes.error.message)
    if (callsRes.error) throw new Error(callsRes.error.message)
    if (creditsRes.error) throw new Error(creditsRes.error.message)

    return computeControlTowerKpis({
      tasks: (tasksRes.data ?? []) as Array<{ status: TaskStatus }>,
      aiCallsToday: callsRes.count ?? 0,
      creditAccounts: (creditsRes.data ?? []) as Array<{
        status: StoreCreditStatus
        balance_cents: number
      }>,
    })
  },
)
