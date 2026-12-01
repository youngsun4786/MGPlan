import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/_auth/calls')({
  component: CallsPlaceholderPage,
})

function CallsPlaceholderPage() {
  return (
    <main className="max-w-[1120px] mx-auto w-full px-4 py-6">
      <h1 className="font-heading text-2xl font-semibold tracking-tight">Phone Calls</h1>
      <p className="text-sm text-muted-foreground mt-1">
        Work phone AI call log loading...
      </p>
    </main>
  )
}
