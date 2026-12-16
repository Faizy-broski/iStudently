import { supabase } from '../config/supabase'

export interface PayrollSettings {
    id: string
    school_id: string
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
    school_id: string
    staff_id: string
    base_salary: number
    allowances: Record<string, number>
    fixed_deductions: Record<string, number>
    effective_from: string
    effective_to?: string
    is_current: boolean
}

export interface SalaryRecord {
    id: string
    school_id: string
    staff_id: string
    salary_structure_id?: string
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
}

export interface SalaryAdvance {
    id: string
    school_id: string
    staff_id: string
    amount: number
    reason?: string
    status: 'pending' | 'approved' | 'rejected' | 'recovered'
    approved_by?: string
    recovery_month?: number
    recovery_year?: number
}

export interface StaffAttendance {
    id: string
    school_id: string
    staff_id: string
    attendance_date: string
    check_in_time?: string
    check_out_time?: string
    expected_time: string
    late_minutes: number
    status: 'present' | 'absent' | 'late' | 'excused' | 'half_day' | 'leave'
    notes?: string
}

class SalaryService {
    // ==========================================
    // PAYROLL SETTINGS
    // ==========================================

    async getPayrollSettings(schoolId: string, campusId?: string | null): Promise<PayrollSettings | null> {
        // try campus-specific first
        let query = supabase
            .from('payroll_settings')
            .select('*')
            .eq('school_id', schoolId)

        if (campusId) {
            query = query.eq('campus_id', campusId)
        } else {
            query = query.is('campus_id', null)
        }

        let { data, error } = await query.single()
        if (error && error.code !== 'PGRST116') {
            throw new Error(`Failed to get payroll settings: ${error.message}`)
        }

        // if campus requested but no row found, fall back to school-wide null campus
        if (!data && campusId) {
            const { data: fallback, error: fbErr } = await supabase
                .from('payroll_settings')
                .select('*')
                .eq('school_id', schoolId)
                .is('campus_id', null)
                .single()

            if (fbErr && fbErr.code !== 'PGRST116') {
                throw new Error(`Failed to get payroll settings fallback: ${fbErr.message}`)
            }
            data = fallback
        }

        return data
    }

    async upsertPayrollSettings(schoolId: string, settings: Partial<PayrollSettings> & { campus_id?: string | null }): Promise<PayrollSettings> {
        // clean campus_id explicit
        const { campus_id, ...clean } = settings as any
        const insertObj: any = {
            school_id: schoolId,
            ...clean,
            updated_at: new Date().toISOString()
        }
        if (campus_id) insertObj.campus_id = campus_id
        else insertObj.campus_id = null

        const { data, error } = await supabase
            .from('payroll_settings')
            .upsert(insertObj, { onConflict: 'school_id,campus_id' })
            .select()
            .single()

        if (error) throw new Error(`Failed to update payroll settings: ${error.message}`)
        return data
    }

    // ==========================================
    // SALARY STRUCTURES
    // ==========================================

    async getSalaryStructure(staffId: string, schoolId: string): Promise<SalaryStructure | null> {
        const { data, error } = await supabase
            .from('salary_structures')
            .select('*')
            .eq('staff_id', staffId)
            .eq('school_id', schoolId)
            .eq('is_current', true)
            .single()

        if (error && error.code !== 'PGRST116') {
            throw new Error(`Failed to get salary structure: ${error.message}`)
        }
        return data
    }

    async getAllSalaryStructures(schoolId: string, campusId?: string): Promise<any[]> {
        // In multi-campus setup, use campusId as the primary filter
        // Otherwise use schoolId (for single-campus schools)
        const targetSchoolId = campusId || schoolId
        
        let query = supabase
            .from('salary_structures')
            .select(`
        *,
        staff!inner(
          id,
          title,
          employee_number,
          school_id,
          profile:profiles!staff_profile_id_fkey(first_name, last_name, email)
        )
      `)
            .eq('school_id', targetSchoolId)
            .eq('is_current', true)
            .order('created_at', { ascending: false })

        // Also filter staff by campus to ensure they belong to the selected campus
        query = query.eq('staff.school_id', targetSchoolId)

        // Exclude terminated/inactive staff from bulk salary generation
        query = query.eq('staff.is_active', true)

        const { data, error } = await query

        if (error) throw new Error(`Failed to get salary structures: ${error.message}`)
        return data || []
    }

    async createSalaryStructure(structureData: Omit<SalaryStructure, 'id'>): Promise<SalaryStructure> {
        // Deactivate previous structure for this staff
        await supabase
            .from('salary_structures')
            .update({ is_current: false, effective_to: new Date().toISOString().split('T')[0] })
            .eq('staff_id', structureData.staff_id)
            .eq('school_id', structureData.school_id)
            .eq('is_current', true)

        // Create new structure
        const { data, error } = await supabase
            .from('salary_structures')
            .insert({
                ...structureData,
                is_current: true
            })
            .select()
            .single()

        if (error) throw new Error(`Failed to create salary structure: ${error.message}`)
        return data
    }

    // ==========================================
    // STAFF ATTENDANCE
    // ==========================================

    async recordAttendance(attendance: Omit<StaffAttendance, 'id'>): Promise<StaffAttendance> {
        // Calculate late minutes
        let lateMinutes = 0
        if (attendance.check_in_time && attendance.expected_time) {
            const checkIn = this.timeToMinutes(attendance.check_in_time)
            const expected = this.timeToMinutes(attendance.expected_time)
            lateMinutes = Math.max(0, checkIn - expected)
        }

        const status = lateMinutes > 0 ? 'late' : (attendance.status || 'present')

        const { data, error } = await supabase
            .from('staff_attendance')
            .upsert({
                ...attendance,
                late_minutes: lateMinutes,
                status
            }, { onConflict: 'staff_id,attendance_date' })
            .select()
            .single()

        if (error) throw new Error(`Failed to record attendance: ${error.message}`)
        return data
    }

    async getMonthlyAttendance(staffId: string, schoolId: string, month: number, year: number): Promise<StaffAttendance[]> {
        const startDate = new Date(year, month - 1, 1).toISOString().split('T')[0]
        const endDate = new Date(year, month, 0).toISOString().split('T')[0]

        const { data, error } = await supabase
            .from('staff_attendance')
            .select('*')
            .eq('staff_id', staffId)
            .eq('school_id', schoolId)
            .gte('attendance_date', startDate)
            .lte('attendance_date', endDate)
            .order('attendance_date', { ascending: true })

        if (error) throw new Error(`Failed to get monthly attendance: ${error.message}`)
        return data || []
    }

    private timeToMinutes(time: string): number {
        const [hours, minutes] = time.split(':').map(Number)
        return hours * 60 + minutes
    }

    // ==========================================
    // ATTENDANCE DEDUCTIONS CALCULATION
    // ==========================================

    async calculateAttendanceDeductions(
        staffId: string,
        schoolId: string,
        month: number,
        year: number
    ): Promise<{ deductions: any[]; totalDeduction: number; isPerfectAttendance: boolean }> {
        const settings = await this.getPayrollSettings(schoolId)
        if (!settings) return { deductions: [], totalDeduction: 0, isPerfectAttendance: false }

        const attendance = await this.getMonthlyAttendance(staffId, schoolId, month, year)
        const structure = await this.getSalaryStructure(staffId, schoolId)

        if (!structure) return { deductions: [], totalDeduction: 0, isPerfectAttendance: false }

        const dailySalary = structure.base_salary / settings.working_days_per_month
        const deductions: any[] = []
        let totalDeduction = 0
        let lateCount = 0
        let isPerfectAttendance = true

        for (const record of attendance) {
            // Handle absences
            if (record.status === 'absent') {
                isPerfectAttendance = false
                const deduction = (dailySalary * settings.absence_deduction_percent) / 100
                deductions.push({
                    type: 'absence',
                    description: `Absent on ${record.attendance_date}`,
                    amount: deduction,
                    date: record.attendance_date
                })
                totalDeduction += deduction
                continue
            }

            // Handle late arrivals
            if (record.status === 'late' && record.late_minutes > settings.late_threshold_minutes) {
                lateCount++
                isPerfectAttendance = false

                // Only deduct after grace count
                if (lateCount > settings.grace_late_count) {
                    let deduction = 0

                    switch (settings.deduction_type) {
                        case 'per_minute':
                            deduction = record.late_minutes * settings.deduction_value
                            break
                        case 'percentage':
                            deduction = (dailySalary * settings.deduction_value) / 100
                            break
                        case 'fixed':
                            deduction = settings.deduction_value
                            break
                    }

                    deductions.push({
                        type: 'late_arrival',
                        description: `Late ${record.late_minutes} mins on ${record.attendance_date}`,
                        amount: deduction,
                        date: record.attendance_date
                    })
                    totalDeduction += deduction
                }
            }

            // Handle half days
            if (record.status === 'half_day') {
                isPerfectAttendance = false
                const deduction = dailySalary / 2
                deductions.push({
                    type: 'half_day',
                    description: `Half day on ${record.attendance_date}`,
                    amount: deduction,
                    date: record.attendance_date
                })
                totalDeduction += deduction
            }
        }

        return { deductions, totalDeduction, isPerfectAttendance }
    }

    // ==========================================
    // SALARY ADVANCES
    // ==========================================

    async requestAdvance(schoolId: string, staffId: string, amount: number, reason?: string): Promise<SalaryAdvance> {
        const settings = await this.getPayrollSettings(schoolId)
        const structure = await this.getSalaryStructure(staffId, schoolId)

        if (!structure) throw new Error('Salary structure not found')

        // Check max advance limit
        if (settings) {
            const maxAdvance = (structure.base_salary * settings.max_advance_percent) / 100
            if (amount > maxAdvance) {
                throw new Error(`Maximum advance allowed is ${maxAdvance.toFixed(2)} (${settings.max_advance_percent}% of base salary)`)
            }
        }

        // Check for pending advances
        const { data: existing } = await supabase
            .from('salary_advances')
            .select('id')
            .eq('staff_id', staffId)
            .eq('school_id', schoolId)
            .in('status', ['pending', 'approved'])

        if (existing && existing.length > 0) {
            throw new Error('You have a pending or unrecovered advance. Please wait until it is recovered.')
        }

        const { data, error } = await supabase
            .from('salary_advances')
            .insert({
                school_id: schoolId,
                staff_id: staffId,
                amount,
                reason,
                status: 'pending'
            })
            .select()
            .single()

        if (error) throw new Error(`Failed to request advance: ${error.message}`)
        return data
    }

    async processAdvanceRequest(advanceId: string, schoolId: string, action: 'approve' | 'reject', adminId: string, recoveryMonth?: number, recoveryYear?: number): Promise<SalaryAdvance> {
        const updates: any = {
            status: action === 'approve' ? 'approved' : 'rejected',
            approved_by: adminId,
            approved_date: new Date().toISOString()
        }

        if (action === 'approve') {
            const now = new Date()
            let nextMonth = now.getMonth() + 2 // intended: month after next, 1-indexed
            let nextYear = now.getFullYear()
            if (nextMonth > 12) {
                nextMonth -= 12
                nextYear += 1
            }
            updates.recovery_month = recoveryMonth || nextMonth
            updates.recovery_year = recoveryYear || nextYear
        }

        const { data, error } = await supabase
            .from('salary_advances')
            .update(updates)
            .eq('id', advanceId)
            .eq('school_id', schoolId)
            .select()
            .single()

        if (error) throw new Error(`Failed to process advance: ${error.message}`)
        return data
    }

    async getPendingAdvances(schoolId: string): Promise<any[]> {
        const { data, error } = await supabase
            .from('salary_advances')
            .select(`
        *,
        staff!inner(
          id,
          title,
          profile:profiles!staff_profile_id_fkey(first_name, last_name)
        )
      `)
            .eq('school_id', schoolId)
            .eq('status', 'pending')
            .order('request_date', { ascending: true })

        if (error) throw new Error(`Failed to get pending advances: ${error.message}`)
        return data || []
    }

    // ==========================================
    // SALARY GENERATION
    // ==========================================

    async generateMonthlySalary(staffId: string, schoolId: string, month: number, year: number): Promise<SalaryRecord> {
        const settings = await this.getPayrollSettings(schoolId)
        const structure = await this.getSalaryStructure(staffId, schoolId)

        if (!structure) throw new Error('Salary structure not found for staff')

        // Calculate allowances
        const totalAllowances = Object.values(structure.allowances).reduce((sum, val) => sum + val, 0)

        // Calculate fixed deductions
        const fixedDeductions = Object.values(structure.fixed_deductions).reduce((sum, val) => sum + val, 0)

        // Calculate attendance deductions
        const { deductions, totalDeduction, isPerfectAttendance } = await this.calculateAttendanceDeductions(
            staffId, schoolId, month, year
        )

        // Calculate attendance bonus
        let attendanceBonus = 0
        if (settings?.attendance_bonus_enabled && isPerfectAttendance) {
            attendanceBonus = settings.attendance_bonus_amount
        }

        // Monthly one-time bonus
        const monthlyBonus = (settings?.monthly_bonus_enabled && settings.monthly_bonus_amount > 0)
            ? settings.monthly_bonus_amount : 0

        // Monthly one-time deduction
        const monthlyDeduction = (settings?.monthly_deduction_enabled && settings.monthly_deduction_amount > 0)
            ? settings.monthly_deduction_amount : 0

        // Check for advance recovery
        let advanceDeduction = 0
        const { data: advances } = await supabase
            .from('salary_advances')
            .select('*')
            .eq('staff_id', staffId)
            .eq('school_id', schoolId)
            .eq('status', 'approved')
            .eq('recovery_month', month)
            .eq('recovery_year', year)

        if (advances && advances.length > 0) {
            advanceDeduction = advances.reduce((sum: number, adv: any) => sum + adv.amount, 0)
        }

        // Calculate net salary
        const totalDeductions = fixedDeductions + totalDeduction + advanceDeduction + monthlyDeduction
        const netSalary = structure.base_salary + totalAllowances + attendanceBonus + monthlyBonus - totalDeductions

        // An approved or paid month is never rewritten (regenerating reset it to «pending» and
        // replaced its amounts, e.g. the payroll job's retry on the 5th).
        const { data: existingRecord } = await supabase
            .from('salary_records')
            .select('id, status')
            .eq('staff_id', staffId)
            .eq('month', month)
            .eq('year', year)
            .maybeSingle()
        if (existingRecord && ['approved', 'paid'].includes(String(existingRecord.status))) {
            throw new Error(`The ${month}/${year} salary is already ${existingRecord.status}; it is not regenerated`)
        }

        // Create salary record
        const { data: salaryRecord, error } = await supabase
            .from('salary_records')
            .upsert({
                school_id: schoolId,
                staff_id: staffId,
                salary_structure_id: structure.id,
                month,
                year,
                base_salary: structure.base_salary,
                total_allowances: totalAllowances,
                attendance_bonus: attendanceBonus + monthlyBonus,
                total_deductions: totalDeductions,
                advance_deduction: advanceDeduction,
                net_salary: netSalary,
                status: 'pending'
            }, { onConflict: 'staff_id,month,year' })
            .select()
            .single()

        if (error) throw new Error(`Failed to generate salary: ${error.message}`)

        // Store deduction breakdown
        for (const d of deductions) {
            await supabase.from('salary_deduction_items').insert({
                salary_record_id: salaryRecord.id,
                deduction_type: d.type,
                description: d.description,
                amount: d.amount,
                deduction_date: d.date
            })
        }

        // Store allowance breakdown
        for (const [type, amount] of Object.entries(structure.allowances)) {
            await supabase.from('salary_allowance_items').insert({
                salary_record_id: salaryRecord.id,
                allowance_type: type,
                description: type.charAt(0).toUpperCase() + type.slice(1) + ' Allowance',
                amount
            })
        }

        // If attendance bonus, add it
        if (attendanceBonus > 0) {
            await supabase.from('salary_allowance_items').insert({
                salary_record_id: salaryRecord.id,
                allowance_type: 'attendance_bonus',
                description: 'Perfect Attendance Bonus',
                amount: attendanceBonus
            })
        }

        // If monthly bonus, add it
        if (monthlyBonus > 0) {
            await supabase.from('salary_allowance_items').insert({
                salary_record_id: salaryRecord.id,
                allowance_type: 'monthly_bonus',
                description: settings?.monthly_bonus_reason || 'Monthly Bonus',
                amount: monthlyBonus
            })
        }

        // If monthly deduction, add it
        if (monthlyDeduction > 0) {
            await supabase.from('salary_deduction_items').insert({
                salary_record_id: salaryRecord.id,
                deduction_type: 'monthly_deduction',
                description: settings?.monthly_deduction_reason || 'Monthly Deduction',
                amount: monthlyDeduction,
                deduction_date: new Date().toISOString().split('T')[0]
            })
        }

        // Mark advances as recovered
        // NOTE: this is not wrapped in a DB transaction with the salary_records
        // upsert above (no generic transaction helper exists in this codebase).
        // The salary record has already been created successfully at this point,
        // so we deliberately do NOT throw on failure here — that would misleadingly
        // fail an otherwise-successful salary generation. We just log loudly so any
        // orphaned advances (approved but not marked recovered) are visible.
        if (advances && advances.length > 0) {
            const { error: advanceError } = await supabase
                .from('salary_advances')
                .update({ status: 'recovered' })
                .in('id', advances.map((a: any) => a.id))

            if (advanceError) {
                console.error(
                    `Failed to mark advances as recovered for staff ${staffId} (salary record ${salaryRecord.id}):`,
                    advanceError.message
                )
            }
        }

        return salaryRecord
    }

    /**
     * Find approved salary advances whose recovery period (recovery_month/recovery_year)
     * has already passed relative to now, but which are still sitting in 'approved'
     * status (i.e. they should have been recovered by generateMonthlySalary by now
     * but weren't — e.g. because no salary run happened for that staff member/month).
     * This is a detection query only; it does not attempt automated recovery.
     */
    async findOrphanedAdvances(schoolId: string): Promise<any[]> {
        const now = new Date()
        const currentMonth = now.getMonth() + 1
        const currentYear = now.getFullYear()

        const { data, error } = await supabase
            .from('salary_advances')
            .select('*')
            .eq('school_id', schoolId)
            .eq('status', 'approved')
            .not('recovery_month', 'is', null)
            .not('recovery_year', 'is', null)

        if (error) throw new Error(`Failed to find orphaned advances: ${error.message}`)

        return (data || []).filter((adv: any) => {
            if (adv.recovery_year < currentYear) return true
            if (adv.recovery_year === currentYear && adv.recovery_month < currentMonth) return true
            return false
        })
    }

    async generateBulkSalaries(schoolId: string, month: number, year: number, campusId?: string, onlyStaffIds?: Set<string>): Promise<{ success: number; failed: number; errors: string[] }> {
        // Get all staff with salary structures, filtered by campus if provided (and, for the
        // payroll job's catch-up, only the staff who have no record for the month yet)
        const structures = (await this.getAllSalaryStructures(schoolId, campusId))
            .filter((s: any) => !onlyStaffIds || onlyStaffIds.has(s.staff_id))

        let success = 0
        let failed = 0
        const errors: string[] = []

        for (const structure of structures) {
            try {
                // Use the staff's school_id (which is actually the campus_id in multi-campus setup)
                const targetSchoolId = structure.staff.school_id || campusId || schoolId
                await this.generateMonthlySalary(structure.staff_id, targetSchoolId, month, year)
                success++
            } catch (err: any) {
                failed++
                errors.push(`${structure.staff.profile.first_name} ${structure.staff.profile.last_name}: ${err.message}`)
            }
        }

        return { success, failed, errors }
    }

    // ==========================================
    // SALARY RECORDS
    // ==========================================

    async getSalaryRecords(schoolId: string, options: { month?: number; year?: number; status?: string; page?: number; limit?: number; campus_id?: string; staff_id?: string } = {}): Promise<{ data: any[]; total: number }> {
        const { month, year, status, page = 1, limit = 20, campus_id, staff_id } = options
        const offset = (page - 1) * limit

        // In multi-campus setup, use campus_id; otherwise use schoolId
        const targetSchoolId = campus_id || schoolId

        let query = supabase
            .from('salary_records')
            .select(`
        *,
        staff!inner(
          id,
          title,
          department,
          employee_number,
          profile:profiles!staff_profile_id_fkey(first_name, last_name, email, role)
        )
      `, { count: 'exact' })
            .eq('school_id', targetSchoolId)
            .order('created_at', { ascending: false })
            .range(offset, offset + limit - 1)

        if (staff_id) query = query.eq('staff_id', staff_id)
        if (month) query = query.eq('month', month)
        if (year) query = query.eq('year', year)
        if (status) query = query.eq('status', status)

        const { data, error, count } = await query

        if (error) throw new Error(`Failed to get salary records: ${error.message}`)
        return { data: data || [], total: count || 0 }
    }

    async getPaySlip(salaryRecordId: string, schoolId: string): Promise<any> {
        const { data: record, error: recordError } = await supabase
            .from('salary_records')
            .select(`
        *,
        staff!inner(
          id,
          title,
          profile:profiles!staff_profile_id_fkey(first_name, last_name, email)
        )
      `)
            .eq('id', salaryRecordId)
            .eq('school_id', schoolId)
            .single()

        if (recordError) throw new Error(`Failed to get salary record: ${recordError.message}`)

        const { data: allowances } = await supabase
            .from('salary_allowance_items')
            .select('*')
            .eq('salary_record_id', salaryRecordId)

        const { data: deductions } = await supabase
            .from('salary_deduction_items')
            .select('*')
            .eq('salary_record_id', salaryRecordId)
            .order('deduction_date', { ascending: true })

        return {
            ...record,
            allowances_breakdown: allowances || [],
            deductions_breakdown: deductions || []
        }
    }

    async getPaySlipByPeriod(staffId: string, month: number, year: number, schoolId: string): Promise<any> {
        // Look up the salary record by the unique (staff_id, month, year) constraint
        const { data: record, error: recordError } = await supabase
            .from('salary_records')
            .select(`
                *,
                staff!inner(
                  id,
                  title,
                  department,
                  employee_number,
                  payment_type,
                  profile:profiles!staff_profile_id_fkey(first_name, last_name, email, role)
                )
            `)
            .eq('staff_id', staffId)
            .eq('month', month)
            .eq('year', year)
            .eq('school_id', schoolId)
            .single()

        if (recordError || !record) {
            throw Object.assign(new Error('No salary record found for this period'), { statusCode: 404 })
        }

        const salaryRecordId = record.id

        const { data: allowances } = await supabase
            .from('salary_allowance_items')
            .select('*')
            .eq('salary_record_id', salaryRecordId)

        const { data: deductions } = await supabase
            .from('salary_deduction_items')
            .select('*')
            .eq('salary_record_id', salaryRecordId)
            .order('deduction_date', { ascending: true })

        // Fetch individual performance log items for this month
        const monthStart = `${year}-${String(month).padStart(2, '0')}-01`
        const monthEnd = new Date(year, month, 0).toISOString().split('T')[0] // last day of month
        const { data: perfLogs } = await supabase
            .from('staff_performance_log')
            .select(`
                id, notes, custom_points, custom_fine, status,
                action:performance_actions_lookup!action_id(
                    action_name_en, action_name_ar, action_type, default_points, default_fine
                ),
                created_at
            `)
            .eq('staff_id', staffId)
            .eq('school_id', schoolId)
            .eq('status', 'active')
            .gte('created_at', monthStart)
            .lte('created_at', monthEnd + 'T23:59:59Z')
            .order('created_at', { ascending: true })

        // Fetch teacher-hour commissions for the month (for hourly-rate staff)
        let commissionsBreakdown: any[] = []
        if (record.staff?.payment_type === 'hourly') {
            const { data: hours } = await supabase
                .from('staff_salary_records')
                .select('id')
                .eq('staff_id', staffId)
                .limit(1)
            // Query accounting teacher-hours for the month
            const { data: teacherHours } = await supabase
                .from('teacher_hour_logs')
                .select('hours_worked, hourly_rate, notes, session_date')
                .eq('staff_id', staffId)
                .eq('school_id', schoolId)
                .gte('session_date', monthStart)
                .lte('session_date', monthEnd)
                .order('session_date', { ascending: true })
            if (teacherHours && teacherHours.length > 0) {
                commissionsBreakdown = teacherHours.map((h: any) => ({
                    description: h.notes || 'Teaching Hours',
                    hours: h.hours_worked,
                    rate: h.hourly_rate,
                    amount: (h.hours_worked || 0) * (h.hourly_rate || 0),
                    date: h.session_date,
                }))
            }
        }

        return {
            ...record,
            allowances_breakdown: allowances || [],
            deductions_breakdown: deductions || [],
            performance_log_items: (perfLogs || []).map((p: any) => ({
                id: p.id,
                action_name: p.action?.action_name_en || 'Performance Action',
                action_name_ar: p.action?.action_name_ar || '',
                action_type: p.action?.action_type || 'violation_demerit',
                fine: p.custom_fine ?? p.action?.default_fine ?? 0,
                points: p.custom_points ?? p.action?.default_points ?? 0,
                notes: p.notes,
                date: p.created_at,
            })),
            commissions_breakdown: commissionsBreakdown,
        }
    }

    async approveSalary(salaryRecordId: string, schoolId: string): Promise<SalaryRecord> {
        const { data, error } = await supabase
            .from('salary_records')
            .update({ status: 'approved' })
            .eq('id', salaryRecordId)
            .eq('school_id', schoolId)
            .select()
            .single()

        if (error) throw new Error(`Failed to approve salary: ${error.message}`)
        return data
    }

    async markSalaryPaid(salaryRecordId: string, schoolId: string, paymentMethod?: string, paymentReference?: string): Promise<SalaryRecord> {
        const { data, error } = await supabase
            .from('salary_records')
            .update({
                status: 'paid',
                payment_date: new Date().toISOString(),
                payment_method: paymentMethod,
                payment_reference: paymentReference
            })
            .eq('id', salaryRecordId)
            .eq('school_id', schoolId)
            .select()
            .single()

        if (error) throw new Error(`Failed to mark salary paid: ${error.message}`)
        return data
    }

    // ==========================================
    // DASHBOARD STATS
    // ==========================================

    // ==========================================
    // SALARY POLICY GROUPS
    // ==========================================

    async getPolicyGroups(schoolId: string, campusId?: string | null): Promise<any[]> {
        let query = supabase
            .from('salary_policy_groups')
            .select('*')
            .eq('school_id', schoolId)
            .order('created_at', { ascending: true })

        if (campusId) {
            query = query.eq('campus_id', campusId)
        }

        const { data, error } = await query
        if (error) throw new Error(`Failed to get policy groups: ${error.message}`)
        return data || []
    }

    async getPolicyGroupWithTeachers(policyGroupId: string): Promise<any> {
        const { data: group, error } = await supabase
            .from('salary_policy_groups')
            .select('*')
            .eq('id', policyGroupId)
            .single()

        if (error) throw new Error(`Policy group not found: ${error.message}`)

        const { data: assignments } = await supabase
            .from('staff_salary_policy_assignments')
            .select(`
                staff_id,
                assigned_at,
                staff!inner(
                    id, employee_number, title,
                    profile:profiles!staff_profile_id_fkey(first_name, last_name, email, profile_photo_url)
                )
            `)
            .eq('policy_group_id', policyGroupId)

        return { ...group, assigned_teachers: assignments || [] }
    }

    async createPolicyGroup(schoolId: string, data: any): Promise<any> {
        const { data: group, error } = await supabase
            .from('salary_policy_groups')
            .insert({ ...data, school_id: schoolId, updated_at: new Date().toISOString() })
            .select()
            .single()

        if (error) throw new Error(`Failed to create policy group: ${error.message}`)
        return group
    }

    async updatePolicyGroup(groupId: string, schoolId: string, data: any): Promise<any> {
        const { data: group, error } = await supabase
            .from('salary_policy_groups')
            .update({ ...data, updated_at: new Date().toISOString() })
            .eq('id', groupId)
            .eq('school_id', schoolId)
            .select()
            .single()

        if (error) throw new Error(`Failed to update policy group: ${error.message}`)
        return group
    }

    async deletePolicyGroup(groupId: string, schoolId: string): Promise<void> {
        const { error } = await supabase
            .from('salary_policy_groups')
            .delete()
            .eq('id', groupId)
            .eq('school_id', schoolId)

        if (error) throw new Error(`Failed to delete policy group: ${error.message}`)
    }

    async assignTeachersToPolicy(policyGroupId: string, schoolId: string, staffIds: string[]): Promise<void> {
        if (!staffIds.length) return

        const rows = staffIds.map(staffId => ({
            staff_id: staffId,
            policy_group_id: policyGroupId,
            school_id: schoolId,
            assigned_at: new Date().toISOString()
        }))

        // upsert so re-assigning a teacher moves them from old policy automatically
        const { error } = await supabase
            .from('staff_salary_policy_assignments')
            .upsert(rows, { onConflict: 'staff_id' })

        if (error) throw new Error(`Failed to assign teachers: ${error.message}`)
    }

    async removeTeacherFromPolicy(staffId: string, policyGroupId: string): Promise<void> {
        const { error } = await supabase
            .from('staff_salary_policy_assignments')
            .delete()
            .eq('staff_id', staffId)
            .eq('policy_group_id', policyGroupId)

        if (error) throw new Error(`Failed to remove teacher from policy: ${error.message}`)
    }

    async getTeachersWithPolicyInfo(schoolId: string, campusId?: string | null): Promise<any[]> {
        // Returns all staff with their policy assignment (if any)
        let staffQuery = supabase
            .from('staff')
            .select(`
                id, employee_number, title, school_id,
                profile:profiles!staff_profile_id_fkey(first_name, last_name, email, profile_photo_url)
            `)
            .eq('is_active', true)

        if (campusId) {
            staffQuery = staffQuery.eq('school_id', campusId)
        } else {
            staffQuery = staffQuery.eq('school_id', schoolId)
        }

        const { data: staffList, error: staffError } = await staffQuery
        if (staffError) throw new Error(`Failed to get staff: ${staffError.message}`)

        const { data: assignments } = await supabase
            .from('staff_salary_policy_assignments')
            .select('staff_id, policy_group_id, salary_policy_groups(name)')
            .eq('school_id', schoolId)

        const assignmentMap: Record<string, { policy_group_id: string; policy_name: string }> = {}
        for (const a of assignments || []) {
            assignmentMap[a.staff_id] = {
                policy_group_id: a.policy_group_id,
                policy_name: (a.salary_policy_groups as any)?.name || ''
            }
        }

        return (staffList || []).map((s: any) => ({
            ...s,
            assigned_policy: assignmentMap[s.id] || null
        }))
    }

    async getSalaryDashboardStats(schoolId: string, month?: number, year?: number): Promise<any> {
        const currentMonth = month || new Date().getMonth() + 1
        const currentYear = year || new Date().getFullYear()

        const { data, error } = await supabase
            .from('salary_records')
            .select('status, net_salary')
            .eq('school_id', schoolId)
            .eq('month', currentMonth)
            .eq('year', currentYear)

        if (error) throw new Error(`Failed to get salary stats: ${error.message}`)

        const stats = {
            total_payroll: 0,
            total_paid: 0,
            total_pending: 0,
            counts: {
                pending: 0,
                approved: 0,
                paid: 0
            }
        }

        data?.forEach((record: any) => {
            stats.total_payroll += record.net_salary
            stats.counts[record.status as keyof typeof stats.counts]++

            if (record.status === 'paid') {
                stats.total_paid += record.net_salary
            } else {
                stats.total_pending += record.net_salary
            }
        })

        return stats
    }
}

export const salaryService = new SalaryService()
