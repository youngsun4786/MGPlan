import { useState, useEffect, useRef } from 'react'
import { supabaseBrowserClient } from '~/lib/supabase.browser'
import { fetchTasks, updateTaskStatus } from '~/server/tasks'
import type { Task } from '~/lib/database.types'
import type { TaskStatus } from '~/lib/constants'
import { TaskRow, type TaskWithStaff } from '~/components/TaskRow'
import { applyFilters, type FilterState } from '~/lib/filters'
import { toast } from 'sonner'
import { Inbox, SearchX } from 'lucide-react'

interface TaskBoardProps {
  initialTasks: TaskWithStaff[]
  onEditTask: (task: TaskWithStaff) => void
  filters: FilterState
  onClearFilters: () => void
}

export function TaskBoard({
  initialTasks,
  onEditTask,
  filters,
  onClearFilters,
}: TaskBoardProps) {
  const [tasks, setTasks] = useState<TaskWithStaff[]>(initialTasks)
  const staffMapRef = useRef<Map<string, string>>(new Map())

  useEffect(() => {
    initialTasks.forEach((t) => {
      if (t.staff?.display_name && t.last_updated_by) {
        staffMapRef.current.set(t.last_updated_by, t.staff.display_name)
      }
    })
    setTasks(initialTasks)
  }, [initialTasks])

  function enrichWithStaff(rawTask: Task): TaskWithStaff {
    const displayName = rawTask.last_updated_by
      ? staffMapRef.current.get(rawTask.last_updated_by)
      : undefined
    return {
      ...rawTask,
      staff: displayName ? { display_name: displayName } : null,
    }
  }

  useEffect(() => {
    const channel = supabaseBrowserClient
      .channel('tasks:all')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tasks' },
        async (payload) => {
          if (payload.eventType === 'INSERT') {
            const rawTask = payload.new as Task
            const newTask = enrichWithStaff(rawTask)
            if (!newTask.staff && rawTask.last_updated_by) {
              const { data } = await supabaseBrowserClient
                .from('staff')
                .select('display_name')
                .eq('id', rawTask.last_updated_by)
                .single()
              if (data) {
                staffMapRef.current.set(rawTask.last_updated_by, data.display_name)
                newTask.staff = { display_name: data.display_name }
              }
            }
            setTasks((prev) => [...prev, newTask])
          } else if (payload.eventType === 'UPDATE') {
            const rawTask = payload.new as Task
            const updatedTask = enrichWithStaff(rawTask)
            if (!updatedTask.staff && rawTask.last_updated_by) {
              const { data } = await supabaseBrowserClient
                .from('staff')
                .select('display_name')
                .eq('id', rawTask.last_updated_by)
                .single()
              if (data) {
                staffMapRef.current.set(rawTask.last_updated_by, data.display_name)
                updatedTask.staff = { display_name: data.display_name }
              }
            }
            setTasks((prev) =>
              prev.map((t) => (t.id === updatedTask.id ? updatedTask : t)),
            )
          } else if (payload.eventType === 'DELETE') {
            setTasks((prev) =>
              prev.filter((t) => t.id !== (payload.old as { id: string }).id),
            )
          }
        },
      )
      .subscribe()

    return () => {
      supabaseBrowserClient.removeChannel(channel)
    }
  }, [])

  async function handleStatusChange(taskId: string, newStatus: TaskStatus) {
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, status: newStatus } : t)),
    )
    try {
      await updateTaskStatus({ data: { id: taskId, status: newStatus } })
    } catch {
      toast.error('Failed to update task status. Please try again.')
      const fresh = await fetchTasks()
      setTasks(fresh as TaskWithStaff[])
    }
  }

  const filteredTasks = applyFilters(tasks, filters)

  if (tasks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 px-4">
        <div className="h-11 w-11 rounded-md border border-border bg-card flex items-center justify-center mb-3">
          <Inbox className="h-5 w-5 text-muted-foreground" />
        </div>
        <h2 className="text-base font-semibold text-foreground tracking-tight">
          No tasks yet
        </h2>
        <p className="text-sm text-muted-foreground mt-1 text-center max-w-[300px]">
          Create your first request or connect the work-phone AI webhook to start populating the queue.
        </p>
      </div>
    )
  }

  if (tasks.length > 0 && filteredTasks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 px-4">
        <div className="h-11 w-11 rounded-md border border-border bg-card flex items-center justify-center mb-3">
          <SearchX className="h-5 w-5 text-muted-foreground" />
        </div>
        <h2 className="text-base font-semibold text-foreground tracking-tight">
          No matching tasks
        </h2>
        <p className="text-sm text-muted-foreground mt-1 text-center max-w-[280px]">
          No requests match the active status, channel, or search filters.
        </p>
        <button
          type="button"
          onClick={onClearFilters}
          className="mt-4 text-primary hover:underline font-medium text-sm cursor-pointer"
        >
          Clear filters
        </button>
      </div>
    )
  }

  return (
    <div className="w-full pb-20">
      {/* Architectural tabular column header (desktop) */}
      <div className="hidden lg:grid lg:grid-cols-[16px_210px_136px_1fr_132px_118px] gap-4 px-5 lg:px-8 py-2.5 border-b border-border bg-[var(--surface-subtle)] text-xs font-medium text-muted-foreground">
        <div />
        <div>Customer</div>
        <div>Phone</div>
        <div>Summary &amp; Intake</div>
        <div>Request</div>
        <div className="text-right">Status</div>
      </div>

      {/* Flat hairline-separated rows */}
      <div className="divide-y divide-border bg-card border-b border-border">
        {filteredTasks.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            onStatusChange={handleStatusChange}
            onEdit={onEditTask}
          />
        ))}
      </div>
    </div>
  )
}
