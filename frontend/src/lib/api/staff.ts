import { API_URL } from '@/config/api'
import { getAuthToken } from './schools'
import { Staff, Profile, EmploymentType } from './teachers' // Reuse types
import { handleSessionExpiry } from '@/context/AuthContext'
import { simpleFetch } from './abortable-fetch'
import { getFieldDefinitions } from './custom-fields'

interface ApiResponse<T = unknown> {
    success: boolean
    data?: T
    error?: string
    message?: string
}

// Re-export shared types
export type { Staff, Profile, EmploymentType }

// NEW DTOs for Staff (Specific to Custom Fields support)
export interface CreateStaffDTO {
    profile_id?: string
    school_id?: string
    campus_id?: string // backend prefers campus_id over school_id when set
    employee_number?: string
    title?: string
    department?: string
    qualifications?: string
    specialization?: string
    date_of_joining?: string
    employment_type?: EmploymentType
    payment_type?: 'fixed_salary' | 'hourly'
    permissions?: Record<string, any>
    custom_fields?: Record<string, any> // field_key -> value (backend stores a JSON object)
    created_by?: string
    first_name?: string
    last_name?: string
    email?: string
    phone?: string
    username?: string
    password?: string
    profile_photo_url?: string
    base_salary?: number
    gender?: 'male' | 'female' | 'other' | ''
    date_of_birth?: string
}

export interface UpdateStaffDTO {
    employee_number?: string
    title?: string
    department?: string
    qualifications?: string
    specialization?: string
    date_of_joining?: string
    employment_type?: EmploymentType
    payment_type?: 'fixed_salary' | 'hourly'
    is_active?: boolean
    permissions?: Record<string, any>
    custom_fields?: Record<string, any> // field_key -> value (backend stores a JSON object)
    first_name?: string
    last_name?: string
    email?: string
    phone?: string
    password?: string
    username?: string // Login username
    base_salary?: number // Written to salary_structures by the backend
}

// The backend body is the `{ success, data, error }` envelope, which is returned as-is
async function apiRequest<T>(endpoint: string, options: RequestInit = {}): Promise<ApiResponse<T>> {
    const token = await getAuthToken()
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers as Record<string, string>),
    }

    const impersonatedSchoolId = typeof window !== 'undefined' ? sessionStorage.getItem('impersonatedSchoolId') : null;
    if (impersonatedSchoolId) {
        headers['X-School-Id'] = impersonatedSchoolId;
    }

    try {
        const response = await simpleFetch(`${API_URL}${endpoint}`, {
            ...options,
            headers,
            timeout: 30000
        })

        // Handle session expiry
        if (response.status === 401) {
            handleSessionExpiry()
            throw new Error('Session expired. Please log in again.')
        }

        let data
        try {
            data = await response.json()
        } catch {
            throw new Error(`API request failed: ${response.status} ${response.statusText} - Invalid JSON response`)
        }

        if (!response.ok) {
            const errorMsg = data.error || data.message || `API request failed: ${response.status} ${response.statusText}`
            throw new Error(errorMsg)
        }

        return data
    } catch (e) {
        if (e instanceof Error && e.message === 'Session expired. Please log in again.') {
            throw e
        }
        // For other errors, we rethrow but could consider silent failure here too if completely matching others.
        // However, staff.ts throws errors which are likely caught by UI. 
        // To be consistent with the "Silence Abort Errors" plan, we should ensure abort/network errors are silent or generic.
        // But staff.ts seems to return T directly or throw. The pattern in students.ts was returning { success: false }. 
        // staff.ts returns T. So we MUST throw or return a default.
        // Since the signature returns Promise<T>, we can't easily return { success: false } without changing return type.
        // Let's keep throwing but ensure NO abort errors are logged or thrown as AbortError.
        throw new Error(e instanceof Error ? e.message : 'Network error')
    }
}

// ============================================================================
// STAFF MANAGEMENT (Use for Staff AND Librarians)
// ============================================================================

export async function getAllStaff(
    page = 1,
    limit = 10,
    search?: string,
    role: 'staff' | 'librarian' | 'teacher' | 'counselor' | 'media_officer' | 'fina_supervisor' | 'admin' | 'all' | 'employees' = 'all',
    campusId?: string
) {
    const queryParams = new URLSearchParams({
        page: page.toString(),
        limit: limit.toString(),
        role // Filter by role - use 'employees' to include teachers for payments
    })
    if (search) queryParams.append('search', search)
    if (campusId) queryParams.append('campus_id', campusId)

    return apiRequest<{ data: Staff[], total: number, page: number, totalPages: number }>(`/staff?${queryParams.toString()}`)
}

export async function getStaffById(id: string) {
    return apiRequest<Staff>(`/staff/${id}`)
}

export async function createStaff(data: CreateStaffDTO) {
    return apiRequest<Staff>('/staff', {
        method: 'POST',
        body: JSON.stringify(data)
    })
}

export async function updateStaff(id: string, data: UpdateStaffDTO) {
    return apiRequest<Staff>(`/staff/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data)
    })
}

export async function deleteStaff(id: string) {
    return apiRequest<boolean>(`/staff/${id}`, {
        method: 'DELETE'
    })
}

// ============================================================================
// BULK IMPORT
// ============================================================================

export type StaffBulkRole = 'teacher' | 'librarian' | 'staff' | 'admin' | 'counselor'

export interface BulkImportStaffRow {
    employee_number?: string
    first_name: string
    last_name: string
    email: string
    phone?: string
    password?: string
    title?: string
    /** Explicit role override. If omitted, role is derived from title. */
    role?: StaffBulkRole
    department?: string
    qualifications?: string
    specialization?: string
    date_of_joining?: string
    employment_type?: 'full_time' | 'part_time' | 'contract'
    payment_type?: 'fixed_salary' | 'hourly'
    base_salary?: number
    /** Admin-defined custom field values, grouped by category_id.field_key */
    custom_fields?: Record<string, any>
}

export interface BulkImportStaffError {
    row: number
    email?: string
    error: string
}

export interface BulkImportStaffResult {
    success_count: number
    error_count: number
    errors: BulkImportStaffError[]
    created_staff: Staff[]
}

export async function bulkImportStaff(
    staff: BulkImportStaffRow[],
    campusId?: string
): Promise<{ success: boolean; data?: BulkImportStaffResult; error?: string; message?: string }> {
    const token = await getAuthToken()
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
    }

    const impersonatedSchoolId = typeof window !== 'undefined' ? sessionStorage.getItem('impersonatedSchoolId') : null;
    if (impersonatedSchoolId) {
        headers['X-School-Id'] = impersonatedSchoolId;
    }

    const response = await fetch(`${API_URL}/staff/bulk-import`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ staff, campus_id: campusId })
    })
    return response.json()
}

export async function downloadStaffImportTemplate(campusId?: string) {
    const headers = [
        'employee_number', 'first_name', 'last_name', 'email', 'phone', 'password',
        'title', 'role', 'department', 'qualifications', 'specialization', 'date_of_joining',
        'employment_type', 'payment_type', 'base_salary'
    ]
    const notes = [
        '# role values: teacher | librarian | staff | admin | counselor (leave blank to auto-detect from title)',
        '# employment_type values: full_time | part_time | contract',
        '# payment_type values: fixed_salary | hourly',
        '# date_of_joining format: YYYY-MM-DD'
    ]
    const examples = [
        ['TCH001', 'John', 'Smith', 'john.smith@school.com', '+1234567890', 'Pass@1234', 'Mathematics Teacher', 'teacher', 'Mathematics', 'B.Ed', 'Algebra', '2024-01-15', 'full_time', 'fixed_salary', '5000'],
        ['LIB001', 'Jane', 'Doe', 'jane.doe@school.com', '+1234567891', 'Pass@1234', 'Head Librarian', 'librarian', 'Library', 'MLS', '', '2024-01-15', 'full_time', 'fixed_salary', '4000'],
        ['STF001', 'Mike', 'Johnson', 'mike.j@school.com', '+1234567892', 'Pass@1234', 'Accountant', 'staff', 'Finance', '', '', '2024-02-01', 'full_time', 'fixed_salary', '3500'],
        ['CSL001', 'Sara', 'Lee', 'sara.lee@school.com', '+1234567893', 'Pass@1234', 'School Counselor', 'counselor', 'Counseling', 'M.Sc Psychology', 'Child Psychology', '2024-02-01', 'full_time', 'fixed_salary', '4500']
    ]

    const fieldsRes = await getFieldDefinitions('staff', campusId)
    if (fieldsRes.success && fieldsRes.data) {
        for (const field of fieldsRes.data) {
            headers.push(field.label)
            const example = field.options?.[0] ?? ''
            examples.forEach(row => row.push(example))
        }
    }

    const csvEscape = (v: string) => (v.includes(',') || v.includes('"') ? `"${v.replace(/"/g, '""')}"` : v)
    const csv = [headers.map(csvEscape).join(','), ...examples.map(r => r.map(csvEscape).join(','))].join('\n')
    // UTF-8 BOM — without it, Excel opens this CSV using the system ANSI
    // codepage instead of UTF-8, garbling any Arabic/non-Latin custom field label.
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'staff_import_template.csv'
    a.click()
    URL.revokeObjectURL(url)
}

export interface GroupAssignStaffParams {
  staff_ids: string[]
  is_active?: boolean
  custom_field_updates?: { category_id: string; field_key: string; value: any }[]
  campus_id?: string
}
export async function groupAssignStaff(params: GroupAssignStaffParams) {
  return apiRequest<{ updated: number; errors: any[] }>('/staff/group-assign', {
    method: 'POST',
    body: JSON.stringify(params)
  })
}
