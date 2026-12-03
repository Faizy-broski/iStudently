import { supabase } from '../config/supabase'
import {
  Staff,
  CreateStaffDTO,
  UpdateStaffDTO,
  TeacherSubjectAssignment,
  CreateTeacherAssignmentDTO,
  AcademicYear,
  CreateAcademicYearDTO,
  UpdateAcademicYearDTO,
  Period,
  CreatePeriodDTO,
  UpdatePeriodDTO,
  ApiResponse
} from '../types'
import { getMainSchoolId } from '../utils/campus.util'
import { SAFE_PROFILE_COLUMNS } from '../utils/profile-columns'
import { generatePlaceholderEmail, withRedactedEmail } from '../utils/email.util'
import { generateCredentials, applyCredentialUpdate } from './username.service'

// ============================================================================
// STAFF / TEACHER MANAGEMENT
// ============================================================================

/**
 * Redacts a placeholder email on a record that carries the profile nested
 * under `.profile` (e.g. staff rows joined with profiles). Never exposes
 * synthetic placeholder emails to the frontend.
 */
function redactProfileEmail<T extends { profile?: { email?: string | null } | null }>(record: T): T {
  if (!record) return record
  if (record.profile) return { ...record, profile: withRedactedEmail(record.profile) }
  return record
}

export const getAllTeachers = async (
  schoolId: string,
  options?: { page?: number; limit?: number; search?: string; campus_id?: string }
): Promise<ApiResponse<{ data: Staff[], total: number, page: number, totalPages: number }>> => {
  try {
    const page = options?.page || 1
    const limit = options?.limit || 10
    const offset = (page - 1) * limit
    const search = options?.search?.toLowerCase()
    const campus_id = options?.campus_id

    // Build base query
    let query = supabase
      .from('staff')
      .select(`
        *,
        profile:profiles!staff_profile_id_fkey(${SAFE_PROFILE_COLUMNS}),
        grade_level:grade_levels(id, name),
        section:sections(id, name, capacity),
        assigned_subjects:teacher_subject_assignments!teacher_id(
          id,
          is_primary,
          assigned_at,
          subject:subjects(id, name, code),
          section:sections(id, name, grade_level:grade_levels(id, name)),
          academic_year:academic_years(id, name)
        )
      `)

    // Filter by campus_id if provided, otherwise use admin's school_id
    if (campus_id) {
      query = query.eq('school_id', campus_id)
    } else {
      query = query.eq('school_id', schoolId)
    }

    // No .range() here on purpose — the name/email/employee-number/department
    // `search` filter below only runs in JS (it needs the joined profile
    // fields, which PostgREST can't easily filter on alongside this query's
    // other embedded resources). Applying .range() before that filter used
    // to cut the result set down to one raw page BEFORE searching it, so
    // searching for any teacher outside the most-recently-created `limit`
    // rows silently returned nothing no matter what was typed — pagination
    // must happen after filtering, not before.
    const { data: staffData, error } = await query.order('created_at', { ascending: false })

    if (error) {
      console.error('❌ Error fetching staff:', error)
      throw error
    }

    // TEMP DEBUG (remove once teacher search is confirmed working): proves
    // exactly which school_id this query actually filtered by, how many raw
    // staff rows came back for it before any role/search filtering, and (if
    // a search term was given) whether any raw row's name/email loosely
    // matches it at all — pinpoints "wrong school_id scope" vs "teacher
    // really isn't in this school_id" vs "search term genuinely doesn't
    // match anything" instead of guessing further.
    console.error('[teacher.service.getAllTeachers] DEBUG', {
      requestedSchoolId: schoolId,
      requestedCampusId: campus_id,
      effectiveSchoolIdFilter: campus_id || schoolId,
      searchTerm: search,
      rawRowCount: staffData?.length ?? 0,
      rawRoles: staffData?.map((s: any) => s.profile?.role),
      rawSchoolIds: Array.from(new Set((staffData ?? []).map((s: any) => s.school_id))),
      rawNamesLoose: search
        ? (staffData ?? [])
            .map((s: any) => `${s.profile?.first_name ?? ''} ${s.profile?.last_name ?? ''}`.trim())
            .filter((name: string) => name.toLowerCase().includes(search))
        : undefined,
    })

    // SECURITY: Filter to only include teachers from the requested school (campus or admin school)
    const targetSchoolId = campus_id || schoolId
    let teachers = staffData?.filter((staff: any) => {
      const isTeacher = staff.profile?.role === 'teacher'
      const isCorrectSchool = staff.school_id === targetSchoolId

      if (isTeacher && !isCorrectSchool) {
        console.error('🚨 SECURITY ALERT: Teacher from different school detected!', {
          staffId: staff.id,
          staffSchoolId: staff.school_id,
          requestedSchoolId: targetSchoolId
        })
      }

      return isTeacher && isCorrectSchool
    }) || []

    // Apply search filter if provided
    if (search) {
      teachers = teachers.filter((teacher: any) => {
        const fullName = `${teacher.profile?.first_name} ${teacher.profile?.last_name}`.toLowerCase()
        const email = teacher.profile?.email?.toLowerCase() || ''
        const employeeNumber = teacher.employee_number?.toLowerCase() || ''
        const department = teacher.department?.toLowerCase() || ''

        return fullName.includes(search) ||
          email.includes(search) ||
          employeeNumber.includes(search) ||
          department.includes(search)
      })
    }

    const total = teachers.length
    const totalPages = Math.ceil(total / limit)

    // Pagination applied AFTER role+search filtering (see comment above the
    // query), not as a DB-level .range() before it — offset/limit here index
    // into the already-filtered set, matching `total`/`totalPages` above.
    teachers = teachers.slice(offset, offset + limit)

    // Never expose synthetic placeholder emails to the frontend
    teachers = teachers.map((teacher: any) => redactProfileEmail(teacher))

    return {
      success: true,
      data: {
        data: teachers as Staff[],
        total,
        page,
        totalPages
      }
    }
  } catch (error: any) {
    console.error('Error fetching teachers:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

export const getTeacherById = async (teacherId: string, schoolId?: string): Promise<ApiResponse<Staff>> => {
  try {
    // Use raw SQL for optimal performance with LEFT JOIN
    const { data, error } = await supabase.rpc('get_teacher_with_salary', {
      p_teacher_id: teacherId,
      p_school_id: schoolId
    }).maybeSingle()

    if (error) {
      // Fallback to regular query if RPC doesn't exist
      console.warn('⚠️ RPC not found, using fallback query:', error.message)
      
      const query = supabase
        .from('staff')
        .select(`
          *,
          profile:profiles!staff_profile_id_fkey(${SAFE_PROFILE_COLUMNS}),
          grade_level:grade_levels(id, name),
          section:sections(id, name, capacity)
        `)
        .eq('id', teacherId)

      if (schoolId) {
        query.eq('school_id', schoolId)
      }

      const { data: staffData, error: staffError } = await query.single()
      if (staffError) throw staffError

      // Fetch base_salary separately
      const { data: salaryData } = await supabase
        .from('salary_structures')
        .select('base_salary')
        .eq('staff_id', teacherId)
        .eq('is_current', true)
        .maybeSingle()

      const fallbackData = { ...staffData, base_salary: salaryData?.base_salary || 0 } as any
      const { data: authUser } = await supabase.auth.admin.getUserById(fallbackData.profile_id)
      fallbackData.last_sign_in = authUser?.user?.last_sign_in_at ?? null
      return { success: true, data: redactProfileEmail(fallbackData) as Staff }
    }

    if (!data || (Array.isArray(data) && data.length === 0)) {
      throw new Error('Teacher not found')
    }

    const teacherData = Array.isArray(data) ? data[0] : data

    // Fetch last_sign_in_at from Supabase auth
    let last_sign_in: string | null = null
    if (teacherData?.profile_id) {
      const { data: authUser } = await supabase.auth.admin.getUserById(teacherData.profile_id)
      last_sign_in = authUser?.user?.last_sign_in_at ?? null
    }

    return {
      success: true,
      data: redactProfileEmail({ ...teacherData, last_sign_in }) as Staff
    }
  } catch (error: any) {
    console.error('Error fetching teacher:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

export const createTeacher = async (dto: CreateStaffDTO): Promise<ApiResponse<Staff & { credentials?: { username: string, password: string } }>> => {
  try {
    let profileId = dto.profile_id
    let finalPassword: string
    let finalUsername: string
    // Only populated when we generated the password ourselves (never echoes
    // back an admin-supplied password) — surfaced on the response so bulk
    // import result tables can show credentials the same way createStudent
    // already does.
    let newAccountCredentials: { username: string; password: string } | undefined

    // If no profile_id provided, create a new user
    if (!profileId && dto.first_name && dto.last_name) {
      // Check if user with this email already exists (only when a real email was given)
      if (dto.email) {
        const { data: existingProfile, error: checkError } = await supabase
          .from('profiles')
          .select('id')
          .eq('email', dto.email)
          .maybeSingle()

        if (checkError) throw checkError

        if (existingProfile) {
          throw new Error(`A user with email ${dto.email} already exists`)
        }
      }

      // Email is optional — fall back to a synthetic placeholder so Supabase
      // Auth (which requires an email on every auth.users row) is satisfied.
      const emailForAuth = (dto.email && dto.email.trim()) || generatePlaceholderEmail(dto.first_name, dto.last_name)

      let generatedPassword: string | undefined
      if (dto.username) {
        finalUsername = dto.username
      } else {
        const credentials = await generateCredentials()
        finalUsername = credentials.username
        generatedPassword = credentials.plainPassword
      }

      // Use provided password, or the one generated alongside the username, or generate one
      finalPassword = dto.password || generatedPassword || generateSecurePassword()

      if (!dto.password) {
        newAccountCredentials = { username: finalUsername, password: finalPassword }
      }

      const { data: authUser, error: authError } = await supabase.auth.admin.createUser({
        email: emailForAuth,
        password: finalPassword,
        email_confirm: true,
        user_metadata: {
          first_name: dto.first_name,
          last_name: dto.last_name,
          phone: dto.phone,
          username: finalUsername
        }
      })

      if (authError) throw authError

      // Upsert profile (in case it was auto-created by a trigger)
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .upsert({
          id: authUser.user.id,
          school_id: dto.school_id,
          role: 'teacher',
          first_name: dto.first_name,
          last_name: dto.last_name,
          email: emailForAuth,
          phone: dto.phone,
          username: finalUsername || null,
          profile_photo_url: dto.profile_photo_url || null,
          gender: dto.gender || null,
          date_of_birth: dto.date_of_birth || null,
        }, {
          onConflict: 'id'
        })
        .select('id')
        .single()

      if (profileError) throw profileError

      profileId = profile.id
    }

    // Use provided employee number or auto-generate
    let employeeNumber = dto.employee_number
    if (!employeeNumber) {
      const year = new Date().getFullYear()
      const { count, error: countError } = await supabase
        .from('staff')
        .select('*', { count: 'exact', head: true })
        .eq('school_id', dto.school_id)

      if (countError) throw countError

      const nextNumber = (count || 0) + 1
      employeeNumber = `TCH-${year}-${nextNumber.toString().padStart(4, '0')}`
    }

    // Create staff record with all fields
    const { data, error } = await supabase
      .from('staff')
      .insert({
        profile_id: profileId,
        school_id: dto.school_id,
        employee_number: employeeNumber,
        title: dto.title,
        department: dto.department,
        qualifications: dto.qualifications,
        specialization: dto.specialization,
        date_of_joining: dto.date_of_joining || null,
        employment_type: dto.employment_type || 'full_time',
        payment_type: dto.payment_type || 'fixed_salary',
        permissions: dto.permissions || {},
        role: 'teacher',  // Always set role to 'teacher' for teachers
        custom_fields: dto.custom_fields || {}
      })
      .select(`
        *,
        profile:profiles!staff_profile_id_fkey(${SAFE_PROFILE_COLUMNS})
      `)
      .single()

    if (error) throw error

    // Create Salary Structure if base_salary is provided
    if (dto.base_salary && dto.base_salary > 0) {
      const { error: salaryError } = await supabase
        .from('salary_structures')
        .insert({
          staff_id: data.id,
          school_id: dto.school_id,
          base_salary: dto.base_salary,
          effective_from: dto.date_of_joining || new Date().toISOString().split('T')[0],
          is_current: true,
          created_at: new Date().toISOString()
        })
        .select()

      if (salaryError) {
        console.error('❌ Failed to create salary structure for teacher:', salaryError)
        // Don't throw - teacher is already created, salary can be added later
      }
    }

    return {
      success: true,
      data: { ...(redactProfileEmail(data) as Staff), credentials: newAccountCredentials },
      message: 'Teacher created successfully'
    }
  } catch (error: any) {
    console.error('Error creating teacher:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

// Helper function to generate secure password
function generateSecurePassword(): string {
  const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const lowercase = 'abcdefghijklmnopqrstuvwxyz'
  const numbers = '0123456789'
  const special = '!@#$%^&*'
  const allChars = uppercase + lowercase + numbers + special

  let password = ''
  // Ensure at least one of each type
  password += uppercase[Math.floor(Math.random() * uppercase.length)]
  password += lowercase[Math.floor(Math.random() * lowercase.length)]
  password += numbers[Math.floor(Math.random() * numbers.length)]
  password += special[Math.floor(Math.random() * special.length)]

  // Fill remaining characters
  for (let i = password.length; i < 12; i++) {
    password += allChars[Math.floor(Math.random() * allChars.length)]
  }

  // Shuffle the password
  return password.split('').sort(() => Math.random() - 0.5).join('')
}

export const updateTeacher = async (
  teacherId: string,
  dto: UpdateStaffDTO
): Promise<ApiResponse<Staff>> => {
  try {
    // Prepare staff update object
    const staffUpdate: any = {}
    if (dto.employee_number !== undefined) staffUpdate.employee_number = dto.employee_number
    if (dto.title !== undefined) staffUpdate.title = dto.title
    if (dto.department !== undefined) staffUpdate.department = dto.department
    if (dto.qualifications !== undefined) staffUpdate.qualifications = dto.qualifications
    if (dto.specialization !== undefined) staffUpdate.specialization = dto.specialization
    if (dto.date_of_joining !== undefined) staffUpdate.date_of_joining = dto.date_of_joining || null
    if (dto.employment_type !== undefined) staffUpdate.employment_type = dto.employment_type
    if (dto.payment_type !== undefined) staffUpdate.payment_type = dto.payment_type
    if (dto.role !== undefined) staffUpdate.role = dto.role
    if (dto.grade_level_id !== undefined) staffUpdate.grade_level_id = dto.grade_level_id
    if (dto.section_id !== undefined) staffUpdate.section_id = dto.section_id
    if (dto.is_active !== undefined) staffUpdate.is_active = dto.is_active
    if (dto.permissions !== undefined) staffUpdate.permissions = dto.permissions
    if (dto.custom_fields !== undefined) staffUpdate.custom_fields = dto.custom_fields

    // First, get the current staff record to get profile_id and school_id
    const { data: existingStaff, error: fetchError } = await supabase
      .from('staff')
      .select('id, profile_id, school_id')
      .eq('id', teacherId)
      .single()

    if (fetchError || !existingStaff) {
      throw new Error('Teacher not found')
    }

    // Only update staff record if there are fields to update
    if (Object.keys(staffUpdate).length > 0) {
      const { error: staffError } = await supabase
        .from('staff')
        .update(staffUpdate)
        .eq('id', teacherId)

      if (staffError) throw staffError
    }

    // Update profile if any profile fields are provided
    const profileUpdate: any = {}
    if (dto.first_name !== undefined) profileUpdate.first_name = dto.first_name
    if (dto.last_name !== undefined) profileUpdate.last_name = dto.last_name
    if (dto.email !== undefined) profileUpdate.email = dto.email
    if (dto.phone !== undefined) profileUpdate.phone = dto.phone
    if (dto.profile_photo_url !== undefined) profileUpdate.profile_photo_url = dto.profile_photo_url || null
    if (dto.gender !== undefined) profileUpdate.gender = dto.gender || null
    if (dto.date_of_birth !== undefined) profileUpdate.date_of_birth = dto.date_of_birth || null

    if (Object.keys(profileUpdate).length > 0) {
      const { error: profileError } = await supabase
        .from('profiles')
        .update(profileUpdate)
        .eq('id', existingStaff.profile_id)

      if (profileError) throw profileError
    }

    // Update login credentials (username and/or password) if provided
    if (dto.username !== undefined || dto.password !== undefined) {
      await applyCredentialUpdate(existingStaff.profile_id, {
        username: dto.username,
        password: dto.password,
      })
    }

    // Update base_salary if provided - Use optimized approach
    if (dto.base_salary !== undefined && dto.base_salary >= 0) {
      if (dto.base_salary > 0) {
        // First, mark all existing salary structures as not current
        await supabase
          .from('salary_structures')
          .update({ is_current: false })
          .eq('staff_id', teacherId)
          .eq('is_current', true)

        // Insert new salary structure (always create new for audit trail)
        const { error: salaryError } = await supabase
          .from('salary_structures')
          .insert({
            staff_id: teacherId,
            school_id: existingStaff.school_id,
            base_salary: dto.base_salary,
            effective_from: new Date().toISOString().split('T')[0],
            is_current: true
          })

        if (salaryError) {
          console.error('❌ Failed to update salary structure:', salaryError)
          // Don't throw - teacher update should succeed even if salary fails
        }
      }
    }

    // Fetch updated data with profile, grade, section, and salary
    const { data, error } = await supabase
      .from('staff')
      .select(`
        *,
        profile:profiles!staff_profile_id_fkey(${SAFE_PROFILE_COLUMNS}),
        grade_level:grade_levels(id, name),
        section:sections(id, name, capacity)
      `)
      .eq('id', teacherId)
      .single()

    if (error) throw error

    // Fetch current base_salary
    const { data: salaryData } = await supabase
      .from('salary_structures')
      .select('base_salary')
      .eq('staff_id', teacherId)
      .eq('is_current', true)
      .order('effective_from', { ascending: false })
      .limit(1)
      .maybeSingle()

    return {
      success: true,
      data: redactProfileEmail({
        ...data,
        base_salary: salaryData?.base_salary || 0
      }) as Staff,
      message: 'Teacher updated successfully'
    }
  } catch (error: any) {
    console.error('Error updating teacher:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

export const deleteTeacher = async (teacherId: string): Promise<ApiResponse<void>> => {
  try {
    // Soft delete by setting is_active to false
    const { error } = await supabase
      .from('staff')
      .update({ is_active: false })
      .eq('id', teacherId)

    if (error) throw error

    return {
      success: true,
      message: 'Teacher deleted successfully'
    }
  } catch (error: any) {
    console.error('Error deleting teacher:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

// ============================================================================
// STEP 1: WORKLOAD ALLOCATION (Teacher ↔ Subject ↔ Section)
// ============================================================================

export const getTeacherAssignments = async (
  schoolId: string,
  teacherId?: string,
  academicYearId?: string
): Promise<ApiResponse<TeacherSubjectAssignment[]>> => {
  try {
    let query = supabase
      .from('teacher_subject_assignments')
      .select(`
        *,
        teacher:staff!teacher_id(id, profile:profiles!staff_profile_id_fkey(first_name, last_name)),
        subject:subjects(id, name, code),
        section:sections(id, name, grade_level:grade_levels(id, name)),
        academic_year:academic_years(name)
      `)
      .eq('campus_id', schoolId) // Use campus_id for campus-specific filtering

    if (teacherId) query = query.eq('teacher_id', teacherId)
    if (academicYearId) query = query.eq('academic_year_id', academicYearId)

    const { data, error } = await query.order('assigned_at', { ascending: false })

    if (error) throw error

    // Transform the data to flatten joined fields
    const assignments = data.map((item: any) => ({
      ...item,
      teacher_name: item.teacher?.profile ?
        `${item.teacher.profile.first_name} ${item.teacher.profile.last_name}`.trim() :
        'Unknown',
      subject_name: item.subject?.name,
      section_name: item.section?.name,
      grade_name: item.section?.grade_level?.name
    }))

    return {
      success: true,
      data: assignments as TeacherSubjectAssignment[]
    }
  } catch (error: any) {
    console.error('Error fetching teacher assignments:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

export const createTeacherAssignment = async (
  dto: CreateTeacherAssignmentDTO
): Promise<ApiResponse<TeacherSubjectAssignment>> => {
  try {
    // Check if another teacher is already assigned as primary
    if (dto.is_primary !== false) {
      const { data: existing, error: checkError } = await supabase
        .from('teacher_subject_assignments')
        .select('*, teacher:staff!teacher_id(profile:profiles!staff_profile_id_fkey(first_name, last_name))')
        .eq('subject_id', dto.subject_id)
        .eq('section_id', dto.section_id)
        .eq('academic_year_id', dto.academic_year_id)
        .eq('is_primary', true)
        .maybeSingle()

      if (checkError) throw checkError

      if (existing) {
        return {
          success: false,
          error: `${existing.teacher.profile.first_name} ${existing.teacher.profile.last_name} is already assigned as primary teacher for this subject-section combination`
        }
      }
    }

    const { data, error } = await supabase
      .from('teacher_subject_assignments')
      .insert({
        school_id: dto.school_id,
        campus_id: dto.school_id, // campus_id = school_id for campus-specific records
        teacher_id: dto.teacher_id,
        subject_id: dto.subject_id,
        section_id: dto.section_id,
        academic_year_id: dto.academic_year_id,
        is_primary: dto.is_primary !== false,
        assigned_by: dto.assigned_by
      })
      .select(`
        *,
        teacher:staff!teacher_id(profile:profiles!staff_profile_id_fkey(first_name, last_name)),
        subject:subjects(name),
        section:sections(name, grade_level:grade_levels(name))
      `)
      .single()

    if (error) throw error

    return {
      success: true,
      data: data as TeacherSubjectAssignment,
      message: 'Teacher assignment created successfully'
    }
  } catch (error: any) {
    console.error('Error creating teacher assignment:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

export const deleteTeacherAssignment = async (
  assignmentId: string
): Promise<ApiResponse<void>> => {
  try {
    const { error } = await supabase
      .from('teacher_subject_assignments')
      .delete()
      .eq('id', assignmentId)

    if (error) throw error

    return {
      success: true,
      message: 'Teacher assignment removed successfully'
    }
  } catch (error: any) {
    console.error('Error deleting teacher assignment:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

// ============================================================================
// ACADEMIC YEAR MANAGEMENT
// ============================================================================

export const getAcademicYears = async (schoolId: string): Promise<ApiResponse<AcademicYear[]>> => {
  try {
    // Get main school ID (in case this is a campus)
    const mainSchoolId = await getMainSchoolId(schoolId)
    
    const { data, error } = await supabase
      .from('academic_years')
      .select('*')
      .eq('school_id', mainSchoolId)
      .eq('is_active', true)
      .order('start_date', { ascending: false })

    if (error) throw error

    return {
      success: true,
      data: data as AcademicYear[]
    }
  } catch (error: any) {
    console.error('Error fetching academic years:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

export const getCurrentAcademicYear = async (
  schoolId: string
): Promise<ApiResponse<AcademicYear>> => {
  try {
    // Get main school ID (in case this is a campus)
    const mainSchoolId = await getMainSchoolId(schoolId)
    
    const { data, error } = await supabase
      .from('academic_years')
      .select('*')
      .eq('school_id', mainSchoolId)
      .eq('is_current', true)
      .single()

    if (error) throw error

    return {
      success: true,
      data: data as AcademicYear
    }
  } catch (error: any) {
    console.error('Error fetching current academic year:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

export const createAcademicYear = async (
  dto: CreateAcademicYearDTO
): Promise<ApiResponse<AcademicYear>> => {
  try {
    // If setting as current, unset other current years
    if (dto.is_current) {
      await supabase
        .from('academic_years')
        .update({ is_current: false })
        .eq('school_id', dto.school_id)
        .eq('is_current', true)
    }

    const { data, error } = await supabase
      .from('academic_years')
      .insert(dto)
      .select()
      .single()

    if (error) throw error

    return {
      success: true,
      data: data as AcademicYear,
      message: 'Academic year created successfully'
    }
  } catch (error: any) {
    console.error('Error creating academic year:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

export const updateAcademicYear = async (
  yearId: string,
  dto: UpdateAcademicYearDTO
): Promise<ApiResponse<AcademicYear>> => {
  try {
    // If setting as current, unset other current years
    if (dto.is_current) {
      const { data: year } = await supabase
        .from('academic_years')
        .select('school_id')
        .eq('id', yearId)
        .single()

      if (year) {
        await supabase
          .from('academic_years')
          .update({ is_current: false })
          .eq('school_id', year.school_id)
          .eq('is_current', true)
          .neq('id', yearId)
      }
    }

    const { data, error } = await supabase
      .from('academic_years')
      .update(dto)
      .eq('id', yearId)
      .select()
      .single()

    if (error) throw error

    return {
      success: true,
      data: data as AcademicYear,
      message: 'Academic year updated successfully'
    }
  } catch (error: any) {
    console.error('Error updating academic year:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

// ============================================================================
// PERIOD MANAGEMENT
// ============================================================================

export const getPeriods = async (schoolId: string, campusId?: string): Promise<ApiResponse<Period[]>> => {
  try {
    // Get main school ID (in case this is a campus)
    const mainSchoolId = await getMainSchoolId(schoolId)
    
    let query = supabase
      .from('periods')
      .select('*')
      .eq('school_id', mainSchoolId)
      .eq('is_active', true)
      // Order by sort_order first (new schema), then period_number (old schema) as fallback
      .order('sort_order', { ascending: true, nullsFirst: false })
      .order('period_number', { ascending: true })

    // Filter by campus - include campus-specific periods AND school-wide periods (null campus_id)
    if (campusId) {
      // Get periods for this campus OR school-wide periods (campus_id is null)
      query = query.or(`campus_id.eq.${campusId},campus_id.is.null`)
    }

    const { data, error } = await query

    if (error) throw error

    // Ensure backward compatibility: populate period_number from sort_order if missing
    const normalizedData = (data || []).map(period => ({
      ...period,
      period_number: period.period_number || period.sort_order || 0,
      period_name: period.period_name || period.title || null,
    }))

    return {
      success: true,
      data: normalizedData as Period[]
    }
  } catch (error: any) {
    console.error('Error fetching periods:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

export const createPeriod = async (dto: CreatePeriodDTO): Promise<ApiResponse<Period>> => {
  try {
    const { data, error } = await supabase
      .from('periods')
      .insert(dto)
      .select()
      .single()

    if (error) throw error

    return {
      success: true,
      data: data as Period,
      message: 'Period created successfully'
    }
  } catch (error: any) {
    console.error('Error creating period:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

export const updatePeriod = async (
  periodId: string,
  dto: UpdatePeriodDTO
): Promise<ApiResponse<Period>> => {
  try {
    const { data, error } = await supabase
      .from('periods')
      .update(dto)
      .eq('id', periodId)
      .select()
      .single()

    if (error) throw error

    return {
      success: true,
      data: data as Period,
      message: 'Period updated successfully'
    }
  } catch (error: any) {
    console.error('Error updating period:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

export const deletePeriod = async (periodId: string): Promise<ApiResponse<void>> => {
  try {
    const { error } = await supabase
      .from('periods')
      .update({ is_active: false })
      .eq('id', periodId)

    if (error) throw error

    return {
      success: true,
      message: 'Period deleted successfully'
    }
  } catch (error: any) {
    console.error('Error deleting period:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

// ============================================================================
// BULK IMPORT — TEACHERS
// ============================================================================

export interface BulkImportTeachersResult {
  success_count: number
  error_count: number
  errors: Array<{ row: number; email?: string; error: string }>
  // Populated alongside success_count so callers (e.g. the consolidated
  // school-data-import job) can tag created rows with an import_job_id and
  // show a username/password table exactly like student bulk import already
  // does — previously this was discarded entirely.
  created: Array<{ row: number; id: string; email?: string; username?: string; password?: string }>
}

const VALID_EMPLOYMENT_TYPES_TEACHER = ['full_time', 'part_time', 'contract'] as const
const VALID_PAYMENT_TYPES_TEACHER = ['fixed_salary', 'hourly'] as const
const EMAIL_REGEX_TEACHER = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Bulk import teachers (role is always 'teacher').
 * Phase 1: validate all rows
 * Phase 2: batch 3 at a time with Promise.allSettled → createTeacher()
 */
export const bulkImportTeachers = async (
  teachersData: Array<Record<string, any>>,
  schoolId: string
): Promise<BulkImportTeachersResult> => {
  const results: BulkImportTeachersResult = {
    success_count: 0,
    error_count: 0,
    errors: [],
    created: []
  }

  const seenEmails = new Set<string>()
  const seenEmployeeNumbers = new Set<string>()

  interface ValidRow { row: number; data: CreateStaffDTO }
  const validRows: ValidRow[] = []

  for (let i = 0; i < teachersData.length; i++) {
    const rowNum = i + 2
    const raw = teachersData[i]

    const missing: string[] = []
    if (!raw.first_name?.toString().trim()) missing.push('first_name')
    if (!raw.last_name?.toString().trim())  missing.push('last_name')

    if (missing.length > 0) {
      results.errors.push({ row: rowNum, email: raw.email?.toString().trim(), error: `Missing required fields: ${missing.join(', ')}` })
      results.error_count++
      continue
    }

    const rawEmail = raw.email?.toString().trim()
    let email = rawEmail ? rawEmail.toLowerCase() : ''

    if (email) {
      if (!EMAIL_REGEX_TEACHER.test(email)) {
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
      // No email given — generate a placeholder so downstream code (which
      // expects createTeacher's DTO to carry an email) always gets one.
      email = generatePlaceholderEmail(raw.first_name.toString().trim(), raw.last_name.toString().trim())
    }

    const empNum = raw.employee_number?.toString().trim()
    if (empNum && seenEmployeeNumbers.has(empNum)) {
      results.errors.push({ row: rowNum, email, error: `Duplicate employee_number "${empNum}" within this file` })
      results.error_count++
      continue
    }
    if (empNum) seenEmployeeNumbers.add(empNum)

    const empType = raw.employment_type?.toString().trim().toLowerCase()
    if (empType && !VALID_EMPLOYMENT_TYPES_TEACHER.includes(empType as any)) {
      results.errors.push({ row: rowNum, email, error: `Invalid employment_type "${empType}". Must be one of: ${VALID_EMPLOYMENT_TYPES_TEACHER.join(', ')}` })
      results.error_count++
      continue
    }

    const payType = raw.payment_type?.toString().trim().toLowerCase()
    if (payType && !VALID_PAYMENT_TYPES_TEACHER.includes(payType as any)) {
      results.errors.push({ row: rowNum, email, error: `Invalid payment_type "${payType}". Must be one of: ${VALID_PAYMENT_TYPES_TEACHER.join(', ')}` })
      results.error_count++
      continue
    }

    const rawSalary = raw.base_salary?.toString().trim()
    const baseSalary = rawSalary && rawSalary !== '' ? Number(rawSalary) : undefined
    if (baseSalary !== undefined && (isNaN(baseSalary) || baseSalary < 0)) {
      results.errors.push({ row: rowNum, email, error: `Invalid base_salary "${raw.base_salary}" — must be a non-negative number` })
      results.error_count++
      continue
    }

    validRows.push({
      row: rowNum,
      data: {
        school_id:       schoolId,
        first_name:      raw.first_name.toString().trim(),
        last_name:       raw.last_name.toString().trim(),
        email,
        phone:           raw.phone?.toString().trim()           || undefined,
        password:        raw.password?.toString().trim()        || undefined,
        employee_number: empNum                                 || undefined,
        title:           raw.title?.toString().trim()           || undefined,
        department:      raw.department?.toString().trim()      || undefined,
        qualifications:  raw.qualifications?.toString().trim()  || undefined,
        specialization:  raw.specialization?.toString().trim()  || undefined,
        date_of_joining: raw.date_of_joining?.toString().trim() || undefined,
        employment_type: (empType as any)                       || 'full_time',
        payment_type:    (payType as any)                       || 'fixed_salary',
        base_salary:     baseSalary,
        custom_fields:   raw.custom_fields || {}
      }
    })
  }

  if (validRows.length === 0) return results

  for (let i = 0; i < validRows.length; i += 3) {
    const batch = validRows.slice(i, i + 3)
    const batchResults = await Promise.allSettled(
      batch.map(({ data }) => createTeacher(data))
    )

    batchResults.forEach((result, idx) => {
      const { row, data } = batch[idx]
      if (result.status === 'fulfilled') {
        if (result.value.success) {
          results.success_count++
          results.created.push({
            row,
            id: (result.value.data as any)?.id,
            email: data.email,
            username: result.value.data?.credentials?.username,
            password: result.value.data?.credentials?.password
          })
        } else {
          results.error_count++
          results.errors.push({ row, email: data.email, error: result.value.error || 'Failed to create teacher' })
        }
      } else {
        results.error_count++
        results.errors.push({ row, email: data.email, error: result.reason?.message || 'Failed to create teacher' })
      }
    })
  }

  return results
}

export const groupAssignTeachers = async (
  schoolId: string,
  params: {
    teacher_ids: string[]
    is_active?: boolean
    custom_field_updates?: { category_id: string; field_key: string; value: any }[]
  }
): Promise<{ updated: number; errors: { teacher_id: string; error: string }[] }> => {
  const errors: { teacher_id: string; error: string }[] = []
  const customFieldUpdates = params.custom_field_updates || []

  const { data: rows, error: fetchErr } = await supabase
    .from('staff')
    .select('id, profile_id, custom_fields')
    .eq('school_id', schoolId)
    .in('id', params.teacher_ids)

  if (fetchErr) throw new Error(`Failed to resolve teachers for group assign: ${fetchErr.message}`)

  const validRows = rows || []
  const validIds = new Set(validRows.map((r: any) => r.id))
  for (const id of params.teacher_ids) {
    if (!validIds.has(id)) {
      errors.push({ teacher_id: id, error: 'Teacher not found or does not belong to this school' })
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
        errors.push({ teacher_id: row.id, error: `Update failed: ${updateErr.message}` })
      } else {
        updated++
      }
    }
  }

  return { updated, errors }
}
