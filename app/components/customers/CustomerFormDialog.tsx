import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { z } from 'zod'
import { Lock, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { createCustomerSchema } from '~/lib/schemas'
import { createCustomer, updateCustomer } from '~/server/customers'
import { formatPhone, normalizePhone } from '~/lib/phone'
import type { Customer } from '~/lib/database.types'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '~/components/ui/dialog'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'

type CustomerFormValues = z.input<typeof createCustomerSchema>

interface CustomerFormDialogProps {
  mode: 'create' | 'edit'
  customer?: Customer
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: (customer: Customer) => void
  onDelete?: (customerId: string) => void
}

const emptyDefaults: CustomerFormValues = {
  name: '',
  phone: '',
  email: '',
  notes: '',
  tags: [],
}

function getDefaults(customer?: Customer): CustomerFormValues {
  if (!customer) return { ...emptyDefaults }
  return {
    name: customer.name,
    phone: customer.phone ?? '',
    email: customer.email ?? '',
    notes: customer.notes ?? '',
    tags: customer.tags ?? [],
  }
}

export function CustomerFormDialog({
  mode,
  customer,
  open,
  onOpenChange,
  onSuccess,
  onDelete,
}: CustomerFormDialogProps) {
  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CustomerFormValues>({
    resolver: zodResolver(createCustomerSchema),
    defaultValues: getDefaults(customer),
  })

  const [tags, setTags] = useState<string[]>(customer?.tags ?? [])
  const [tagInput, setTagInput] = useState('')

  const watchedPhone = watch('phone')
  const normalizedPreview = normalizePhone(watchedPhone)

  useEffect(() => {
    if (open) {
      if (mode === 'edit' && customer) {
        reset(getDefaults(customer))
        setTags(customer.tags ?? [])
      } else {
        reset({ ...emptyDefaults })
        setTags([])
      }
      setTagInput('')
    }
  }, [open, mode, customer, reset])

  function handleAddTag() {
    const pieces = tagInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (pieces.length === 0) return

    setTags((prev) => {
      const existingLower = new Set(prev.map((t) => t.toLowerCase()))
      const next = [...prev]
      for (const piece of pieces) {
        if (!existingLower.has(piece.toLowerCase())) {
          existingLower.add(piece.toLowerCase())
          next.push(piece)
        }
      }
      return next
    })
    setTagInput('')
  }

  function handleRemoveTag(tagToRemove: string) {
    setTags((prev) => prev.filter((t) => t !== tagToRemove))
  }

  async function onSubmit(data: CustomerFormValues) {
    // Capture any pending text in tagInput when user submits directly
    const finalTags = [...tags]
    if (tagInput.trim()) {
      for (const piece of tagInput.split(',').map((s) => s.trim()).filter(Boolean)) {
        if (!finalTags.some((t) => t.toLowerCase() === piece.toLowerCase())) {
          finalTags.push(piece)
        }
      }
    }

    try {
      const saved =
        mode === 'create'
          ? await createCustomer({
              data: {
                name: data.name,
                phone: data.phone || null,
                email: data.email || null,
                notes: data.notes || null,
                tags: finalTags,
              },
            })
          : await updateCustomer({
              data: {
                id: customer!.id,
                name: data.name,
                phone: data.phone || null,
                email: data.email || null,
                notes: data.notes || null,
                tags: finalTags,
              },
            })

      toast.success(mode === 'create' ? 'Customer created' : 'Customer updated')
      onOpenChange(false)
      onSuccess?.(saved)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save customer')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {mode === 'create' ? 'New Customer' : 'Edit Customer'}
          </DialogTitle>
        </DialogHeader>

        {mode === 'edit' && customer && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-secondary/30 px-3 py-2 text-xs">
            <div className="flex items-center gap-1.5 text-muted-foreground min-w-0">
              <Lock className="h-3.5 w-3.5 shrink-0 text-primary/70" />
              <span className="truncate font-mono text-foreground/90">
                {customer.identity_key}
              </span>
            </div>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground/70 shrink-0">
              Immutable ID
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
          {/* Name */}
          <div className="space-y-1.5">
            <Label htmlFor="customer_name">
              Full Name
              <span className="text-destructive ml-1">*</span>
            </Label>
            <Input
              id="customer_name"
              placeholder="e.g. Mina Park"
              {...register('name')}
              aria-describedby={errors.name ? 'customer_name-error' : undefined}
            />
            {errors.name && (
              <p id="customer_name-error" className="text-destructive text-sm" role="alert">
                {errors.name.message}
              </p>
            )}
          </div>

          {/* Phone */}
          <div className="space-y-1.5">
            <Label htmlFor="customer_phone">Phone Number</Label>
            <Input
              id="customer_phone"
              type="tel"
              placeholder="(416) 555-0199"
              {...register('phone')}
            />
            {normalizedPreview && (
              <p className="text-xs text-muted-foreground tabular-nums">
                Normalized: {formatPhone(normalizedPreview)} ({normalizedPreview})
              </p>
            )}
          </div>

          {/* Email */}
          <div className="space-y-1.5">
            <Label htmlFor="customer_email">Email</Label>
            <Input
              id="customer_email"
              type="email"
              placeholder="mina@example.com"
              {...register('email')}
              aria-describedby={errors.email ? 'customer_email-error' : undefined}
            />
            {errors.email && (
              <p id="customer_email-error" className="text-destructive text-sm" role="alert">
                {errors.email.message}
              </p>
            )}
          </div>

          {/* Tags */}
          <div className="space-y-1.5">
            <Label htmlFor="customer_tags">Tags</Label>
            <div className="flex gap-2">
              <Input
                id="customer_tags"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleAddTag()
                  }
                }}
                placeholder="VIP, Deep Tissue, Korean..."
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 h-9 px-3"
                onClick={handleAddTag}
              >
                <Plus className="h-3.5 w-3.5 mr-1" />
                Add
              </Button>
            </div>
            {tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary"
                  >
                    {tag}
                    <button
                      type="button"
                      onClick={() => handleRemoveTag(tag)}
                      aria-label={`Remove tag ${tag}`}
                      className="hover:text-foreground transition-colors"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <Label htmlFor="customer_notes">Notes</Label>
            <textarea
              id="customer_notes"
              placeholder="Therapist preferences, allergies, pressure notes..."
              {...register('notes')}
              className="flex w-full rounded-lg border border-input bg-secondary/30 px-3 py-2 text-sm text-foreground outline-none transition-colors focus-visible:border-primary/30 focus-visible:ring-2 focus-visible:ring-primary/30 min-h-[84px] resize-y placeholder:text-muted-foreground/40"
            />
          </div>

          <DialogFooter className="flex-row justify-between pt-1">
            {mode === 'edit' && customer && onDelete && (
              <Button
                type="button"
                variant="destructive"
                className="min-h-[40px]"
                onClick={() => onDelete(customer.id)}
              >
                Delete
              </Button>
            )}
            <div className="flex gap-2 ml-auto">
              <Button
                type="button"
                variant="ghost"
                className="min-h-[40px]"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
                className="bg-primary hover:bg-primary/90 text-primary-foreground min-h-[40px] rounded-xl glow-accent"
              >
                {isSubmitting
                  ? mode === 'create'
                    ? 'Creating...'
                    : 'Saving...'
                  : mode === 'create'
                    ? 'Create Customer'
                    : 'Save Changes'}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
