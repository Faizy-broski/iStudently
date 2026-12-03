import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

const hook = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))
vi.mock('@/hooks/useParentDashboard', () => ({ useStudentDashboard: () => hook.value }))

import { FinancialCenter } from './FinancialCenter'

const fee = { total_due: 75, overdue_amount: 25, unpaid_invoices: 1, total_invoices: 3, next_due_date: null, next_due_amount: null }

beforeEach(() => { hook.value = { dashboardData: { fee_status: fee }, isLoading: false, error: null } })

describe('FinancialCenter', () => {
  it('mounts in the loading state with its title', () => {
    hook.value = { dashboardData: undefined, isLoading: true, error: undefined }
    render(<FinancialCenter />)
    expect(screen.getByText('Financial Center')).toBeInTheDocument()
  })
  it('shows the unavailable state on error', () => {
    hook.value = { dashboardData: undefined, isLoading: false, error: new Error('x') }
    render(<FinancialCenter />)
    expect(screen.getByText('Financial data unavailable')).toBeInTheDocument()
  })
  it('shows amount due and overdue amount', () => {
    render(<FinancialCenter />)
    expect(screen.getByText('$75.00')).toBeInTheDocument()
    expect(screen.getByText('$25.00', { exact: false })).toBeInTheDocument()
    expect(screen.getByText(/1 invoice pending/)).toBeInTheDocument()
  })
  it('shows a settled state when nothing is due', () => {
    hook.value = { dashboardData: { fee_status: { ...fee, total_due: 0, overdue_amount: 0, unpaid_invoices: 0 } }, isLoading: false, error: null }
    render(<FinancialCenter />)
    expect(screen.getByText('$0.00')).toBeInTheDocument()
  })
})
