import { useState, useEffect, useRef } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { createTaskSchema } from '~/lib/schemas'
import { createTask, updateTask } from '~/server/tasks'
import { uploadScreenshot } from '~/server/screenshot'
import { validateImageFile, prepareImage, ACCEPTED_EXTENSIONS } from '~/lib/image-utils'
import {
  REQUEST_TYPE_LABELS,
  TASK_SOURCE_LABELS,
  type RequestType,
  type TaskSource,
} from '~/lib/constants'
import type { TaskWithStaff } from '~/components/TaskRow'
import { ImageLightbox } from '~/components/ImageLightbox'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '~/components/ui/select'
import { ImagePlus, X } from 'lucide-react'
import { toast } from 'sonner'

// Use z.input for the form type (before Zod transforms/defaults are applied)
type TaskFormValues = z.input<typeof createTaskSchema>

export interface TaskFormCustomerOption {
  id: string
  name: string
  phone: string | null
}

interface TaskFormProps {
  mode: 'create' | 'edit'
  task?: TaskWithStaff
  open: boolean
  onOpenChange: (open: boolean) => void
  onDelete?: (taskId: string) => void
  onSuccess?: () => void
  customers?: TaskFormCustomerOption[]
  initialCustomer?: TaskFormCustomerOption
}

const AUTO_MATCH_VALUE = '__auto__'

const emptyDefaults: TaskFormValues = {
  client_name: '',
  phone: '',
  service: '',
  preferred_datetime: null,
  notes: '',
  summary: null,
  request_type: undefined as unknown as TaskFormValues['request_type'],
  source: 'manual',
  customer_id: null,
}

function getDefaults(
  task?: TaskWithStaff,
  initialCustomer?: TaskFormCustomerOption,
): TaskFormValues {
  if (task) {
    return {
      client_name: task.client_name,
      phone: task.phone,
      service: task.service ?? '',
      preferred_datetime: task.preferred_datetime,
      notes: task.notes ?? '',
      summary: task.summary ?? null,
      request_type: task.request_type,
      source: task.source ?? 'manual',
      customer_id: task.customer_id ?? null,
    }
  }
  if (initialCustomer) {
    return {
      ...emptyDefaults,
      client_name: initialCustomer.name,
      phone: initialCustomer.phone ?? '',
      customer_id: initialCustomer.id,
    }
  }
  return { ...emptyDefaults }
}

const editEmailTaskSchema = createTaskSchema.extend({
  phone: z.string().trim(),
})

export function TaskForm({
  mode,
  task,
  open,
  onOpenChange,
  onDelete,
  onSuccess,
  customers,
  initialCustomer,
}: TaskFormProps) {
  const allowBlankPhone =
    mode === 'edit' &&
    (task?.source === 'gmail' || task?.source === 'website_form')

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
    control,
    setValue,
    getValues,
  } = useForm<TaskFormValues>({
    resolver: zodResolver(allowBlankPhone ? editEmailTaskSchema : createTaskSchema),
    defaultValues: getDefaults(task, initialCustomer),
  })

  // Image attachment state
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Reset form when dialog opens, task changes, or mode switches.
  useEffect(() => {
    if (open) {
      if (mode === 'edit' && task) {
        reset(getDefaults(task))
        setImagePreviewUrl(task.screenshot_url ?? null)
      } else {
        reset(getDefaults(undefined, initialCustomer))
        setImagePreviewUrl(null)
      }
      setImageFile(null)
    }
  }, [open, task, mode, initialCustomer, reset])

  function handleAttachImage() {
    fileInputRef.current?.click()
  }

  function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''

    const validation = validateImageFile(file)
    if (!validation.valid) {
      toast.error(validation.error)
      return
    }

    setImageFile(file)
    setImagePreviewUrl(URL.createObjectURL(file))
  }

  function handleRemoveImage() {
    setImageFile(null)
    setImagePreviewUrl(null)
  }

  async function onSubmit(data: TaskFormValues) {
    let screenshotUrl: string | null = null

    // Upload new image if attached
    if (imageFile) {
      const { base64, mediaType } = await prepareImage(imageFile)
      const result = await uploadScreenshot({ data: { imageBase64: base64, mediaType } })
      if (result.success) {
        screenshotUrl = result.screenshotUrl
      } else {
        toast.error(result.error)
        return
      }
    } else if (mode === 'edit' && task?.screenshot_url && imagePreviewUrl) {
      // Keep existing screenshot when editing
      screenshotUrl = task.screenshot_url
    }

    const payload = {
      ...data,
      summary: data.summary?.trim() ? data.summary.trim() : null,
      source: data.source ?? 'manual',
      customer_id: data.customer_id || null,
      screenshot_url: screenshotUrl,
    }

    if (mode === 'create') {
      await createTask({ data: payload })
    } else {
      await updateTask({ data: { id: task!.id, ...payload } })
    }
    reset()
    setImageFile(null)
    setImagePreviewUrl(null)
    onOpenChange(false)
    onSuccess?.()
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{mode === 'create' ? 'Create Task' : 'Edit Task'}</DialogTitle>
          </DialogHeader>

          {imagePreviewUrl && (
            <div className="flex items-center gap-2 rounded-lg border border-border/50 bg-secondary/30 p-2">
              <button
                type="button"
                className="shrink-0 rounded overflow-hidden"
                onClick={() => setLightboxOpen(true)}
              >
                <img
                  src={imagePreviewUrl}
                  alt="Attached screenshot"
                  className="h-12 w-12 object-cover"
                />
              </button>
              <span className="text-sm text-muted-foreground truncate flex-1">
                {imageFile?.name ?? 'Screenshot'}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="shrink-0 h-8 w-8"
                onClick={handleRemoveImage}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
            {/* Optional Customer Link */}
            {customers && customers.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="customer_id">Link Customer</Label>
                <Controller
                  name="customer_id"
                  control={control}
                  render={({ field }) => (
                    <Select
                      value={field.value ?? AUTO_MATCH_VALUE}
                      onValueChange={(val) => {
                        const selectedId = val === AUTO_MATCH_VALUE ? null : val
                        field.onChange(selectedId)
                        if (selectedId) {
                          const found = customers.find((c) => c.id === selectedId)
                          if (found) {
                            if (!getValues('client_name')?.trim()) {
                              setValue('client_name', found.name, { shouldValidate: true })
                            }
                            if (!getValues('phone')?.trim() && found.phone) {
                              setValue('phone', found.phone, { shouldValidate: true })
                            }
                          }
                        }
                      }}
                    >
                      <SelectTrigger id="customer_id" className="w-full">
                        <SelectValue placeholder="Auto-match by phone number" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={AUTO_MATCH_VALUE}>
                          Auto-match by phone number
                        </SelectItem>
                        {customers.map((customer) => (
                          <SelectItem key={customer.id} value={customer.id}>
                            {customer.name}
                            {customer.phone ? ` (${customer.phone})` : ''}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
            )}

            {/* Client Name */}
            <div className="space-y-1.5">
              <Label htmlFor="client_name">
                Client Name
                <span className="text-destructive ml-1">*</span>
              </Label>
              <Input
                id="client_name"
                {...register('client_name')}
                aria-describedby={errors.client_name ? 'client_name-error' : undefined}
              />
              {errors.client_name && (
                <p id="client_name-error" className="text-destructive text-sm mt-1" role="alert">
                  {errors.client_name.message}
                </p>
              )}
            </div>

            {/* Phone Number */}
            <div className="space-y-1.5">
              <Label htmlFor="phone">
                Phone Number
                <span className="text-destructive ml-1">*</span>
              </Label>
              <Input
                id="phone"
                type="tel"
                {...register('phone')}
                aria-describedby={errors.phone ? 'phone-error' : undefined}
              />
              {errors.phone && (
                <p id="phone-error" className="text-destructive text-sm mt-1" role="alert">
                  {errors.phone.message}
                </p>
              )}
            </div>

            {/* Channel / Source & Request Type */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Channel / Source */}
              <div className="space-y-1.5">
                <Label htmlFor="source">Channel</Label>
                <Controller
                  name="source"
                  control={control}
                  render={({ field }) => (
                    <Select value={field.value ?? 'manual'} onValueChange={field.onChange}>
                      <SelectTrigger id="source" className="w-full">
                        <SelectValue placeholder="Select channel" />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.entries(TASK_SOURCE_LABELS) as [TaskSource, string][]).map(
                          ([value, label]) => (
                            <SelectItem key={value} value={value}>
                              {label}
                            </SelectItem>
                          ),
                        )}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>

              {/* Request Type */}
              <div className="space-y-1.5">
                <Label htmlFor="request_type">
                  Request Type
                  <span className="text-destructive ml-1">*</span>
                </Label>
                <Controller
                  name="request_type"
                  control={control}
                  render={({ field }) => (
                    <Select value={field.value ?? ''} onValueChange={field.onChange}>
                      <SelectTrigger
                        id="request_type"
                        className="w-full"
                        aria-describedby={errors.request_type ? 'request_type-error' : undefined}
                      >
                        <SelectValue placeholder="Select request type" />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.entries(REQUEST_TYPE_LABELS) as [RequestType, string][]).map(
                          ([value, label]) => (
                            <SelectItem key={value} value={value}>
                              {label}
                            </SelectItem>
                          ),
                        )}
                      </SelectContent>
                    </Select>
                  )}
                />
                {errors.request_type && (
                  <p id="request_type-error" className="text-destructive text-sm mt-1" role="alert">
                    {errors.request_type.message}
                  </p>
                )}
              </div>
            </div>

            {/* Service Requested */}
            <div className="space-y-1.5">
              <Label htmlFor="service">Service Requested</Label>
              <Input id="service" {...register('service')} />
            </div>

            {/* Preferred Date/Time */}
            <div className="space-y-1.5">
              <Label htmlFor="preferred_datetime">Preferred Date/Time</Label>
              <Input
                id="preferred_datetime"
                type="datetime-local"
                {...register('preferred_datetime')}
              />
            </div>

            {/* Summary */}
            <div className="space-y-1.5">
              <Label htmlFor="summary">Summary</Label>
              <Input
                id="summary"
                placeholder="Short AI or staff summary..."
                {...register('summary')}
              />
            </div>

            {/* Notes */}
            <div className="space-y-1.5">
              <Label htmlFor="notes">Notes</Label>
              <textarea
                id="notes"
                {...register('notes')}
                className="flex w-full rounded-lg border border-input bg-secondary/30 px-3 py-2 text-sm text-foreground outline-none transition-colors focus-visible:border-primary/30 focus-visible:ring-2 focus-visible:ring-primary/30 min-h-[80px] resize-y placeholder:text-muted-foreground/40"
              />
            </div>

            {/* Attach Image */}
            {!imagePreviewUrl && (
              <Button
                type="button"
                variant="outline"
                className="w-full min-h-[44px]"
                onClick={handleAttachImage}
              >
                <ImagePlus className="h-4 w-4 mr-2" />
                Attach Photo
              </Button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_EXTENSIONS}
              className="hidden"
              onChange={handleFileSelected}
            />

            {/* Footer */}
            <DialogFooter className="flex-row justify-between">
              {mode === 'edit' && onDelete && task && (
                <Button
                  type="button"
                  variant="destructive"
                  className="min-h-[44px]"
                  onClick={() => onDelete(task.id)}
                >
                  Delete
                </Button>
              )}
              <div className="flex gap-2 ml-auto">
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-[44px]"
                  onClick={() => onOpenChange(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  className="bg-primary hover:bg-primary/90 text-primary-foreground min-h-[40px] rounded-md cursor-pointer"
                  disabled={isSubmitting}
                >
                  {isSubmitting
                    ? mode === 'create'
                      ? 'Creating...'
                      : 'Saving...'
                    : mode === 'create'
                      ? 'Create Task'
                      : 'Save Changes'}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {imagePreviewUrl && (
        <ImageLightbox
          open={lightboxOpen}
          onOpenChange={setLightboxOpen}
          imageUrl={imagePreviewUrl}
        />
      )}
    </>
  )
}
