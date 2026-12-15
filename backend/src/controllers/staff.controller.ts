import { randomBytes } from 'crypto'
import { Request, Response } from 'express'

import { createClient } from '@supabase/supabase-js'
import * as StaffService from '../services/staff.service'
import { CreateStaffDTO } from '../types'
import { getEffectiveSchoolId, validateCampusAccess } from '../utils/campus-validation'
import { generatePlaceholderEmail } from '../utils/email.util'
import { retryingFetch } from '../config/supabase'

// A staff account can be given "edit" on the Staff module, but must never be able to use it to
// create, promote, edit or delete an administrator account (that would be a privilege
// escalation). Real admins and super admins are unaffected.
const callerIsStaffRole = (req: Request) => (req as any).profile?.role === 'staff'
const isAdminLevel = (role?: string | null, title?: string | null) =>
    role === 'admin' || role === 'super_admin' || StaffService.determineRoleFromTitle(title || undefined) === 'admin'
const forbidAdminAccountChange = (res: Response) =>
    res.status(403).json({ success: false, error: 'Forbidden: staff roles cannot create or change administrator accounts' })

// Create a Supabase Admin client for Auth operations
// process.env.SUPABASE_URL and process.env.SUPABASE_SERVICE_ROLE_KEY should be available
const supabaseAdmin = createClient(
    process.env.SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_ROLE_KEY || '',
    {
        auth: {
            autoRefreshToken: false,
            persistSession: false
        },
        // Same fetch as the main client: its writes clear the auth/school caches (utils/write-invalidation).
        global: { fetch: retryingFetch },
    }
)

export const getAllStaff = async (req: Request, res: Response) => {
    try {
        const { school_id: adminSchoolId } = (req as any).profile!
        const { page, limit, search, role, campus_id } = req.query

        // Use campus_id if provided (for campus filtering), otherwise use admin's school_id
        const effectiveSchoolId = campus_id ? campus_id as string : adminSchoolId

        const result = await StaffService.getAllStaff(effectiveSchoolId, {
            page: Number(page),
            limit: Number(limit),
            search: search as string,
            role: role as 'staff' | 'librarian' | 'teacher' | 'counselor' | 'media_officer' | 'fina_supervisor' | 'admin' | 'all' | 'employees'
        })

        if (!result.success) {
            return res.status(400).json(result)
        }
        return res.json(result)
    } catch (error: any) {
        return res.status(500).json({ success: false, message: error.message })
    }
}

export const getStaffById = async (req: Request, res: Response) => {
    try {
        const { id } = req.params
        const adminSchoolId = (req as any).profile?.school_id
        
        // Get staff without school filter first
        const result = await StaffService.getStaffById(id)
        
        if (!result.success) {
            return res.status(404).json(result)
        }
        
        // SECURITY: Validate admin has access to this staff's campus
        if (adminSchoolId && result.data?.school_id) {
            const hasAccess = await validateCampusAccess(adminSchoolId, result.data.school_id)
            if (!hasAccess) {
                return res.status(403).json({
                    success: false,
                    error: 'Access denied: Staff member belongs to a different school'
                })
            }
        }
        
        return res.json(result)
    } catch (error: any) {
        return res.status(500).json({ success: false, message: error.message })
    }
}

export const createStaff = async (req: Request, res: Response) => {
    try {
        const isSuperAdmin = (req as any).profile?.role === 'super_admin'
        const headerSchoolId = (req.headers['x-school-id'] as string) || (req.headers['school_id'] as string)
        const adminSchoolId = (req as any).profile?.school_id || (req as any).profile?.impersonating_school_id || headerSchoolId || req.body.school_id || req.body.campus_id
        const creatorId = (req as any).profile?.id
        const data: CreateStaffDTO = req.body

        if (callerIsStaffRole(req) && isAdminLevel(null, data.title)) return forbidAdminAccountChange(res)

        let effectiveSchoolId = req.body.campus_id || req.body.school_id || headerSchoolId || adminSchoolId

        if (!isSuperAdmin && adminSchoolId) {
            effectiveSchoolId = await getEffectiveSchoolId(
                adminSchoolId,
                req.body.campus_id || req.body.school_id
            )
        }

        if (!effectiveSchoolId) {
            return res.status(400).json({ success: false, error: 'School ID is required' })
        }

        // 1. Determine Role
        // If title is 'Librarian' (case insensitive), role is 'librarian', else 'staff'
        let role = 'staff'
        if (data.title && data.title.toLowerCase().trim() === 'librarian') {
            role = 'librarian'
        }

        // 2. Create Auth User
        const emailForAuth = (data.email && data.email.trim()) || generatePlaceholderEmail(data.first_name, data.last_name)

        const { data: authUser, error: authError } = await supabaseAdmin.auth.admin.createUser({
            email: emailForAuth,
            password: data.password || randomBytes(9).toString('base64url') + 'aA1!', // never a fixed default
            email_confirm: true,
            user_metadata: {
                first_name: data.first_name,
                last_name: data.last_name,
                school_id: effectiveSchoolId,
                role: role // 'staff' or 'librarian'
            }
        })

        if (authError) {
            console.error('❌ Auth user creation error:', authError)
            return res.status(400).json({ success: false, error: authError.message })
        }

        if (!authUser.user) {
            console.error('❌ Auth user creation failed - no user returned')
            return res.status(500).json({ success: false, error: 'Failed to create auth user' })
        }

        // 3. Create Staff Record via Service
        let newStaff
        try {
            newStaff = await StaffService.createStaffRecord(
                effectiveSchoolId,
                authUser.user.id,
                { ...data, email: emailForAuth },
                creatorId
            )
        } catch (createErr: any) {
            // Roll back: otherwise the auth user stays behind and a retry says "email already registered".
            const { error: rollbackErr } = await supabaseAdmin.auth.admin.deleteUser(authUser.user.id)
            if (rollbackErr) console.error('❌ Could not roll back auth user after failed staff creation:', rollbackErr)
            throw createErr
        }

        return res.status(201).json({ success: true, data: newStaff })

    } catch (error: any) {
        console.error('❌ Error creating staff:', error)
        return res.status(500).json({ success: false, error: error.message })
    }
}

export const updateStaff = async (req: Request, res: Response) => {
    try {
        const adminSchoolId = (req as any).profile?.school_id
        const { id } = req.params
        
        // Get staff first to validate access
        const existing = await StaffService.getStaffById(id)
        if (!existing.success) {
            return res.status(404).json(existing)
        }
        
        // SECURITY: Validate admin has access to this staff's campus
        if (adminSchoolId && existing.data?.school_id) {
            const hasAccess = await validateCampusAccess(adminSchoolId, existing.data.school_id)
            if (!hasAccess) {
                return res.status(403).json({
                    success: false,
                    error: 'Access denied: Staff member belongs to a different school'
                })
            }
        }
        
        if (callerIsStaffRole(req) && (isAdminLevel((existing.data as any)?.role, (existing.data as any)?.title) || isAdminLevel(null, req.body?.title))) {
            return forbidAdminAccountChange(res)
        }

        const result = await StaffService.updateStaff(id, existing.data!.school_id, req.body)
        if (!result.success) return res.status(400).json(result)
        return res.json(result)
    } catch (error: any) {
        return res.status(500).json({ success: false, message: error.message })
    }
}

export const deleteStaff = async (req: Request, res: Response) => {
    try {
        const adminSchoolId = (req as any).profile?.school_id
        const { id } = req.params
        
        // Fetch staff to validate access and get profile ID
        const staff = await StaffService.getStaffById(id)
        
        if (!staff.success || !staff.data) {
            return res.status(404).json({ success: false, message: 'Staff not found' })
        }
        
        // SECURITY: Validate admin has access to this staff's campus
        if (adminSchoolId && staff.data.school_id) {
            const hasAccess = await validateCampusAccess(adminSchoolId, staff.data.school_id)
            if (!hasAccess) {
                return res.status(403).json({
                    success: false,
                    error: 'Access denied: Staff member belongs to a different school'
                })
            }
        }
        
        if (callerIsStaffRole(req) && isAdminLevel((staff.data as any)?.role, (staff.data as any)?.title)) {
            return forbidAdminAccountChange(res)
        }

        if (staff.data.profile_id) {
            const { error } = await supabaseAdmin.auth.admin.deleteUser(staff.data.profile_id)
            if (error) throw error
            return res.json({ success: true, message: 'Staff deleted successfully' })
        }

        return res.status(404).json({ success: false, message: 'Staff not found' })
    } catch (error: any) {
        return res.status(500).json({ success: false, message: error.message })
    }
}

// ============================================================================
// BULK IMPORT
// ============================================================================

export const getStaffImportTemplate = (_req: Request, res: Response) => {
    const headers = [
        'employee_number', 'first_name', 'last_name', 'email', 'phone', 'password',
        'title', 'role', 'department', 'qualifications', 'date_of_joining',
        'employment_type', 'base_salary'
    ]
    const notes = [
        '# role values: teacher | librarian | staff | admin | counselor (leave blank to auto-detect from title)',
        '# employment_type values: full_time | part_time | contract',
        '# date_of_joining format: YYYY-MM-DD'
    ]
    const examples = [
        ['TCH001', 'John', 'Smith', 'john.smith@school.com', '+1234567890', 'Pass@1234', 'Mathematics Teacher', 'teacher', 'Mathematics', 'B.Ed', '2024-01-15', 'full_time', '5000'],
        ['LIB001', 'Jane', 'Doe', 'jane.doe@school.com', '+1234567891', 'Pass@1234', 'Head Librarian', 'librarian', 'Library', 'MLS', '2024-01-15', 'full_time', '4000'],
        ['STF001', 'Mike', 'Johnson', 'mike.j@school.com', '+1234567892', 'Pass@1234', 'Accountant', 'staff', 'Finance', '', '2024-02-01', 'full_time', '3500'],
        ['CSL001', 'Sara', 'Lee', 'sara.lee@school.com', '+1234567893', 'Pass@1234', 'School Counselor', 'counselor', 'Counseling', 'M.Sc Psychology', '2024-02-01', 'full_time', '4500']
    ]
    const rows = [notes.join('\n'), headers.join(','), ...examples.map(e => e.join(','))].join('\n')
    res.setHeader('Content-Type', 'text/csv')
    res.setHeader('Content-Disposition', 'attachment; filename="staff_import_template.csv"')
    res.send(rows)
}

export const bulkImportStaff = async (req: Request, res: Response) => {
    try {
        const adminSchoolId = (req as any).profile?.school_id
        const creatorId = (req as any).profile?.id

        if (!adminSchoolId) {
            return res.status(403).json({ success: false, error: 'No school associated with your account' })
        }

        const { staff, campus_id } = req.body

        if (!Array.isArray(staff) || staff.length === 0) {
            return res.status(400).json({ success: false, error: 'staff array is required and must not be empty' })
        }

        if (staff.length > 500) {
            return res.status(400).json({ success: false, error: 'Maximum 500 staff members per import batch' })
        }

        const effectiveSchoolId = await getEffectiveSchoolId(adminSchoolId, campus_id)
        const result = await StaffService.bulkImportStaff(staff, effectiveSchoolId, creatorId || '')

        return res.status(200).json({
            success: true,
            data: result,
            message: `Imported ${result.success_count} staff member(s) with ${result.error_count} error(s)`
        })
    } catch (error: any) {
        console.error('Bulk import staff error:', error)
        return res.status(500).json({ success: false, error: error.message || 'Bulk import failed' })
    }
}

// Get current staff/librarian's own profile
export const getMyProfile = async (req: Request, res: Response) => {
    try {
        const { id: profileId, school_id: schoolId, campus_id: campusId } = (req as any).profile!

        // Get staff record by profile_id; a branch-campus staff row is keyed by the campus, not the main school.
        const result = await StaffService.getStaffByProfileId(profileId, campusId || schoolId)

        if (!result.success) {
            return res.status(404).json(result)
        }

        return res.json(result)
    } catch (error: any) {
        return res.status(500).json({ success: false, message: error.message })
    }
}

export const groupAssignStaff = async (req: Request, res: Response): Promise<void> => {
  try {
    const isSuperAdmin = (req as any).profile?.role === 'super_admin'
    const headerSchoolId = (req.headers['x-school-id'] as string) || (req.headers['school_id'] as string)
    const adminSchoolId = (req as any).profile?.school_id || (req as any).profile?.impersonating_school_id || headerSchoolId || req.body.school_id || req.body.campus_id

    let effectiveSchoolId = req.body.school_id || req.body.campus_id || headerSchoolId || adminSchoolId

    if (!isSuperAdmin && adminSchoolId) {
      effectiveSchoolId = await getEffectiveSchoolId(
        adminSchoolId,
        req.body.campus_id || req.body.school_id
      )
    }

    if (!effectiveSchoolId) {
      res.status(400).json({ success: false, error: 'School ID is required' })
      return
    }

    const result = await StaffService.groupAssignStaff(effectiveSchoolId, {
      staff_ids: req.body.staff_ids,
      is_active: req.body.is_active,
      custom_field_updates: req.body.custom_field_updates
    })

    res.status(200).json({ success: true, data: result })
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message })
  }
}
