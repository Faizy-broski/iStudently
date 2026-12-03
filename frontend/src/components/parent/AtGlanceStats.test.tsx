import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

const hook = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))
vi.mock('@/hooks/useParentDashboard', () => ({ useStudentDashboard: () => hook.value }))

import { AtGlanceStats } from './AtGlanceStats'

const data = {
  attendance_today: { status: 'late', marked_at: null },
  fee_status: { total_due: 120.5, overdue_amount: 0, unpaid_invoices: 2, total_invoices: 5 },
  upcoming_exam: { subject: 'Chemistry', exam_name: 'Unit 3', days_until: 0 },
  recent_grade: { subject: 'Math', percentage: 91, grade: 'A', marks_obtained: 91, total_marks: 100 },
}

beforeEach(() => { hook.value = { dashboardData: data, isLoading: false, error: null } })

describe('AtGlanceStats', () => {
  it('shows skeletons (no placeholder text) while loading', () => {
    hook.value = { dashboardData: undefined, isLoading: true, error: undefined }
    render(<AtGlanceStats />)
    expect(screen.queryByText('Data unavailable')).not.toBeInTheDocument()
  })
  it('shows placeholder cards on error', () => {
    hook.value = { dashboardData: undefined, isLoading: false, error: new Error('x') }
    render(<AtGlanceStats />)
    expect(screen.getAllByText('Data unavailable')).toHaveLength(4)
    expect(screen.getByText('Fee Status')).toBeInTheDocument()
  })
  it('renders attendance, fees, next exam and recent grade', () => {
    render(<AtGlanceStats />)
    expect(screen.getByText('Late')).toBeInTheDocument()
    expect(screen.getByText('$120.50')).toBeInTheDocument()
    expect(screen.getByText('2 invoices pending')).toBeInTheDocument()
    expect(screen.getByText('Chemistry')).toBeInTheDocument()
    expect(screen.getByText('Today')).toBeInTheDocument()
    expect(screen.getByText('Math')).toBeInTheDocument()
    expect(screen.getByText('91/100 marks')).toBeInTheDocument()
  })
  it('renders without exam or grade', () => {
    hook.value = { dashboardData: { ...data, upcoming_exam: null, recent_grade: null }, isLoading: false, error: null }
    render(<AtGlanceStats />)
    expect(screen.queryByText('Chemistry')).not.toBeInTheDocument()
  })
})
