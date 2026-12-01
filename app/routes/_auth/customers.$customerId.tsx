import { useEffect, useState } from 'react'
import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { toast } from 'sonner'
import { ArrowLeft, UserX } from 'lucide-react'
import {
  deleteCustomer as deleteCustomerFn,
  fetchCustomerDetail,
} from '~/server/customers'
import { deleteTask as deleteTaskFn, updateTaskStatus } from '~/server/tasks'
import type { TaskStatus } from '~/lib/constants'
import type { TaskWithStaff } from '~/components/TaskRow'
import { CustomerDetailView } from '~/components/customers/CustomerDetailView'
import { CustomerFormDialog } from '~/components/customers/CustomerFormDialog'
import { TaskForm } from '~/components/TaskForm'
import { DeleteTaskDialog } from '~/components/DeleteTaskDialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog'
import { Button } from '~/components/ui/button'

export const Route = createFileRoute('/_auth/customers/$customerId')({
  loader: async ({ params }) => {
    const detail = await fetchCustomerDetail({
      data: { customerId: params.customerId },
    })
    return { detail }
  },
  component: CustomerDetailPage,
})

function CustomerDetailPage() {
  const { detail } = Route.useLoaderData()
  const router = useRouter()
  const navigate = useNavigate()

  const [tasks, setTasks] = useState<TaskWithStaff[]>(detail?.tasks ?? [])
  const [editCustomerOpen, setEditCustomerOpen] = useState(false)
  const [deleteCustomerOpen, setDeleteCustomerOpen] = useState(false)
  const [isDeletingCustomer, setIsDeletingCustomer] = useState(false)

  const [taskFormOpen, setTaskFormOpen] = useState(false)
  const [taskFormMode, setTaskFormMode] = useState<'create' | 'edit'>('create')
  const [editingTask, setEditingTask] = useState<TaskWithStaff | undefined>(undefined)

  const [deleteTaskOpen, setDeleteTaskOpen] = useState(false)
  const [deletingTaskId, setDeletingTaskId] = useState<string | null>(null)
  const [isDeletingTask, setIsDeletingTask] = useState(false)

  useEffect(() => {
    setTasks(detail?.tasks ?? [])
  }, [detail])

  if (!detail) {
    return (
      <main className="px-5 lg:px-8 py-12 max-w-[960px]">
        <div className="bg-card border border-border rounded-md p-10 text-center space-y-3">
          <div className="h-11 w-11 rounded-md border border-border bg-secondary flex items-center justify-center mx-auto">
            <UserX className="h-5 w-5 text-muted-foreground" />
          </div>
          <h1 className="text-lg font-semibold text-foreground">Customer not found</h1>
          <p className="text-sm text-muted-foreground">
            This customer record may have been removed or the link is invalid.
          </p>
          <Link
            to="/customers"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline pt-1"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Customers
          </Link>
        </div>
      </main>
    )
  }

  const { customer } = detail

  async function handleTaskStatusChange(taskId: string, newStatus: TaskStatus) {
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, status: newStatus } : t)),
    )
    try {
      await updateTaskStatus({ data: { id: taskId, status: newStatus } })
      void router.invalidate()
    } catch {
      toast.error('Failed to update task status.')
      void router.invalidate()
    }
  }

  function handleCreateTask() {
    setTaskFormMode('create')
    setEditingTask(undefined)
    setTaskFormOpen(true)
  }

  function handleEditTask(task: TaskWithStaff) {
    setTaskFormMode('edit')
    setEditingTask(task)
    setTaskFormOpen(true)
  }

  function handleDeleteTaskRequest(taskId: string) {
    setDeletingTaskId(taskId)
    setTaskFormOpen(false)
    setDeleteTaskOpen(true)
  }

  async function handleDeleteTaskConfirm() {
    if (!deletingTaskId) return
    setIsDeletingTask(true)
    try {
      await deleteTaskFn({ data: { id: deletingTaskId } })
      toast.success('Task deleted')
      void router.invalidate()
    } catch {
      toast.error('Failed to delete task')
    } finally {
      setIsDeletingTask(false)
      setDeleteTaskOpen(false)
      setDeletingTaskId(null)
    }
  }

  async function handleDeleteCustomerConfirm() {
    setIsDeletingCustomer(true)
    try {
      await deleteCustomerFn({ data: { id: customer.id } })
      toast.success('Customer deleted')
      setDeleteCustomerOpen(false)
      await navigate({ to: '/customers' })
      void router.invalidate()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete customer')
    } finally {
      setIsDeletingCustomer(false)
    }
  }

  return (
    <main className="flex flex-col min-h-full">
      <CustomerDetailView
        detail={detail}
        tasks={tasks}
        onEditCustomer={() => setEditCustomerOpen(true)}
        onDeleteCustomer={() => setDeleteCustomerOpen(true)}
        onCreateTask={handleCreateTask}
        onEditTask={handleEditTask}
        onTaskStatusChange={handleTaskStatusChange}
      />

      <CustomerFormDialog
        mode="edit"
        customer={customer}
        open={editCustomerOpen}
        onOpenChange={setEditCustomerOpen}
        onSuccess={() => void router.invalidate()}
        onDelete={() => {
          setEditCustomerOpen(false)
          setDeleteCustomerOpen(true)
        }}
      />

      <TaskForm
        mode={taskFormMode}
        task={editingTask}
        open={taskFormOpen}
        onOpenChange={setTaskFormOpen}
        onDelete={handleDeleteTaskRequest}
        onSuccess={() => void router.invalidate()}
        initialCustomer={{
          id: customer.id,
          name: customer.name,
          phone: customer.phone,
        }}
      />

      <DeleteTaskDialog
        open={deleteTaskOpen}
        onOpenChange={setDeleteTaskOpen}
        onConfirm={handleDeleteTaskConfirm}
        isDeleting={isDeletingTask}
      />

      <Dialog open={deleteCustomerOpen} onOpenChange={setDeleteCustomerOpen}>
        <DialogContent className="sm:max-w-sm bg-card border border-border">
          <DialogHeader>
            <DialogTitle>Delete customer?</DialogTitle>
            <DialogDescription>
              This permanently removes <strong>{customer.name}</strong> and any attached store credit records. Linked tasks and call logs will remain unlinked.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-row justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteCustomerOpen(false)}
              disabled={isDeletingCustomer}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleDeleteCustomerConfirm}
              disabled={isDeletingCustomer}
            >
              {isDeletingCustomer ? 'Deleting...' : 'Delete Customer'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  )
}
