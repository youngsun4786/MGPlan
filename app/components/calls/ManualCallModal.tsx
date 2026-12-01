import { useRef, useState } from 'react'
import {
  FileAudio,
  Loader2,
  PhoneIncoming,
  PhoneOutgoing,
  Sparkles,
  Upload,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { cn } from '~/lib/utils'
import type { CallDirection } from '~/lib/constants'
import {
  ingestManualCall,
  type CallRecordWithRelations,
} from '~/server/calls'

interface ManualCallModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCallIngested?: (call: CallRecordWithRelations) => void
}

const MAX_AUDIO_BYTES = 15 * 1024 * 1024 // 15 MB

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const commaIdx = result.indexOf(',')
      resolve(commaIdx !== -1 ? result.slice(commaIdx + 1) : result)
    }
    reader.onerror = () => reject(new Error('Failed to read audio file.'))
    reader.readAsDataURL(file)
  })
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function ManualCallModal({
  open,
  onOpenChange,
  onCallIngested,
}: ManualCallModalProps) {
  const [direction, setDirection] = useState<CallDirection>('inbound')
  const [callerPhone, setCallerPhone] = useState('')
  const [callerName, setCallerName] = useState('')
  const [durationInput, setDurationInput] = useState('')
  const [transcript, setTranscript] = useState('')
  const [summary, setSummary] = useState('')
  const [createTask, setCreateTask] = useState(true)
  const [audioFile, setAudioFile] = useState<File | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  function resetForm() {
    setDirection('inbound')
    setCallerPhone('')
    setCallerName('')
    setDurationInput('')
    setTranscript('')
    setSummary('')
    setCreateTask(true)
    setAudioFile(null)
    setErrorMsg(null)
  }

  function handleAudioChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    if (file.size > MAX_AUDIO_BYTES) {
      toast.error('Audio clip must be 15 MB or smaller.')
      return
    }
    setAudioFile(file)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErrorMsg(null)

    const trimmedPhone = callerPhone.trim()
    if (!trimmedPhone) {
      setErrorMsg('Caller phone number is required.')
      return
    }

    if (!transcript.trim() && !summary.trim() && !audioFile) {
      setErrorMsg(
        'Provide a call transcript, an audio recording, or a summary.',
      )
      return
    }

    const parsedDuration = durationInput.trim()
      ? Number.parseInt(durationInput.trim(), 10)
      : undefined
    if (
      parsedDuration !== undefined &&
      (!Number.isFinite(parsedDuration) || parsedDuration < 0)
    ) {
      setErrorMsg('Duration must be a non-negative number of seconds.')
      return
    }

    setIsSubmitting(true)
    try {
      let audioBase64: string | undefined
      let audioMediaType: string | undefined
      let audioFilename: string | undefined

      if (audioFile) {
        audioBase64 = await readFileAsBase64(audioFile)
        audioMediaType = audioFile.type || 'audio/mpeg'
        audioFilename = audioFile.name
      }

      const created = await ingestManualCall({
        data: {
          direction,
          caller_phone: trimmedPhone,
          caller_name: callerName.trim(),
          duration_seconds: parsedDuration,
          transcript: transcript.trim(),
          summary: summary.trim(),
          audioBase64,
          audioMediaType,
          audioFilename,
          create_task: createTask,
        },
      })

      toast.success(
        created.task_id
          ? 'Call analyzed and linked to a new Control Tower task.'
          : 'Call logged and analyzed.',
      )
      onCallIngested?.(created)
      resetForm()
      onOpenChange(false)
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to ingest phone call.'
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!isSubmitting) {
          if (!next) resetForm()
          onOpenChange(next)
        }
      }}
    >
      <DialogContent className="sm:max-w-lg glass-strong border border-border/70 max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Sparkles className="h-4 w-4 text-primary" />
            Log / Upload Phone Call
          </DialogTitle>
          <DialogDescription>
            Paste a call transcript or upload an audio clip to run the exact AI
            summarization, customer matching, and Control Tower task pipeline.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Call Direction</Label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDirection('inbound')}
                className={cn(
                  'flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-all cursor-pointer',
                  direction === 'inbound'
                    ? 'border-primary/60 bg-primary/15 text-primary'
                    : 'border-border/60 bg-secondary/30 text-muted-foreground hover:text-foreground',
                )}
              >
                <PhoneIncoming className="h-4 w-4" />
                Incoming
              </button>
              <button
                type="button"
                onClick={() => setDirection('outbound')}
                className={cn(
                  'flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-all cursor-pointer',
                  direction === 'outbound'
                    ? 'border-sky-400/60 bg-sky-500/15 text-sky-300'
                    : 'border-border/60 bg-secondary/30 text-muted-foreground hover:text-foreground',
                )}
              >
                <PhoneOutgoing className="h-4 w-4" />
                Outgoing
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="manual-call-phone">Caller Phone *</Label>
              <Input
                id="manual-call-phone"
                placeholder="(416) 555-0199"
                value={callerPhone}
                onChange={(e) => setCallerPhone(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="manual-call-name">Caller Name (optional)</Label>
              <Input
                id="manual-call-name"
                placeholder="Auto-detected if blank"
                value={callerName}
                onChange={(e) => setCallerName(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="manual-call-duration">
                Duration (seconds, optional)
              </Label>
              <Input
                id="manual-call-duration"
                type="number"
                min={0}
                placeholder="e.g. 125"
                value={durationInput}
                onChange={(e) => setDurationInput(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Audio Clip (optional)</Label>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={handleAudioChange}
              />
              {audioFile ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileAudio className="h-4 w-4 text-primary shrink-0" />
                    <span className="truncate font-medium text-foreground">
                      {audioFile.name}
                    </span>
                    <span className="text-muted-foreground shrink-0">
                      ({formatFileSize(audioFile.size)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAudioFile(null)}
                    className="text-muted-foreground hover:text-foreground cursor-pointer"
                    aria-label="Remove audio file"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full justify-center gap-2 rounded-lg border-dashed"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload audio (mp3, m4a, wav)
                </Button>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="manual-call-transcript">Call Transcript</Label>
            <textarea
              id="manual-call-transcript"
              rows={4}
              placeholder="Hi, this is Mina Park calling to book a 90-minute deep tissue massage this Friday afternoon..."
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              className="w-full rounded-lg border border-input bg-background/60 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-y"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="manual-call-summary">
              Summary Override (optional — leave blank for AI summary)
            </Label>
            <Input
              id="manual-call-summary"
              placeholder="Auto-generated from transcript"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
          </div>

          <label className="flex items-center gap-2.5 rounded-xl border border-border/60 bg-secondary/20 px-3 py-2.5 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={createTask}
              onChange={(e) => setCreateTask(e.target.checked)}
              className="h-4 w-4 rounded accent-primary"
            />
            <div>
              <div className="font-medium text-foreground">
                Create Control Tower task automatically
              </div>
              <div className="text-xs text-muted-foreground">
                Adds a linked open task with source <code className="font-mono">phone_ai</code>
              </div>
            </div>
          </label>

          {errorMsg && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {errorMsg}
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              disabled={isSubmitting}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="bg-primary text-primary-foreground hover:bg-primary/90 glow-accent gap-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Analyzing call...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Analyze &amp; Save Call
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
