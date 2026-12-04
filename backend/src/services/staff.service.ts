import { supabase } from '../config/supabase'
import { SAFE_PROFILE_COLUMNS } from '../utils/profile-columns'
import {
    Staff,
    CreateStaffDTO,
    UpdateStaffDTO,
    ApiResponse,
    UserRole
} from '../types'
import { generatePlaceholderEmail, withRedactedEmail } from '../utils/email.util'
import { applyCredentialUpdate, generateCredentials, writeProfileWithUsername } from './username.service'

// Redacts profile.email on nested { profile: { email } } shapes (staff records
// joined with their profile) before returning to the API layer.
function redactProfileEmail<T extends { profile?: { email?: string | null } | null }>(record: T): T {
    if (!record) return record
    if (record.profile) return { ...record, profile: withRedactedEmail(record.profile) }
    return record
}


// ============================================================================
// STAFF & LIBRARIAN MANAGEMENT SERVICE
// ============================================================================

// Helper function to determine role based on title/designation
export const determineRoleFromTitle = (title?: string): UserRole => {
    if (!title) return 'staff'

    const lowerTitle = title.toLowerCase().trim()

    // Librarian role - MUST check first
    if (lowerTitle.includes('librarian')) {
        return 'librarian'
    }

    // Admin roles
    if (lowerTitle.includes('admin') || lowerTitle.includes('administrator') || lowerTitle.includes('principal') || lowerTitle.includes('director')) {
        return 'admin'
    }

    // Teacher roles
    if (lowerTitle.includes('teacher') || lowerTitle.includes('instructor') || lowerTitle.includes('professor') || lowerTitle.includes('lecturer')) {
        return 'teacher'
    }

    // Counselor
    if (lowerTitle.includes('counselor') || lowerTitle.includes('counsellor')) {
        return 'counselor'
    }

    // Default to staff for all other roles (accountant, clerk, driver, nurse, etc.)
    return 'staff'
}

export const getAllStaff = async (
    schoolId: string,
    options?: { page?: number; limit?: number; search?: string; role?: 'staff' | 'librarian' | 'teacher' | 'counselor' | 'media_officer' | 'fina_supervisor' | 'admin' | 'all' | 'employees' }
): Promise<ApiResponse<{ data: Staff[], total: number, page: number, totalPages: number }>> => {
    try {
        const page = options?.page || 1
        const limit = options?.limit || 10
        const offset = (page - 1) * limit
        const search = options?.search?.toLowerCase()
        const roleFilter = options?.role || 'all'

        // Build base query - join with profiles to access profile.role as fallback
        let query = supabase
            .from('staff')
            .select(`
        *,
        profile:profiles!staff_profile_id_fkey(${SAFE_PROFILE_COLUMNS})
      `, { count: 'exact' })
            .eq('school_id', schoolId)
            .eq('is_active', true)

        // ⚠️ CRITICAL FIX: Filter by role in SQL query BEFORE pagination
        // We filter based on staff.role column (must be synced from profile.role)
        if (roleFilter === 'employees') {
            // Fetch ALL employees including teachers (for payroll/payments)
            query = query.in('role', ['staff', 'librarian', 'admin', 'counselor', 'teacher', 'media_officer', 'fina_supervisor'])
        } else if (roleFilter !== 'all') {
            query = query.eq('role', roleFilter)
        } else {
            // 'all' = staff, librarian, admin, counselor, media_officer, fina_supervisor roles (exclude teacher for staff management)
            query = query.in('role', ['staff', 'librarian', 'admin', 'counselor', 'media_officer', 'fina_supervisor'])
        }

        query = query.order('created_at', { ascending: false })

        // Search filtering happens in JS below (name lives on the joined profile,
        // not a plain column we can .ilike() alongside employee_number/title in
        // one query). If we paginate in SQL first, the search only ever sees the
        // current page's rows instead of every match for the school — so when a
        // search term is present, fetch the full role-filtered candidate set
        // (capped, not truly unbounded) and paginate the JS-filtered results
        // instead of the raw query.
        let staffData: any[] | null
        let error: any
        let count: number | null = null

        if (search) {
            const res = await query.limit(1000)
            staffData = res.data
            error = res.error
        } else {
            const res = await query.range(offset, offset + limit - 1)
            staffData = res.data
            error = res.error
            count = res.count
        }

        if (error) throw error

        // Role filtering is now done in SQL query above
        // We only need to apply search filter in JavaScript
        let filteredStaff = staffData || []

        // Apply Search
        if (search) {
            filteredStaff = filteredStaff.filter((staff: any) => {
                const fullName = `${staff.profile?.first_name} ${staff.profile?.last_name}`.toLowerCase()
                const email = staff.profile?.email?.toLowerCase() || ''
                const empId = staff.employee_number?.toLowerCase() || ''
                const title = staff.title?.toLowerCase() || ''

                return fullName.includes(search) ||
                    email.includes(search) ||
                    empId.includes(search) ||
                    title.includes(search)
            })

            // Paginate the filtered set ourselves since SQL pagination was skipped above
            const total = filteredStaff.length
            const totalPages = Math.ceil(total / limit)
            filteredStaff = filteredStaff.slice(offset, offset + limit)

            return {
                success: true,
                data: {
                    data: (filteredStaff as Staff[]).map(redactProfileEmail),
                    total,
                    page,
                    totalPages
                }
            }
        }

        const total = count || filteredStaff.length
        const totalPages = Math.ceil(total / limit)

        return {
            success: true,
            data: {
                data: (filteredStaff as Staff[]).map(redactProfileEmail),
                total,
                page,
                totalPages
            }
        }
    } catch (error: any) {
        console.error('Error fetching staff:', error)
        return { success: false, message: error.message }
    }
}

const fetchUserProfile = async (profileId: string | null | undefined) => {
    if (!profileId) return null
    const { data } = await supabase
        .from('user_profiles')
        .select('id, name, role_id, base_role')
        .eq('id', profileId)
        .single()
    return data ?? null
}

export const getStaffById = async (id: string, schoolId?: string): Promise<ApiResponse<Staff>> => {
    try {
        // Try using the optimized RPC function first (without school_id filter)
        const { data: rpcData, error: rpcError } = await supabase.rpc('get_teacher_with_salary', {
            p_teacher_id: id,
            p_school_id: null  // Don't filter by school - let controller validate access
        }).maybeSingle()

        if (!rpcError && rpcData) {
            const rpcResult: any = rpcData
            const { data: authUser } = await supabase.auth.admin.getUserById(rpcResult.profile_id)
            rpcResult.last_sign_in = authUser?.user?.last_sign_in_at ?? null
            rpcResult.user_profile = await fetchUserProfile(rpcResult.user_profile_id)
            return { success: true, data: redactProfileEmail(rpcResult as Staff) }
        }

        // Fallback: Manual query WITHOUT school_id filter
        const { data, error } = await supabase
            .from('staff')
            .select(`
        *,
        profile:profiles!staff_profile_id_fkey(${SAFE_PROFILE_COLUMNS})
      `)
            .eq('id', id)
            .single()

        if (error) {
            console.error('❌ Error fetching staff:', error)
            throw error
        }

        if (!data) {
            throw new Error('Staff member not found')
        }

        // Fetch salary from salary_structures table
        const { data: salaryData, error: salaryError } = await supabase
            .from('salary_structures')
            .select('base_salary')
            .eq('staff_id', id)
            .eq('is_current', true)
            .maybeSingle()

        if (salaryError) {
            console.error('❌ Error fetching salary:', salaryError)
        }

        const staffWithSalary: any = {
            ...data,
            base_salary: salaryData?.base_salary || 0,
            user_profile: await fetchUserProfile((data as any).user_profile_id),
        }

        const { data: authUser } = await supabase.auth.admin.getUserById(data.profile_id)
        staffWithSalary.last_sign_in = authUser?.user?.last_sign_in_at ?? null

        return { success: true, data: redactProfileEmail(staffWithSalary as Staff) }
    } catch (error: any) {
        console.error('❌ getStaffById error:', error)
        return { success: false, message: error.message }
    }
}

// Get staff by profile_id (for /me endpoint)
export const getStaffByProfileId = async (profileId: string, schoolId: string): Promise<ApiResponse<Staff>> => {
    try {
        const { data, error } = await supabase
            .from('staff')
            .select(`
        *,
        profile:profiles!staff_profile_id_fkey(${SAFE_PROFILE_COLUMNS})
      `)
            .eq('profile_id', profileId)
            .eq('school_id', schoolId)
            .single()

        if (error) throw error

        return { success: true, data: redactProfileEmail(data as Staff) }
    } catch (error: any) {
        return { success: false, message: error.message }
    }
}

export const createStaff = async (
    _schoolId: string,
    data: CreateStaffDTO,
    _creatorId: string
): Promise<ApiResponse<Staff>> => {
    try {
        // 1. Determine Role based on Designation (Title)
        let _userRole: UserRole = 'staff';
        if (data.title && data.title.toLowerCase() === 'librarian') {
            _userRole = 'librarian';
        }

        // 2. Create Profile (Auth User)
        // We need to create a user in Supabase Auth first OR just create a profile entry provided we have a system for that.
        // Assuming we use the same flow as Teachers/Students where we call an Edge Function or use Supabase Admin API.
        // For now, we will simulate the Admin API call if available, or assume we insert into profiles directly 
        // (Note: usually requires Supabase Admin Client, passed from controller if needed, or we use a separate auth service methods)

        // Check if email exists
        const { data: existingUser } = await supabase
            .from('profiles')
            .select('id')
            .eq('email', data.email)
            .single()

        if (existingUser) {
            return { success: false, message: 'User with this email already exists' }
        }

        // Create Auth User (This part usually happens via Supabase GoTrue Admin API in the Controller or a helper)
        // Since we are in the Service layer and `supabase` client here is likely the service_role or anonymous, 
        // let's assume the Controller handles Auth creation and passes the `profile_id`.
        // WAIT: CreateStaffDTO usually contains email/password.
        // I will return a specific instructions to Controller to create Auth. 
        // Refactoring: I will assume the Controller calls `auth.admin.createUser` and creates the `profile`, 
        // OR we do it here if we have `supabaseAdmin` access.
        // Let's assume we do the database insertions here, but the Auth creation happens before or we bundle it.

        // **Correction**: To match the existing pattern (e.g. `students.service.ts` or `teacher.service.ts`), 
        // let's see how they do it. I'll stick to inserting DB records, assuming Profile is created.
        // BUT, usually `createTeacher` handles everything.
        // I'll implement the full flow assuming access to `supabase.auth.admin` is needed, 
        // but standard `supabase` client might not have it unless configured with service key.
        // I will write the LOGIC here to Insert to `staff` table, and expect `profile_id` to be passed 
        // or handled by a wrapper.

        // ACTUALLY: The standard pattern in this codebase seems to be:
        // 1. Controller calls Auth API to create user.
        // 2. Controller calls Service to create DB records.
        // Let's modify CreateStaffDTO to accept `profile_id` if it's not there, or assume the service handles profile creation.

        // FOR SAFETY: I'll assume the Controller handles the sensitive Auth creation 
        // and passes a `profile_id` in `data` or as an arg.
        // Looking at `CreateStaffDTO` in `teachers.ts` (API), it has email/password.

        throw new Error("Use createStaffWithAuth in controller to handle transaction")

    } catch (error: any) {
        return { success: false, message: error.message }
    }
}

// Helper to be used by Controller which has access to Admin Auth
export const createStaffRecord = async (
    schoolId: string,
    profileId: string,
    data: CreateStaffDTO,
    creatorId: string,
    roleOverride?: UserRole  // Optional: explicit role bypasses determineRoleFromTitle
): Promise<Staff> => {
    // 1. Determine role based on title (or use explicit override)
    const role = roleOverride || determineRoleFromTitle(data.title)

    // 2. Auto-generate employee_number if not provided
    let employeeNumber = data.employee_number
    if (!employeeNumber) {
        const rolePrefix =
            role === 'librarian' ? 'LIB' :
            role === 'teacher'   ? 'TCH' :
            role === 'admin'     ? 'ADM' :
            role === 'counselor' ? 'CSL' : 'STF'
        const timestamp = Date.now().toString().slice(-6)
        employeeNumber = `${rolePrefix}-${timestamp}`
    }

    // 3. Update Profile with school_id and role
    const baseUsername = data.username ||
        `${(data.first_name || '').toLowerCase().replace(/\s+/g, '')}.${(data.last_name || '').toLowerCase().replace(/\s+/g, '')}`

    const { error: profileError } = await writeProfileWithUsername(baseUsername || null, (uname) => supabase
        .from('profiles')
        .update({
            school_id: schoolId,
            role: role,
            first_name: data.first_name,
            last_name: data.last_name,
            phone: data.phone || null,
            profile_photo_url: data.profile_photo_url || null,
            username: uname,
            gender: data.gender || null,
            date_of_birth: data.date_of_birth || null,
        })
        .eq('id', profileId))

    if (profileError) {
        console.error('❌ Failed to update profile:', profileError)
        throw profileError
    }

    // 4. Insert into Staff table with correct role
    const { data: newStaff, error } = await supabase
        .from('staff')
        .insert({
            profile_id: profileId,
            school_id: schoolId,
            employee_number: employeeNumber,
            title: data.title,
            department: data.department,
            qualifications: data.qualifications,
            specialization: data.specialization,
            date_of_joining: data.date_of_joining,
            employment_type: data.employment_type || 'full_time',
            payment_type: data.payment_type || 'fixed_salary',
            is_active: true,
            permissions: data.permissions || {},
            custom_fields: data.custom_fields || {},
            created_by: creatorId,
            role: role  // Set correct role based on title
        })
        .select()
        .single()

    if (error) {
        console.error('❌ Failed to create staff record:', error)
        throw error
    }

    // 4. Create Salary Structure if base_salary is provided
    if (data.base_salary && data.base_salary > 0) {
        const { error: salaryError } = await supabase
            .from('salary_structures')
            .insert({
                staff_id: newStaff.id,
                school_id: schoolId,
                base_salary: data.base_salary,
                effective_from: data.date_of_joining || new Date().toISOString().split('T')[0],
                is_current: true,
                created_at: new Date().toISOString()
            })

        if (salaryError) {
            console.error('Failed to create salary structure:', salaryError)
            // Don't throw - staff is already created, salary can be added later
        }
    }

    return newStaff
}

export const updateStaff = async (
    id: string,
    schoolId: string,
    data: UpdateStaffDTO
): Promise<ApiResponse<Staff>> => {
    try {
        // Update Profile if any profile fields changed
        if (data.first_name || data.last_name || data.email || data.password || data.username !== undefined || data.phone !== undefined || data.gender !== undefined || data.date_of_birth !== undefined) {
            // Get profile_id
            const { data: staff } = await supabase.from('staff').select('profile_id').eq('id', id).single()
            if (staff) {
                const profileUpdate: any = {}
                if (data.first_name) profileUpdate.first_name = data.first_name
                if (data.last_name) profileUpdate.last_name = data.last_name
                if (data.phone !== undefined) profileUpdate.phone = data.phone || null
                if (data.gender !== undefined) profileUpdate.gender = data.gender || null
                if (data.date_of_birth !== undefined) profileUpdate.date_of_birth = data.date_of_birth || null

                if (Object.keys(profileUpdate).length > 0) {
                    await supabase.from('profiles').update(profileUpdate).eq('id', staff.profile_id)
                }

                // Update login credentials (username and/or password) if provided
                if (data.username !== undefined || data.password !== undefined) {
                    await applyCredentialUpdate(staff.profile_id, {
                        username: data.username,
                        password: data.password,
                    })
                }
            }
        }

        // Prepare Staff Update Object
        const staffUpdate: any = {}
        if (data.title !== undefined) staffUpdate.title = data.title
        if (data.department !== undefined) staffUpdate.department = data.department
        if (data.qualifications !== undefined) staffUpdate.qualifications = data.qualifications
        if (data.specialization !== undefined) staffUpdate.specialization = data.specialization
        if (data.date_of_joining !== undefined) staffUpdate.date_of_joining = data.date_of_joining
        if (data.employment_type !== undefined) staffUpdate.employment_type = data.employment_type
        if (data.payment_type !== undefined) staffUpdate.payment_type = data.payment_type
        if (data.is_active !== undefined) staffUpdate.is_active = data.is_active
        if (data.permissions !== undefined) staffUpdate.permissions = data.permissions
        if (data.custom_fields !== undefined) staffUpdate.custom_fields = data.custom_fields

        // Handle base_salary update in salary_structures table
        if (data.base_salary !== undefined) {
            // Check if salary structure exists
            const { data: existingSalary } = await supabase
                .from('salary_structures')
                .select('id')
                .eq('staff_id', id)
                .eq('is_current', true)
                .maybeSingle()

            if (existingSalary) {
                // Update existing salary
                await supabase
                    .from('salary_structures')
                    .update({ base_salary: data.base_salary })
                    .eq('staff_id', id)
                    .eq('is_current', true)
            } else {
                // Insert new salary structure
                await supabase
                    .from('salary_structures')
                    .insert({
                        staff_id: id,
                        school_id: schoolId,
                        base_salary: data.base_salary,
                        effective_from: new Date().toISOString().split('T')[0],
                        is_current: true
                    })
            }
        }

        // Update Staff Record if there are changes
        let query = supabase.from('staff').select(`
            *,
            profile:profiles!staff_profile_id_fkey(${SAFE_PROFILE_COLUMNS})
        `).eq('id', id).eq('school_id', schoolId)

        if (Object.keys(staffUpdate).length > 0) {
            // If field updates exist, perform update
            const { data: updatedStaff, error } = await supabase
                .from('staff')
                .update(staffUpdate)
                .eq('id', id)
                .eq('school_id', schoolId)
                .select(`
                    *,
                    profile:profiles!staff_profile_id_fkey(${SAFE_PROFILE_COLUMNS})
                `)
                .single()

            if (error) throw error
            
            // Fetch and include base_salary
            const { data: salaryData } = await supabase
                .from('salary_structures')
                .select('base_salary')
                .eq('staff_id', id)
                .eq('is_current', true)
                .maybeSingle()
            
            return {
                success: true,
                data: redactProfileEmail({
                    ...updatedStaff,
                    base_salary: salaryData?.base_salary || 0
                } as Staff)
            }
        } else {
            // Check if only password/salary was updated
            const { data: existingStaff, error } = await query.single()

            if (error) throw error
            
            // Fetch and include base_salary
            const { data: salaryData } = await supabase
                .from('salary_structures')
                .select('base_salary')
                .eq('staff_id', id)
                .eq('is_current', true)
                .maybeSingle()
            
            return {
                success: true,
                data: redactProfileEmail({
                    ...existingStaff,
                    base_salary: salaryData?.base_salary || 0
                } as Staff)
            }
        }

    } catch (error: any) {
        console.error('Error updating staff:', error)
        return { success: false, message: error.message }
    }
}

export const deleteStaff = async (id: string, _schoolId: string): Promise<ApiResponse<boolean>> => {
    try {
        // Get profile_id to delete auth user too if needed
        const { data: staff } = await supabase.from('staff').select('profile_id').eq('id', id).single()

        if (staff) {
            // Delete from Staff (Cascade should handle profile? No, usually profile is parent)
            // We delete profile, and cascade deletes staff
            const { error } = await supabase.from('profiles').delete().eq('id', staff.profile_id)
            if (error) throw error
        }

        return { success: true, data: true }
    } catch (error: any) {
        return { success: false, message: error.message }
    }
}

// ============================================================================
// BULK IMPORT
// ============================================================================

export interface BulkImportStaffResult {
    success_count: number
    error_count: number
    errors: Array<{ row: number; email?: string; error: string }>
    created_staff: Staff[]
    // Credentials generated per row, keyed the same order as created_staff —
    // previously discarded entirely (unlike student bulk import). Consumers
    // (e.g. the consolidated school-data-import job) need this to tag rows
    // with an import_job_id and to show a username/password results table.
    created: Array<{ row: number; id: string; email?: string; username: string; password?: string }>
}

const VALID_STAFF_ROLES: UserRole[] = ['teacher', 'librarian', 'staff', 'admin', 'counselor', 'media_officer', 'fina_supervisor']
const VALID_EMPLOYMENT_TYPES = ['full_time', 'part_time', 'contract'] as const

/**
 * Bulk import staff members (teachers, librarians, counselors, general staff).
 *
 * Role resolution priority:
 *   1. Explicit `role` column in CSV (if valid UserRole)
 *   2. `determineRoleFromTitle(title)` (title keyword matching)
 *   3. Default: 'staff'
 *
 * All staff get auth credentials (dashboard access for teacher/librarian/admin/counselor).
 *
 * Phase 1: Validate all rows (required fields, email, duplicates, enums)
 * Phase 2: Process 3 at a time — auth user creation → staff record creation
 */
export const bulkImportStaff = async (
    staffData: Array<Record<string, any>>,
    schoolId: string,
    creatorId: string
): Promise<BulkImportStaffResult> => {
    const results: BulkImportStaffResult = {
        success_count: 0,
        error_count: 0,
        errors: [],
        created_staff: [],
        created: []
    }

    const validRows: Array<{
        row: number
        data: CreateStaffDTO
        roleOverride?: UserRole
    }> = []

    const seenEmails = new Set<string>()
    const seenEmployeeNumbers = new Set<string>()
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

    // ── Phase 1: Validate all rows ────────────────────────────────────────────
    for (let i = 0; i < staffData.length; i++) {
        const rowNum = i + 2
        const raw = staffData[i]

        const missing: string[] = []
        if (!raw.first_name?.toString().trim()) missing.push('first_name')
        if (!raw.last_name?.toString().trim()) missing.push('last_name')

        if (missing.length > 0) {
            results.errors.push({ row: rowNum, email: raw.email?.toString().trim(), error: `Missing required fields: ${missing.join(', ')}` })
            results.error_count++
            continue
        }

        const rawEmail = raw.email?.toString().trim()
        const firstName = raw.first_name.toString().trim()
        const lastName = raw.last_name.toString().trim()

        // Email is optional — only validate format/dedupe when a row actually
        // supplies one. Blank rows get a synthetic placeholder later.
        let email: string
        if (rawEmail) {
            email = rawEmail.toLowerCase()

            if (!emailRegex.test(email)) {
                results.errors.push({ row: rowNum, email, error: `Invalid email format: ${email}` })
                results.error_count++
                continue
            }

            if (seenEmails.has(email)) {
                results.errors.push({ row: rowNum, email, error: 'Duplicate email within this file' })
                results.error_count++
                continue
            }
            seenEmails.add(email)
        } else {
            email = generatePlaceholderEmail(firstName, lastName)
        }

        // Validate explicit role override (optional column)
        const rawRole = raw.role?.toString().trim().toLowerCase()
        let roleOverride: UserRole | undefined
        if (rawRole && rawRole !== '') {
            if (!VALID_STAFF_ROLES.includes(rawRole as UserRole)) {
                results.errors.push({ row: rowNum, email, error: `Invalid role "${rawRole}". Must be one of: ${VALID_STAFF_ROLES.join(', ')}` })
                results.error_count++
                continue
            }
            roleOverride = rawRole as UserRole
        }

        // Validate employment_type (optional, defaults to full_time)
        const empType = raw.employment_type?.toString().trim().toLowerCase()
        if (empType && !VALID_EMPLOYMENT_TYPES.includes(empType as any)) {
            results.errors.push({ row: rowNum, email, error: `Invalid employment_type "${empType}". Must be one of: ${VALID_EMPLOYMENT_TYPES.join(', ')}` })
            results.error_count++
            continue
        }

        // Validate payment_type (optional, defaults to fixed_salary)
        const payType = raw.payment_type?.toString().trim().toLowerCase()
        if (payType && !['fixed_salary', 'hourly'].includes(payType as any)) {
            results.errors.push({ row: rowNum, email, error: `Invalid payment_type "${payType}". Must be one of: fixed_salary, hourly` })
            results.error_count++
            continue
        }

        // Validate base_salary (optional, must be positive number)
        const rawSalary = raw.base_salary?.toString().trim()
        const baseSalary = rawSalary && rawSalary !== '' ? Number(rawSalary) : undefined
        if (baseSalary !== undefined && (isNaN(baseSalary) || baseSalary < 0)) {
            results.errors.push({ row: rowNum, email, error: `Invalid base_salary: "${raw.base_salary}" — must be a non-negative number` })
            results.error_count++
            continue
        }

        // Validate employee_number uniqueness within the file (optional field)
        const empNum = raw.employee_number?.toString().trim()
        if (empNum && seenEmployeeNumbers.has(empNum)) {
            results.errors.push({ row: rowNum, email, error: `Duplicate employee_number "${empNum}" within this file` })
            results.error_count++
            continue
        }
        if (empNum) seenEmployeeNumbers.add(empNum)

        validRows.push({
            row: rowNum,
            roleOverride,
            data: {
                school_id: schoolId,
                first_name: firstName,
                last_name: lastName,
                email,
                phone: raw.phone?.toString().trim() || undefined,
                password: raw.password?.toString().trim() || undefined,
                employee_number: empNum || undefined,
                title: raw.title?.toString().trim() || undefined,
                department: raw.department?.toString().trim() || undefined,
                qualifications: raw.qualifications?.toString().trim() || undefined,
                specialization: raw.specialization?.toString().trim() || undefined,
                date_of_joining: raw.date_of_joining?.toString().trim() || undefined,
                employment_type: (empType as any) || 'full_time',
                payment_type: (payType as any) || 'fixed_salary',
                base_salary: baseSalary,
                custom_fields: raw.custom_fields || {}
            }
        })
    }

    if (validRows.length === 0) return results

    // ── Phase 2: Process 3 at a time ─────────────────────────────────────────
    for (let i = 0; i < validRows.length; i += 3) {
        const batch = validRows.slice(i, i + 3)
        const batchResults = await Promise.allSettled(
            batch.map(async ({ data, roleOverride }) => {
                // Determine final role before creating auth user
                const finalRole = roleOverride || determineRoleFromTitle(data.title)

                // Only auto-generate (and surface) credentials when the row
                // didn't supply its own username/password — same convention
                // as createTeacher/createStudent. Uses the shared generator
                // (unique numeric username + curated-charset password)
                // instead of a weak ad-hoc password.
                let generatedUsername: string | undefined
                let generatedPassword: string | undefined
                if (!data.password) {
                    const creds = await generateCredentials()
                    generatedUsername = data.username || creds.username
                    generatedPassword = creds.plainPassword
                }
                const finalUsername = data.username || generatedUsername
                const finalPassword = data.password || generatedPassword!

                // Create Supabase auth user (dashboard credentials)
                const { data: authUser, error: authError } = await supabase.auth.admin.createUser({
                    email: data.email!,
                    password: finalPassword,
                    email_confirm: true,
                    user_metadata: {
                        first_name: data.first_name,
                        last_name: data.last_name,
                        school_id: schoolId,
                        role: finalRole,
                        username: finalUsername
                    }
                })

                if (authError || !authUser.user) {
                    throw new Error(authError?.message || 'Failed to create auth user')
                }

                // Create staff record (profile + staff table entry + optional salary)
                const staff = await createStaffRecord(schoolId, authUser.user.id, { ...data, username: finalUsername }, creatorId, finalRole)
                return {
                    staff,
                    credentials: !data.password ? { username: finalUsername!, password: generatedPassword } : undefined
                }
            })
        )

        batchResults.forEach((result, idx) => {
            const { row, data } = batch[idx]
            if (result.status === 'fulfilled') {
                results.success_count++
                results.created_staff.push(result.value.staff)
                results.created.push({
                    row,
                    id: result.value.staff.id,
                    email: data.email,
                    username: result.value.credentials?.username || data.username || '',
                    password: result.value.credentials?.password
                })
            } else {
                results.error_count++
                results.errors.push({
                    row,
                    email: data.email,
                    error: result.reason?.message || 'Failed to create staff member'
                })
            }
        })
    }

    return results
}

export const groupAssignStaff = async (
  schoolId: string,
  params: {
    staff_ids: string[]
    is_active?: boolean
    custom_field_updates?: { category_id: string; field_key: string; value: any }[]
  }
): Promise<{ updated: number; errors: { staff_id: string; error: string }[] }> => {
  const errors: { staff_id: string; error: string }[] = []
  const customFieldUpdates = params.custom_field_updates || []

  const { data: rows, error: fetchErr } = await supabase
    .from('staff')
    .select('id, profile_id, custom_fields')
    .eq('school_id', schoolId)
    .in('id', params.staff_ids)

  if (fetchErr) throw new Error(`Failed to resolve staff for group assign: ${fetchErr.message}`)

  const validRows = rows || []
  const validIds = new Set(validRows.map((r: any) => r.id))
  for (const id of params.staff_ids) {
    if (!validIds.has(id)) {
      errors.push({ staff_id: id, error: 'Staff not found or does not belong to this school' })
    }
  }

  if (validRows.length === 0) return { updated: 0, errors }

  if (params.is_active !== undefined) {
    const profileIds = validRows.map((r: any) => r.profile_id).filter(Boolean)
    if (profileIds.length > 0) {
      const { error: statusErr } = await supabase
        .from('profiles')
        .update({ is_active: params.is_active })
        .in('id', profileIds)
      if (statusErr) throw new Error(`Failed to update active status: ${statusErr.message}`)
    }
  }

  let updated = 0

  if (customFieldUpdates.length === 0) {
    updated = validRows.length
  } else {
    for (const row of validRows) {
      const currentCustomFields = row.custom_fields || {}
      const newCustomFields = { ...currentCustomFields }
      
      for (const update of customFieldUpdates) {
        if (!newCustomFields[update.category_id]) newCustomFields[update.category_id] = {}
        newCustomFields[update.category_id][update.field_key] = update.value
      }

      const { error: updateErr } = await supabase
        .from('staff')
        .update({ custom_fields: newCustomFields })
        .eq('id', row.id)
      
      if (updateErr) {
        errors.push({ staff_id: row.id, error: `Update failed: ${updateErr.message}` })
      } else {
        updated++
      }
    }
  }

  return { updated, errors }
}
