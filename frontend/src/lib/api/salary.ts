import { getAuthToken } from './schools'

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'

// Helper function to get headers with auth
async function getHeaders(): Promise<HeadersInit> {
    const token = await getAuthToken()
    const headers: HeadersInit = {
        'Content-Type': 'application/json'
    }
    if (token) {
        headers['Authorization'] = `Bearer ${token}`
    }
    return headers
}

// Types
export interface PayrollSettings {
    grace_late_count: number
    late_threshold_minutes: number
    deduction_type: 'percentage' | 'fixed' | 'per_minute'
    deduction_value: number
    absence_deduction_percent: number
    attendance_bonus_enabled: boolean
    attendance_bonus_amount: number
    max_advance_percent: number
    expected_check_in: string
    working_days_per_month: number
    monthly_bonus_enabled: boolean
    monthly_bonus_amount: number
    monthly_bonus_reason: string
    monthly_deduction_enabled: boolean
    monthly_deduction_amount: number
    monthly_deduction_reason: string
}

export interface SalaryStructure {
    id: string
    staff_id: string
    base_salary: number
    allowances: Record<string, number>
    fixed_deductions: Record<string, number>
    effective_from: string
    is_current: boolean
    staff?: {
        designation: string
        profiles: { first_name: string; last_name: string; email: string }
    }
}

export interface SalaryRecord {
    id: string
    staff_id: string
    month: number
    year: number
    base_salary: number
    total_allowances: number
    attendance_bonus: number
    total_deductions: number
    advance_deduction: number
    net_salary: number
    status: 'pending' | 'approved' | 'paid'
    payment_date?: string
    staff?: {
        designation: string
        profiles: { first_name: string; last_name: string; email: string }
    }
}

export interface SalaryAdvance {
    id: string
    staff_id: string
    amount: number
    reason?: string
    status: 'pending' | 'approved' | 'rejected' | 'recovered'
    request_date: string
    recovery_month?: number
    recovery_year?: number
    staff?: {
        designation: string
        profiles: { first_name: string; last_name: string }
    }
}

export interface PaySlip extends SalaryRecord {
    allowances_breakdown: { allowance_type: string; description: string; amount: number }[]
    deductions_breakdown: { deduction_type: string; description: string; amount: number; deduction_date?: string }[]
}

export interface PerformanceLogItem {
    id: string
    action_name: string
    action_name_ar: string
    action_type: 'violation_demerit' | 'reward_redemption'
    fine: number
    points: number
    notes?: string
    date: string
}

export interface CommissionItem {
    description: string
    hours: number
    rate: number
    amount: number
    date: string
}

export interface PayslipByPeriod extends Omit<PaySlip, "staff"> {
    performance_deductions?: number
    performance_bonuses?: number
    performance_log_items: PerformanceLogItem[]
    commissions_breakdown: CommissionItem[]
    staff?: {
        id: string
        title: string
        department?: string
        employee_number: string
        payment_type?: string
        profile: { first_name: string; last_name: string; email: string; role: string }
    }
}

// API Functions
export async function getPayrollSettings(schoolId: string, campusId?: string): Promise<PayrollSettings | null> {
    const headers = await getHeaders()
    const params = new URLSearchParams({ school_id: schoolId })
    if (campusId) params.append('campus_id', campusId)
    const url = `${API_BASE}/salary/settings?${params.toString()}`
    const res = await fetch(url, { headers })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}

export async function updatePayrollSettings(schoolId: string, settings: Partial<PayrollSettings>, campusId?: string): Promise<PayrollSettings> {
    const headers = await getHeaders()
    const body: any = { school_id: schoolId, ...settings }
    if (campusId) body.campus_id = campusId
    const res = await fetch(`${API_BASE}/salary/settings`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(body)
    })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}

export async function getSalaryStructures(schoolId: string): Promise<SalaryStructure[]> {
    const headers = await getHeaders()
    const res = await fetch(`${API_BASE}/salary/structures?school_id=${schoolId}`, { headers })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}

export async function getSalaryStructureByStaff(staffId: string, schoolId: string): Promise<SalaryStructure | null> {
    const headers = await getHeaders()
    const res = await fetch(`${API_BASE}/salary/structures/${staffId}?school_id=${schoolId}`, { headers })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}

export async function createSalaryStructure(data: {
    school_id: string
    staff_id: string
    base_salary: number
    allowances?: Record<string, number>
    fixed_deductions?: Record<string, number>
    effective_from?: string
}): Promise<SalaryStructure> {
    const headers = await getHeaders()
    const res = await fetch(`${API_BASE}/salary/structures`, {
        method: 'POST',
        headers,
        body: JSON.stringify(data)
    })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}

export async function requestAdvance(data: {
    school_id: string
    staff_id: string
    amount: number
    reason?: string
}): Promise<SalaryAdvance> {
    const headers = await getHeaders()
    const res = await fetch(`${API_BASE}/salary/advances`, {
        method: 'POST',
        headers,
        body: JSON.stringify(data)
    })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}

export async function getPendingAdvances(schoolId: string, campusId?: string): Promise<SalaryAdvance[]> {
    const headers = await getHeaders()
    const url = campusId
        ? `${API_BASE}/salary/advances/pending?school_id=${schoolId}&campus_id=${campusId}`
        : `${API_BASE}/salary/advances/pending?school_id=${schoolId}`
    const res = await fetch(url, { headers })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}

export async function processAdvance(
    advanceId: string,
    data: { school_id: string; action: 'approve' | 'reject'; admin_id: string; recovery_month?: number; recovery_year?: number }
): Promise<SalaryAdvance> {
    const headers = await getHeaders()
    const res = await fetch(`${API_BASE}/salary/advances/${advanceId}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(data)
    })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}

export async function generateSalary(data: {
    school_id: string
    staff_id: string
    month: number
    year: number
}): Promise<SalaryRecord> {
    const headers = await getHeaders()
    const res = await fetch(`${API_BASE}/salary/generate`, {
        method: 'POST',
        headers,
        body: JSON.stringify(data)
    })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}

export async function generateBulkSalaries(data: {
    school_id: string
    campus_id?: string
    month: number
    year: number
}): Promise<{ success: number; failed: number; errors: string[] }> {
    console.log('generateBulkSalaries called with:', data)
    const headers = await getHeaders()
    console.log('Headers:', headers)
    
    const res = await fetch(`${API_BASE}/salary/generate-bulk`, {
        method: 'POST',
        headers,
        body: JSON.stringify(data)
    })
    
    console.log('Response status:', res.status, res.statusText)
    
    if (!res.ok) {
        const errorText = await res.text()
        console.error('API Error Response:', errorText)
        throw new Error(`API Error (${res.status}): ${errorText}`)
    }
    
    const json = await res.json()
    console.log('Response JSON:', json)
    
    if (!json.success) {
        throw new Error(json.error || 'Unknown error occurred')
    }
    return json.data
}

export async function getSalaryRecords(
    schoolId: string,
    options?: { month?: number; year?: number; status?: string; page?: number; limit?: number; campus_id?: string; staff_id?: string }
): Promise<{ data: SalaryRecord[]; pagination: { page: number; limit: number; total: number; totalPages: number } }> {
    const params = new URLSearchParams({ school_id: schoolId })
    if (options?.month) params.append('month', options.month.toString())
    if (options?.year) params.append('year', options.year.toString())
    if (options?.status) params.append('status', options.status)
    if (options?.page) params.append('page', options.page.toString())
    if (options?.limit) params.append('limit', options.limit.toString())
    if (options?.campus_id) params.append('campus_id', options.campus_id)
    if (options?.staff_id) params.append('staff_id', options.staff_id)

    const headers = await getHeaders()
    const res = await fetch(`${API_BASE}/salary/records?${params}`, { headers })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return { data: json.data, pagination: json.pagination }
}

export async function getPaySlip(salaryRecordId: string, schoolId: string): Promise<PaySlip> {
    const headers = await getHeaders()
    const res = await fetch(`${API_BASE}/salary/records/${salaryRecordId}/payslip?school_id=${schoolId}`, { headers })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}

export async function getPayslipByPeriod(
    staffId: string,
    month: number,
    year: number,
    schoolId: string,
    campusId?: string
): Promise<PayslipByPeriod> {
    const headers = await getHeaders()
    const params = new URLSearchParams({ staff_id: staffId, month: String(month), year: String(year), school_id: schoolId })
    if (campusId) params.append('campus_id', campusId)
    const res = await fetch(`${API_BASE}/salary/payslip/by-period?${params}`, { headers })
    const json = await res.json()
    if (!json.success) throw new Error(json.error || 'No salary record found for this period')
    return json.data
}

/**
 * Self-service payslip for the logged-in staff/teacher — hits the zero-trust
 * /api/accounting/staff/payslip route (identity derived from the auth token,
 * never from client-supplied staff/school ids), unlike getPayslipByPeriod
 * above which requires admin/staff-management permissions.
 */
export async function getMyPayslip(month: number, year: number): Promise<PayslipByPeriod> {
    const headers = await getHeaders()
    const params = new URLSearchParams({ month: String(month), year: String(year) })
    const res = await fetch(`${API_BASE}/accounting/staff/payslip?${params}`, { headers })
    const json = await res.json()
    if (!json.success) throw new Error(json.error || 'No salary record found for this period')
    return json.data
}

/**
 * Self-service salary advance request for the logged-in staff/teacher — hits
 * the zero-trust /api/accounting/staff/advances route.
 */
export async function requestMyAdvance(data: { amount: number; reason?: string }): Promise<SalaryAdvance> {
    const headers = await getHeaders()
    const res = await fetch(`${API_BASE}/accounting/staff/advances`, {
        method: 'POST',
        headers,
        body: JSON.stringify(data)
    })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}

export async function approveSalary(salaryRecordId: string, schoolId: string): Promise<SalaryRecord> {
    const headers = await getHeaders()
    const res = await fetch(`${API_BASE}/salary/records/${salaryRecordId}/approve`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ school_id: schoolId })
    })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}

export async function markSalaryPaid(
    salaryRecordId: string,
    data: { school_id: string; payment_method?: string; payment_reference?: string }
): Promise<SalaryRecord> {
    const headers = await getHeaders()
    const res = await fetch(`${API_BASE}/salary/records/${salaryRecordId}/paid`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(data)
    })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}

export async function getSalaryDashboardStats(
    schoolId: string,
    month?: number,
    year?: number
): Promise<{
    total_payroll: number
    total_paid: number
    total_pending: number
    counts: { pending: number; approved: number; paid: number }
}> {
    const params = new URLSearchParams({ school_id: schoolId })
    if (month) params.append('month', month.toString())
    if (year) params.append('year', year.toString())

    const headers = await getHeaders()
    const res = await fetch(`${API_BASE}/salary/dashboard?${params}`, { headers })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}

// ─── Salary Policy Groups ───────────────────────────────────────────────────

export interface SalaryPolicyGroup {
    id: string
    school_id: string
    campus_id?: string | null
    name: string
    description: string
    grace_late_count: number
    late_threshold_minutes: number
    deduction_type: 'percentage' | 'fixed' | 'per_minute'
    deduction_value: number
    absence_deduction_percent: number
    attendance_bonus_enabled: boolean
    attendance_bonus_amount: number
    monthly_bonus_enabled: boolean
    monthly_bonus_amount: number
    monthly_bonus_reason: string
    monthly_deduction_enabled: boolean
    monthly_deduction_amount: number
    monthly_deduction_reason: string
    max_advance_percent: number
    expected_check_in: string
    working_days_per_month: number
    created_at: string
    updated_at: string
}

export interface SalaryPolicyGroupWithTeachers extends SalaryPolicyGroup {
    assigned_teachers: {
        staff_id: string
        assigned_at: string
        staff: {
            id: string
            employee_number: string
            title: string | null
            profile: { first_name: string; last_name: string; email: string; profile_photo_url?: string }
        }
    }[]
}

export interface StaffWithPolicy {
    id: string
    employee_number: string
    title: string | null
    profile: { first_name: string; last_name: string; email: string; profile_photo_url?: string }
    assigned_policy: { policy_group_id: string; policy_name: string } | null
}

export async function getPolicyGroups(schoolId: string, campusId?: string): Promise<SalaryPolicyGroup[]> {
    const headers = await getHeaders()
    const params = new URLSearchParams({ school_id: schoolId })
    if (campusId) params.append('campus_id', campusId)
    const res = await fetch(`${API_BASE}/salary/policies?${params}`, { headers })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}

export async function getPolicyGroupWithTeachers(groupId: string): Promise<SalaryPolicyGroupWithTeachers> {
    const headers = await getHeaders()
    const res = await fetch(`${API_BASE}/salary/policies/${groupId}`, { headers })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}

export async function createPolicyGroup(schoolId: string, data: Omit<SalaryPolicyGroup, 'id' | 'school_id' | 'created_at' | 'updated_at'>): Promise<SalaryPolicyGroup> {
    const headers = await getHeaders()
    const res = await fetch(`${API_BASE}/salary/policies`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ school_id: schoolId, ...data })
    })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}

export async function updatePolicyGroup(groupId: string, schoolId: string, data: Partial<SalaryPolicyGroup>): Promise<SalaryPolicyGroup> {
    const headers = await getHeaders()
    const res = await fetch(`${API_BASE}/salary/policies/${groupId}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ school_id: schoolId, ...data })
    })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}

export async function deletePolicyGroup(groupId: string, schoolId: string): Promise<void> {
    const headers = await getHeaders()
    const res = await fetch(`${API_BASE}/salary/policies/${groupId}?school_id=${schoolId}`, {
        method: 'DELETE',
        headers
    })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
}

export async function assignTeachersToPolicy(groupId: string, schoolId: string, staffIds: string[]): Promise<void> {
    const headers = await getHeaders()
    const res = await fetch(`${API_BASE}/salary/policies/${groupId}/assign`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ school_id: schoolId, staff_ids: staffIds })
    })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
}

export async function removeTeacherFromPolicy(groupId: string, staffId: string): Promise<void> {
    const headers = await getHeaders()
    const res = await fetch(`${API_BASE}/salary/policies/${groupId}/teachers/${staffId}`, {
        method: 'DELETE',
        headers
    })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
}

export async function getTeachersWithPolicyInfo(schoolId: string, campusId?: string): Promise<StaffWithPolicy[]> {
    const headers = await getHeaders()
    const params = new URLSearchParams({ school_id: schoolId })
    if (campusId) params.append('campus_id', campusId)
    const res = await fetch(`${API_BASE}/salary/policies/teachers?${params}`, { headers })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}

// Helper to format month/year
/**
 * «ديسمبر 2026» / "December 2026" in the page language (it was always English), Latin digits.
 * `locale` is the next-intl locale ('ar' | 'en'); without it the page language is read.
 */
export function formatMonthYear(month: number, year: number, locale?: string): string {
    const date = new Date(year, month - 1)
    const lang = locale ?? (typeof document !== 'undefined' ? document.documentElement.lang : 'en')
    return date.toLocaleDateString(lang === 'ar' || lang?.startsWith('ar-') ? 'ar-LY' : 'en-GB', { month: 'long', year: 'numeric', numberingSystem: 'latn' })
}
