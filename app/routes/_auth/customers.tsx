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

  // Render child detail route (/customers/$customerId) cleanly when matched
  if (childMatches.length > 0) {
    return <Outlet />
  }

  return (
    <main className="max-w-[1120px] mx-auto w-full px-4 py-5 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-semibold tracking-tight">
            Customers
          </h1>
          <p className="text-sm text-muted-foreground">
            Unified CRM directory across phone AI, KakaoTalk, walk-ins, and CAD store credits.
          </p>
        </div>
        <Button
          onClick={() => setCreateOpen(true)}
          className="bg-primary text-primary-foreground hover:bg-primary/90 min-h-[38px] rounded-xl px-3.5 gap-1.5 text-sm font-medium transition-all glow-accent shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>New Customer</span>
        </Button>
      </div>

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
