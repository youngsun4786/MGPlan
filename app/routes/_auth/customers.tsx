import { useState } from 'react'
import {
  createFileRoute,
  Outlet,
  useChildMatches,
  useRouter,
} from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { fetchCustomers } from '~/server/customers'
import { CustomerDirectory } from '~/components/customers/CustomerDirectory'
import { CustomerFormDialog } from '~/components/customers/CustomerFormDialog'
import { Button } from '~/components/ui/button'

export const Route = createFileRoute('/_auth/customers')({
  loader: async () => {
    const customers = await fetchCustomers()
    return { customers }
  },
  component: CustomersRouteComponent,
})

function CustomersRouteComponent() {
  const childMatches = useChildMatches()
  const { customers } = Route.useLoaderData()
  const router = useRouter()
  const [createOpen, setCreateOpen] = useState(false)

  if (childMatches.length > 0) {
    return <Outlet />
  }

  return (
    <main className="flex flex-col min-h-full">
      <header className="h-16 px-5 lg:px-8 border-b border-border bg-background flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Customers
        </h1>
        <Button
          onClick={() => setCreateOpen(true)}
          className="bg-primary text-primary-foreground hover:bg-primary/90 h-9 rounded-md px-3.5 gap-1.5 text-sm font-medium shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>New Customer</span>
        </Button>
      </header>

      <CustomerDirectory
        customers={customers}
        onCreateClick={() => setCreateOpen(true)}
      />

      <CustomerFormDialog
        mode="create"
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSuccess={() => void router.invalidate()}
      />
    </main>
  )
}
