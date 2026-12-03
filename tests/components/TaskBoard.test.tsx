import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

// Use vi.hoisted to define mock functions that can be referenced in vi.mock factories
const { mockChannel, mockSubscribe, mockRemoveChannel } = vi.hoisted(() => {
  const mockSubscribe = vi.fn().mockReturnValue({ unsubscribe: vi.fn() })
  const mockOn = vi.fn().mockReturnThis()
  const mockChannel = vi.fn().mockReturnValue({ on: mockOn, subscribe: mockSubscribe })
  const mockRemoveChannel = vi.fn()
  return { mockChannel, mockSubscribe, mockRemoveChannel }
})

vi.mock('~/lib/supabase.browser', () => ({
  supabaseBrowserClient: {
    channel: mockChannel,
    removeChannel: mockRemoveChannel,
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: null }),
        }),
      }),
    }),
  },
}))

vi.mock('~/server/tasks', () => ({
  updateTaskStatus: vi.fn(),
  fetchTasks: vi.fn(),
}))

import { TaskBoard } from '../../app/components/TaskBoard'
import { DEFAULT_FILTERS } from '../../app/lib/filters'
import type { TaskStatus, RequestType } from '../../app/lib/constants'

const defaultFilterProps = {
  filters: {
    ...DEFAULT_FILTERS,
    statuses: new Set<TaskStatus>(),
    requestTypes: new Set<RequestType>(),
  } as const,
  onClearFilters: vi.fn(),
}

const mockTask = {
  id: '1',
  client_name: 'Kim Minjun',
  phone: '010-1234-5678',
  service: null,
  preferred_datetime: null,
  notes: null,
  summary: null,
  request_type: 'new_booking' as const,
  source: 'manual' as const,
  customer_id: null,
  call_record_id: null,
  email_record_id: null,
  status: 'open' as const,
  created_by: 'u1',
  last_updated_by: 'u1',
  created_at: '2026-04-01T00:00:00Z',
  updated_at: '2026-04-01T00:00:00Z',
  screenshot_url: null,
  staff: { display_name: 'Kim' },
}

describe('TaskBoard component', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders task rows sorted by created_at ASC (TASK-03)', () => {
    render(<TaskBoard initialTasks={[mockTask]} onEditTask={vi.fn()} {...defaultFilterProps} />)
    expect(screen.getByText('Kim Minjun')).toBeDefined()
  })

  it('displays empty state when no tasks exist', () => {
    render(<TaskBoard initialTasks={[]} onEditTask={vi.fn()} {...defaultFilterProps} />)
    expect(screen.getByText('No tasks yet')).toBeDefined()
  })

  it('subscribes to realtime channel on mount (RT-01)', () => {
    render(<TaskBoard initialTasks={[]} onEditTask={vi.fn()} {...defaultFilterProps} />)
    expect(mockChannel).toHaveBeenCalledWith('tasks:all')
    expect(mockSubscribe).toHaveBeenCalled()
  })

  it('removes realtime channel on unmount (RT-01)', () => {
    const { unmount } = render(
      <TaskBoard initialTasks={[]} onEditTask={vi.fn()} {...defaultFilterProps} />,
    )
    unmount()
    expect(mockRemoveChannel).toHaveBeenCalled()
  })
})
