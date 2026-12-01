import { useCallback, useMemo, useState } from 'react'
import { createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'
import type { ActionPayload } from '@a2ui/web_core/v1_0'
import { Plus } from 'lucide-react'
import { fetchTasks, deleteTask as deleteTaskFn } from '~/server/tasks'
import { fetchControlTowerKpis } from '~/server/dashboard'
import { fetchCustomers } from '~/server/customers'
import { buildControlTowerKpiSurface } from '~/lib/a2ui/surfaces'
import { MaisonA2uiSurface } from '~/components/a2ui/MaisonA2uiSurface'
import { TaskBoard } from '~/components/TaskBoard'
import { TaskForm } from '~/components/TaskForm'
import { DeleteTaskDialog } from '~/components/DeleteTaskDialog'
import { OfflineShell } from '~/components/OfflineShell'
import { useOnlineStatus } from '~/hooks/useOnlineStatus'
import { useFilterState } from '~/hooks/useFilterState'
import { FilterBar } from '~/components/FilterBar'
import { Button } from '~/components/ui/button'
import type { TaskWithStaff } from '~/components/TaskRow'

export const Route = createFileRoute('/_auth/')({
  loader: async () => {
    const [tasks, kpis, customers] = await Promise.all([
      fetchTasks(),
      fetchControlTowerKpis(),
      fetchCustomers(),
    ])
    return {
      tasks,
      kpis,
      customerOptions: customers.map((c) => ({
        id: c.id,
        name: c.name,
        phone: c.phone,
      })),
    }
  },
  component: BoardPage,
})

function BoardPage() {
  const { tasks, kpis, customerOptions } = Route.useLoaderData()
  const navigate = useNavigate()
  const router = useRouter()
  const isOnline = useOnlineStatus()

  const {
    filters,
    toggleStatus,
    toggleRequestType,
    toggleSource,
    setDateFrom,
    setDateTo,
    setSearch,
    toggleSort,
    clearAll,
    hasActiveFilters,
  } = useFilterState()

  // Form dialog state
  const [formOpen, setFormOpen] = useState(false)
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create')
  const [editingTask, setEditingTask] = useState<TaskWithStaff | undefined>(undefined)

  // Delete dialog state
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deletingTaskId, setDeletingTaskId] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const kpiMessages = useMemo(() => buildControlTowerKpiSurface(kpis), [kpis])

  const handleKpiAction = useCallback(
    (action: ActionPayload) => {
      if (action.name !== 'navigate') return
      const target = action.context?.to
      if (target === '/calls') {
        void navigate({ to: '/calls' })
      } else if (target === '/credits') {
        void navigate({ to: '/credits' })
      } else if (target === '/customers') {
        void navigate({ to: '/customers' })
      } else if (target === '/') {
        if (!filters.statuses.has('open') || filters.statuses.size !== 1) {
          clearAll()
          toggleStatus('open')
        }
      }
    },
    [navigate, filters.statuses, clearAll, toggleStatus],
  )

  function handleCreateTask() {
    setFormMode('create')
    setEditingTask(undefined)
    setFormOpen(true)
  }

  function handleEditTask(task: TaskWithStaff) {
    setFormMode('edit')
    setEditingTask(task)
    setFormOpen(true)
  }

  function handleDeleteRequest(taskId: string) {
    setDeletingTaskId(taskId)
    setFormOpen(false)
    setDeleteOpen(true)
  }

  async function handleDeleteConfirm() {
    if (!deletingTaskId) return
    setIsDeleting(true)
    try {
      await deleteTaskFn({ data: { id: deletingTaskId } })
      void router.invalidate()
    } finally {
      setIsDeleting(false)
      setDeleteOpen(false)
      setDeletingTaskId(null)
    }
  }

  if (!isOnline && !tasks) {
    return <OfflineShell />
  }

  return (
    <main className="pt-4">
      <div className="max-w-[960px] mx-auto w-full px-4 mb-4 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="font-heading text-2xl font-semibold tracking-tight">
              Control Tower
            </h1>
            <p className="text-sm text-muted-foreground">
              Unified customer requests across phone AI, KakaoTalk, store credits, and front desk.
            </p>
          </div>
          <Button
            className="bg-primary text-primary-foreground hover:bg-primary/90 min-h-[38px] rounded-xl px-3.5 gap-1.5 text-sm font-medium transition-all glow-accent shrink-0"
            onClick={handleCreateTask}
          >
            <Plus className="h-4 w-4" />
            <span>New Request</span>
          </Button>
        </div>

        {/* Declarative A2UI v1.0 Control Tower KPI strip */}
        <section aria-label="Control Tower KPIs">
          <MaisonA2uiSurface messages={kpiMessages} onAction={handleKpiAction} />
        </section>
      </div>

      <FilterBar
        filters={filters}
        toggleStatus={toggleStatus}
        toggleRequestType={toggleRequestType}
        toggleSource={toggleSource}
        setDateFrom={setDateFrom}
        setDateTo={setDateTo}
        setSearch={setSearch}
        toggleSort={toggleSort}
        clearAll={clearAll}
        hasActiveFilters={hasActiveFilters}
      />
      <TaskBoard
        initialTasks={tasks}
        onEditTask={handleEditTask}
        filters={filters}
        onClearFilters={clearAll}
      />
      <TaskForm
        mode={formMode}
        task={editingTask}
        open={formOpen}
        onOpenChange={setFormOpen}
        onDelete={handleDeleteRequest}
        onSuccess={() => void router.invalidate()}
        customers={customerOptions}
      />
      <DeleteTaskDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onConfirm={handleDeleteConfirm}
        isDeleting={isDeleting}
      />
    </main>
  )
}
