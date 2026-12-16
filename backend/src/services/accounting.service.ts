import { createClient } from '@supabase/supabase-js'
import { retryingFetch } from '../config/supabase'
import { roundMoney } from '../utils/money'

/** Every row of a paged read (PostgREST stops at 1,000 rows); errors are raised. */
async function readPages<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>): Promise<T[]> {
    const out: T[] = []
    for (let from = 0; ; from += 1000) {
        const { data, error } = await page(from, from + 999)
        if (error) throw error
        out.push(...(data || []))
        if (!data || data.length < 1000) return out
    }
}

/** Start of a calendar day in Libya (UTC+2, no daylight saving) as an ISO timestamp. */
export const dayStartTripoli = (day: string) => `${day.slice(0, 10)}T00:00:00+02:00`
export const nextDay = (day: string) => {
    const d = new Date(`${day.slice(0, 10)}T12:00:00Z`)
    d.setUTCDate(d.getUTCDate() + 1)
    return d.toISOString().slice(0, 10)
}

// Initialize Supabase client with service role to bypass RLS
const supabaseUrl = process.env.SUPABASE_URL!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const supabase = createClient(supabaseUrl, supabaseServiceKey, { global: { fetch: retryingFetch } })

// ==========================================
// TYPES
// ==========================================

export interface AccountingCategory {
    id: string
    campus_id: string
    name: string
    category_type: 'incomes' | 'expenses' | 'common'
    description?: string
    display_order: number
    is_active: boolean
    created_at: string
    updated_at: string
}

export interface AccountingIncome {
    id: string
    campus_id: string
    academic_year: string
    title: string
    category_id?: string
    amount: number
    income_date: string
    comments?: string
    file_attached?: string
    payment_method?: string
    created_by?: string
    created_at: string
    updated_at: string
    category?: AccountingCategory
}

export interface AccountingPayment {
    id: string
    campus_id: string
    academic_year: string
    staff_id?: string
    title: string
    category_id?: string
    amount: number
    payment_date: string
    comments?: string
    file_attached?: string
    receipt_number?: string
    payment_method?: string
    created_by?: string
    created_at: string
    updated_at: string
    category?: AccountingCategory
    staff?: {
        id: string
        profiles: {
            first_name: string
            last_name: string
        }
    }
}

export interface AccountingTotals {
    total_incomes: number
    total_student_payments: number
    total_expenses: number
    total_staff_payments: number
    balance: number
    general_balance: number
}

export interface CreateCategoryDTO {
    campus_id: string
    name: string
    category_type: 'incomes' | 'expenses' | 'common'
    description?: string
    display_order?: number
}

export interface CreateIncomeDTO {
    campus_id: string
    academic_year: string
    title: string
    category_id?: string
    amount: number
    income_date: string
    comments?: string
    file_attached?: string
    payment_method?: string
    created_by?: string
}

export interface CreateExpenseDTO {
    campus_id: string
    academic_year: string
    title: string
    category_id?: string
    amount: number
    payment_date: string
    comments?: string
    file_attached?: string
    receipt_number?: string
    payment_method?: string
    created_by?: string
}

export interface CreateStaffPaymentDTO extends CreateExpenseDTO {
    staff_id: string
}

// Salary interfaces
export interface AccountingSalary {
    id: string
    campus_id: string
    academic_year: string
    staff_id: string
    title: string
    amount: number
    assigned_date: string
    due_date?: string
    comments?: string
    file_attached?: string
    created_by?: string
    created_at?: string
    updated_at?: string
    staff?: {
        profiles: {
            first_name: string
            last_name: string
        }
    }
}

export interface CreateSalaryDTO {
    campus_id: string
    academic_year: string
    staff_id: string
    title: string
    amount: number
    assigned_date: string
    due_date?: string
    comments?: string
    file_attached?: string
    created_by?: string
}

// ==========================================
// SERVICE
// ==========================================

class AccountingService {
    // ==========================================
    // CATEGORIES
    // ==========================================

    async getCategories(
        campusId: string,
        type?: 'incomes' | 'expenses' | 'common',
        activeOnly: boolean = true
    ): Promise<AccountingCategory[]> {
        let query = supabase
            .from('accounting_categories')
            .select('*')
            .eq('campus_id', campusId)
            .order('display_order', { ascending: true })
            .order('name', { ascending: true })

        if (type) {
            // For incomes page: show 'incomes' and 'common'
            // For expenses page: show 'expenses' and 'common'
            if (type === 'incomes') {
                query = query.in('category_type', ['incomes', 'common'])
            } else if (type === 'expenses') {
                query = query.in('category_type', ['expenses', 'common'])
            } else {
                query = query.eq('category_type', type)
            }
        }

        if (activeOnly) {
            query = query.eq('is_active', true)
        }

        const { data, error } = await query

        if (error) throw error
        return data || []
    }

    async createCategory(dto: CreateCategoryDTO): Promise<AccountingCategory> {
        const { data, error } = await supabase
            .from('accounting_categories')
            .insert({
                campus_id: dto.campus_id,
                name: dto.name,
                category_type: dto.category_type,
                description: dto.description,
                display_order: dto.display_order || 0
            })
            .select()
            .single()

        if (error) throw error
        return data
    }

    async updateCategory(
        id: string,
        campusId: string,
        updates: Partial<AccountingCategory>
    ): Promise<AccountingCategory> {
        const { data, error } = await supabase
            .from('accounting_categories')
            .update({
                name: updates.name,
                category_type: updates.category_type,
                description: updates.description,
                display_order: updates.display_order,
                is_active: updates.is_active
            })
            .eq('id', id)
            .eq('campus_id', campusId)
            .select()
            .single()

        if (error) throw error
        return data
    }

    async deleteCategory(id: string, campusId: string): Promise<void> {
        const [{ count: incomeCount }, { count: paymentCount }] = await Promise.all([
            supabase.from('accounting_incomes').select('id', { count: 'exact', head: true }).eq('category_id', id).eq('campus_id', campusId),
            supabase.from('accounting_payments').select('id', { count: 'exact', head: true }).eq('category_id', id).eq('campus_id', campusId)
        ])

        if ((incomeCount || 0) > 0 || (paymentCount || 0) > 0) {
            throw new Error('Cannot delete category: it is still referenced by existing income/expense records. Deactivate it instead.')
        }

        const { error } = await supabase
            .from('accounting_categories')
            .delete()
            .eq('id', id)
            .eq('campus_id', campusId)

        if (error) throw error
    }

    // ==========================================
    // INCOMES
    // ==========================================

    async getIncomes(
        campusId: string,
        academicYear: string,
        startDate?: string,
        endDate?: string
    ): Promise<AccountingIncome[]> {
        let query = supabase
            .from('accounting_incomes')
            .select(`
                *,
                category:accounting_categories(id, name, category_type)
            `)
            .eq('campus_id', campusId)
            .eq('academic_year', academicYear)
            .order('income_date', { ascending: false })

        if (startDate) {
            query = query.gte('income_date', startDate)
        }
        if (endDate) {
            query = query.lte('income_date', endDate)
        }

        const { data, error } = await query

        if (error) throw error
        return data || []
    }

    async createIncome(dto: CreateIncomeDTO): Promise<AccountingIncome> {
        const { data, error } = await supabase
            .from('accounting_incomes')
            .insert({
                campus_id: dto.campus_id,
                academic_year: dto.academic_year,
                title: dto.title,
                category_id: dto.category_id || null,
                amount: dto.amount,
                income_date: dto.income_date,
                comments: dto.comments,
                file_attached: dto.file_attached,
                payment_method: dto.payment_method || 'cash',
                created_by: dto.created_by
            })
            .select(`
                *,
                category:accounting_categories(id, name, category_type)
            `)
            .single()

        if (error) throw error
        return data
    }

    async updateIncome(
        id: string,
        campusId: string,
        updates: Partial<AccountingIncome>
    ): Promise<AccountingIncome> {
        const { data, error } = await supabase
            .from('accounting_incomes')
            .update({
                title: updates.title,
                category_id: updates.category_id,
                amount: updates.amount,
                income_date: updates.income_date,
                comments: updates.comments,
                file_attached: updates.file_attached,
                payment_method: updates.payment_method
            })
            .eq('id', id)
            .eq('campus_id', campusId)
            .select(`
                *,
                category:accounting_categories(id, name, category_type)
            `)
            .single()

        if (error) throw error
        return data
    }

    async deleteIncome(id: string, campusId: string): Promise<void> {
        // Get the file path before deleting
        const { data: income } = await supabase
            .from('accounting_incomes')
            .select('file_attached')
            .eq('id', id)
            .eq('campus_id', campusId)
            .single()

        // Delete the record
        const { error } = await supabase
            .from('accounting_incomes')
            .delete()
            .eq('id', id)
            .eq('campus_id', campusId)

        if (error) throw error

        // TODO: Delete the file from storage if exists
        // if (income?.file_attached) { ... }
    }

    // ==========================================
    // EXPENSES (General - staff_id IS NULL)
    // ==========================================

    async getExpenses(
        campusId: string,
        academicYear: string,
        startDate?: string,
        endDate?: string
    ): Promise<AccountingPayment[]> {
        let query = supabase
            .from('accounting_payments')
            .select(`
                *,
                category:accounting_categories(id, name, category_type)
            `)
            .eq('campus_id', campusId)
            .eq('academic_year', academicYear)
            .is('staff_id', null) // CRITICAL: Only get general expenses
            .order('payment_date', { ascending: false })

        if (startDate) {
            query = query.gte('payment_date', startDate)
        }
        if (endDate) {
            query = query.lte('payment_date', endDate)
        }

        const { data, error } = await query

        if (error) throw error
        return data || []
    }

    async createExpense(dto: CreateExpenseDTO): Promise<AccountingPayment> {
        const { data, error } = await supabase
            .from('accounting_payments')
            .insert({
                campus_id: dto.campus_id,
                academic_year: dto.academic_year,
                staff_id: null, // General expense
                title: dto.title,
                category_id: dto.category_id || null,
                amount: dto.amount,
                payment_date: dto.payment_date,
                comments: dto.comments,
                file_attached: dto.file_attached,
                payment_method: dto.payment_method || 'cash',
                created_by: dto.created_by
            })
            .select(`
                *,
                category:accounting_categories(id, name, category_type)
            `)
            .single()

        if (error) throw error
        return data
    }

    async updateExpense(
        id: string,
        campusId: string,
        updates: Partial<AccountingPayment>
    ): Promise<AccountingPayment> {
        const { data, error } = await supabase
            .from('accounting_payments')
            .update({
                title: updates.title,
                category_id: updates.category_id,
                amount: updates.amount,
                payment_date: updates.payment_date,
                comments: updates.comments,
                file_attached: updates.file_attached,
                payment_method: updates.payment_method
            })
            .eq('id', id)
            .eq('campus_id', campusId)
            .is('staff_id', null) // Ensure we're updating a general expense
            .select(`
                *,
                category:accounting_categories(id, name, category_type)
            `)
            .single()

        if (error) throw error
        return data
    }

    async deleteExpense(id: string, campusId: string): Promise<void> {
        // Get the file path before deleting
        const { data: expense } = await supabase
            .from('accounting_payments')
            .select('file_attached')
            .eq('id', id)
            .eq('campus_id', campusId)
            .is('staff_id', null)
            .single()

        // Delete the record
        const { error } = await supabase
            .from('accounting_payments')
            .delete()
            .eq('id', id)
            .eq('campus_id', campusId)
            .is('staff_id', null) // Ensure we're deleting a general expense

        if (error) throw error

        // TODO: Delete the file from storage if exists
    }

    // ==========================================
    // STAFF PAYMENTS
    // ==========================================

    async getStaffPayments(
        campusId: string,
        academicYear: string,
        startDate?: string,
        endDate?: string
    ): Promise<AccountingPayment[]> {
        let query = supabase
            .from('accounting_payments')
            .select(`
                *,
                category:accounting_categories(id, name, category_type),
                staff:staff(id, profiles:profiles!staff_profile_id_fkey(first_name, last_name))
            `)
            .eq('campus_id', campusId)
            .eq('academic_year', academicYear)
            .not('staff_id', 'is', null) // Only get staff payments
            .order('payment_date', { ascending: false })

        if (startDate) {
            query = query.gte('payment_date', startDate)
        }
        if (endDate) {
            query = query.lte('payment_date', endDate)
        }

        const { data, error } = await query

        if (error) throw error
        return data || []
    }

    async getStaffPaymentsByStaff(
        campusId: string,
        staffId: string,
        academicYear?: string
    ): Promise<AccountingPayment[]> {
        let query = supabase
            .from('accounting_payments')
            .select(`
                *,
                category:accounting_categories(id, name, category_type)
            `)
            .eq('campus_id', campusId)
            .eq('staff_id', staffId)
            .order('payment_date', { ascending: false })

        if (academicYear) {
            query = query.eq('academic_year', academicYear)
        }

        const { data, error } = await query

        if (error) throw error
        return data || []
    }

    async createStaffPayment(dto: CreateStaffPaymentDTO): Promise<AccountingPayment> {
        const receipt = dto.receipt_number || `RP-${crypto.randomUUID().split('-')[0]}`
        const { data, error } = await supabase
            .from('accounting_payments')
            .insert({
                campus_id: dto.campus_id,
                academic_year: dto.academic_year,
                staff_id: dto.staff_id,
                title: dto.title,
                category_id: dto.category_id || null,
                amount: dto.amount,
                payment_date: dto.payment_date,
                comments: dto.comments,
                file_attached: dto.file_attached,
                receipt_number: receipt,
                payment_method: dto.payment_method || 'cash',
                created_by: dto.created_by
            })
            .select(`
                *,
                category:accounting_categories(id, name, category_type),
                staff:staff(id, profiles:profiles!staff_profile_id_fkey(first_name, last_name))
            `)
            .single()

        if (error) throw error
        return data
    }

    async updateStaffPayment(
        id: string,
        campusId: string,
        updates: Partial<AccountingPayment>
    ): Promise<AccountingPayment> {
        const { data, error } = await supabase
            .from('accounting_payments')
            .update({
                title: updates.title,
                category_id: updates.category_id,
                amount: updates.amount,
                payment_date: updates.payment_date,
                comments: updates.comments,
                file_attached: updates.file_attached,
                receipt_number: updates.receipt_number,
                payment_method: updates.payment_method
            })
            .eq('id', id)
            .eq('campus_id', campusId)
            .not('staff_id', 'is', null) // Ensure we're updating a staff payment
            .select(`
                *,
                category:accounting_categories(id, name, category_type),
                staff:staff(id, profiles:profiles!staff_profile_id_fkey(first_name, last_name))
            `)
            .single()

        if (error) throw error
        return data
    }

    async deleteStaffPayment(id: string, campusId: string): Promise<void> {
        const { error } = await supabase
            .from('accounting_payments')
            .delete()
            .eq('id', id)
            .eq('campus_id', campusId)
            .not('staff_id', 'is', null) // Ensure we're deleting a staff payment

        if (error) throw error
    }

    // ==========================================
    // TOTALS / REPORTS
    // ==========================================

    /**
     * Totals of a campus and academic year, optionally between two calendar days (finance test
     * report, issue 5). Computed here rather than by the old RPC, which compared payment
     * timestamps with "≤ day" and so left out everything paid (and refunded) on the last day:
     * - student payments are net (refunds are negative rows) and matched by Libya calendar day;
     * - payee (supplier) payments count as expenses (they were left out, issue 26).
     */
    async getTotals(
        campusId: string,
        academicYear: string,
        startDate?: string,
        endDate?: string
    ): Promise<AccountingTotals> {
        const sum = (rows: { amount: unknown }[]) => roundMoney(rows.reduce((t, r) => t + Number(r.amount || 0), 0))
        const between = <Q extends { gte: any; lte: any }>(q: Q, col: string): Q => {
            let out: any = q
            if (startDate) out = out.gte(col, startDate)
            if (endDate) out = out.lte(col, endDate)
            return out
        }
        const [incomes, expenses, staffPayments, studentPayments, payeePayments] = await Promise.all([
            readPages<any>((from, to) => between(supabase.from('accounting_incomes').select('id, amount').eq('campus_id', campusId).eq('academic_year', academicYear), 'income_date').order('id').range(from, to)),
            readPages<any>((from, to) => between(supabase.from('accounting_payments').select('id, amount').eq('campus_id', campusId).eq('academic_year', academicYear).is('staff_id', null), 'payment_date').order('id').range(from, to)),
            readPages<any>((from, to) => between(supabase.from('accounting_payments').select('id, amount').eq('campus_id', campusId).eq('academic_year', academicYear).not('staff_id', 'is', null), 'payment_date').order('id').range(from, to)),
            this.studentPayments(campusId, academicYear, startDate, endDate),
            this.payeePaymentsFor(campusId, academicYear, startDate, endDate),
        ])
        const totalIncomes = sum(incomes)
        const totalExpenses = roundMoney(sum(expenses) + sum(payeePayments))
        const totalStaffPayments = sum(staffPayments)
        const totalStudentPayments = sum(studentPayments)

        return {
            total_incomes: totalIncomes,
            total_student_payments: totalStudentPayments,
            total_expenses: totalExpenses,
            total_staff_payments: totalStaffPayments,
            balance: roundMoney(totalIncomes + totalStudentPayments - totalExpenses),
            general_balance: roundMoney(totalIncomes + totalStudentPayments - (totalExpenses + totalStaffPayments)),
        }
    }

    /**
     * Student fee payments of a campus and academic year (refunds as negative rows), with the
     * student's name, between two Libya calendar days. Joined through the parent fee
     * (fee_payments.school_id can drift from it historically).
     */
    async studentPayments(campusId: string, academicYear: string, startDate?: string, endDate?: string): Promise<any[]> {
        return readPages<any>((from, to) => {
            let q = supabase
                .from('fee_payments')
                .select(`
                    id, amount, payment_date, payment_method, receipt_number, manual_receipt_number, refund_of, comment,
                    student_fees!inner(school_id, academic_year, students(student_number, profiles(first_name, last_name)))
                `)
                .eq('student_fees.school_id', campusId)
                .eq('student_fees.academic_year', academicYear)
            if (startDate) q = q.gte('payment_date', dayStartTripoli(startDate))
            if (endDate) q = q.lt('payment_date', dayStartTripoli(nextDay(endDate)))
            return q.order('payment_date').order('id').range(from, to)
        })
    }

    /** Payee (supplier) payments of the campus in the academic year (or with no year, by date). */
    async payeePaymentsFor(campusId: string, academicYear: string, startDate?: string, endDate?: string): Promise<any[]> {
        const { data: years } = await supabase.from('academic_years').select('id').eq('name', academicYear)
        const yearIds = (years || []).map((y: any) => y.id)
        return readPages<any>((from, to) => {
            let q = supabase
                .from('payee_payments')
                .select('id, amount, payment_date, description, reference_number, payment_method, payee_id, academic_year_id, payees(name)')
                .eq('school_id', campusId)
            q = yearIds.length ? q.or(`academic_year_id.in.(${yearIds.join(',')}),academic_year_id.is.null`) : q.is('academic_year_id', null)
            if (startDate) q = q.gte('payment_date', startDate)
            if (endDate) q = q.lte('payment_date', endDate)
            return q.order('payment_date').order('id').range(from, to)
        })
    }

    /**
     * Minimum-viable P&L-shaped report: sums incomes and expenses (general + staff)
     * by category for a date range. Not a full P&L/balance-sheet statement — see the
     * financial-systems audit's completeness gaps for that larger, separate scope.
     */
    async getCategoryRollup(
        campusId: string,
        academicYear: string,
        startDate?: string,
        endDate?: string
    ): Promise<{ incomes: any[]; expenses: any[] }> {
        let incomesQuery = supabase
            .from('accounting_incomes')
            .select('amount, category:accounting_categories(id, name)')
            .eq('campus_id', campusId)
            .eq('academic_year', academicYear)
        if (startDate) incomesQuery = incomesQuery.gte('income_date', startDate)
        if (endDate) incomesQuery = incomesQuery.lte('income_date', endDate)

        let expensesQuery = supabase
            .from('accounting_payments')
            .select('amount, category:accounting_categories(id, name)')
            .eq('campus_id', campusId)
            .eq('academic_year', academicYear)
        if (startDate) expensesQuery = expensesQuery.gte('payment_date', startDate)
        if (endDate) expensesQuery = expensesQuery.lte('payment_date', endDate)

        const [{ data: incomeRows }, { data: expenseRows }] = await Promise.all([incomesQuery, expensesQuery])

        const rollUp = (rows: any[] | null) => {
            // No category → null: the web shows a translated "Uncategorized" (it showed the English literal).
            const byCategory = new Map<string, { category_id: string | null; category_name: string | null; total: number }>()
            for (const row of rows || []) {
                const categoryId = row.category?.id ?? null
                const key = categoryId || 'uncategorized'
                const existing = byCategory.get(key)
                if (existing) {
                    existing.total += Number(row.amount)
                } else {
                    byCategory.set(key, {
                        category_id: categoryId,
                        category_name: row.category?.name || null,
                        total: Number(row.amount)
                    })
                }
            }
            return Array.from(byCategory.values()).map(c => ({ ...c, total: roundMoney(c.total) }))
        }

        return {
            incomes: rollUp(incomeRows),
            expenses: rollUp(expenseRows)
        }
    }

    async getDailyTransactions(
        campusId: string,
        academicYear: string,
        startDate: string | undefined,
        endDate: string | undefined
    ): Promise<{ incomes: AccountingIncome[]; expenses: AccountingPayment[]; staffPayments: AccountingPayment[]; studentPayments: any[]; payeePayments: any[] }> {
        // Student payments and payee payments of the day are listed too (they were missing, so
        // the day's cash could not be reconciled, issues 5 and 26).
        const [incomes, expenses, staffPayments, studentRows, payeePayments] = await Promise.all([
            this.getIncomes(campusId, academicYear, startDate, endDate),
            this.getExpenses(campusId, academicYear, startDate, endDate),
            this.getStaffPayments(campusId, academicYear, startDate, endDate),
            this.studentPayments(campusId, academicYear, startDate, endDate),
            this.payeePaymentsFor(campusId, academicYear, startDate, endDate),
        ])
        const studentPayments = studentRows.map(({ student_fees: sf, ...p }: any) => {
            const st = Array.isArray(sf?.students) ? sf.students[0] : sf?.students
            const pr = Array.isArray(st?.profiles) ? st.profiles[0] : st?.profiles
            return { ...p, student_number: st?.student_number ?? null, student_name: [pr?.first_name, pr?.last_name].filter(Boolean).join(' ') }
        })

        return { incomes, expenses, staffPayments, studentPayments, payeePayments }
    }

    async getStaffBalances(
        campusId: string,
        academicYear: string
    ): Promise<Array<{ staff_id: string; staff_name: string; total_payments: number }>> {
        const { data, error } = await supabase
            .from('accounting_payments')
            .select(`
                staff_id,
                amount,
                staff:staff(profiles:profiles!staff_profile_id_fkey(first_name, last_name))
            `)
            .eq('campus_id', campusId)
            .eq('academic_year', academicYear)
            .not('staff_id', 'is', null)

        if (error) throw error

        // Group by staff and calculate totals
        const staffMap = new Map<string, { name: string; total: number }>()

        for (const payment of data || []) {
            if (payment.staff_id) {
                const existing = staffMap.get(payment.staff_id) || {
                    // @ts-ignore
                    name: `${payment.staff?.profiles?.first_name || ''} ${payment.staff?.profiles?.last_name || ''}`.trim(),
                    total: 0
                }
                existing.total += Number(payment.amount)
                staffMap.set(payment.staff_id, existing)
            }
        }

        return Array.from(staffMap.entries()).map(([staff_id, { name, total }]) => ({
            staff_id,
            staff_name: name || 'Unknown',
            total_payments: total
        }))
    }

    // ==========================================
    // SALARIES
    // ==========================================

    async getSalaries(
        campusId: string,
        academicYear: string
    ): Promise<AccountingSalary[]> {
        const { data, error } = await supabase
            .from('accounting_salaries')
            .select(`
                *,
                staff:staff(profiles:profiles!staff_profile_id_fkey(first_name, last_name))
            `)
            .eq('campus_id', campusId)
            .eq('academic_year', academicYear)
            .order('assigned_date', { ascending: false })

        if (error) throw error
        return data || []
    }

    async getSalariesByStaff(
        campusId: string,
        staffId: string,
        academicYear?: string
    ): Promise<AccountingSalary[]> {
        let query = supabase
            .from('accounting_salaries')
            .select('*')
            .eq('campus_id', campusId)
            .eq('staff_id', staffId)
            .order('assigned_date', { ascending: false })

        if (academicYear) {
            query = query.eq('academic_year', academicYear)
        }

        const { data, error } = await query

        if (error) throw error
        return data || []
    }

    async createSalary(dto: CreateSalaryDTO): Promise<AccountingSalary> {
        const { data, error } = await supabase
            .from('accounting_salaries')
            .insert({
                campus_id: dto.campus_id,
                academic_year: dto.academic_year,
                staff_id: dto.staff_id,
                title: dto.title,
                amount: dto.amount,
                assigned_date: dto.assigned_date,
                due_date: dto.due_date || null,
                comments: dto.comments,
                file_attached: dto.file_attached,
                created_by: dto.created_by
            })
            .select('*')
            .single()

        if (error) throw error
        return data
    }

    async updateSalary(
        id: string,
        campusId: string,
        updates: Partial<AccountingSalary>
    ): Promise<AccountingSalary> {
        const { data, error } = await supabase
            .from('accounting_salaries')
            .update({
                title: updates.title,
                amount: updates.amount,
                assigned_date: updates.assigned_date,
                due_date: updates.due_date,
                comments: updates.comments,
                file_attached: updates.file_attached
            })
            .eq('id', id)
            .eq('campus_id', campusId)
            .select('*')
            .single()

        if (error) throw error
        return data
    }

    async deleteSalary(id: string, campusId: string): Promise<void> {
        const { error } = await supabase
            .from('accounting_salaries')
            .delete()
            .eq('id', id)
            .eq('campus_id', campusId)

        if (error) throw error
    }

    async getStaffSalaryTotals(
        campusId: string,
        staffId: string,
        academicYear: string
    ): Promise<{ totalSalaries: number; totalPayments: number; balance: number }> {
        // Get total salaries assigned
        const { data: salaries, error: salaryError } = await supabase
            .from('accounting_salaries')
            .select('amount')
            .eq('campus_id', campusId)
            .eq('staff_id', staffId)
            .eq('academic_year', academicYear)

        if (salaryError) throw salaryError

        // Get total payments made
        const { data: payments, error: paymentError } = await supabase
            .from('accounting_payments')
            .select('amount')
            .eq('campus_id', campusId)
            .eq('staff_id', staffId)
            .eq('academic_year', academicYear)

        if (paymentError) throw paymentError

        const totalSalaries = (salaries || []).reduce((sum, s) => sum + Number(s.amount), 0)
        const totalPayments = (payments || []).reduce((sum, p) => sum + Number(p.amount), 0)

        return {
            totalSalaries,
            totalPayments,
            balance: totalSalaries - totalPayments
        }
    }

    // ==========================================
    // TEACHER HOURS
    // ==========================================

    /**
     * Teachers of the campus for the hours page: every active teacher, hourly-paid first (only the
     * 5 hourly-paid ones were listed, issue 12). `hourlyOnly` keeps the previous list.
     */
    async getTeachersWithHours(campusId: string, hourlyOnly = false): Promise<any[]> {
        let query = supabase
            .from('staff')
            .select(`
                id,
                employee_number,
                payment_type,
                profile:profiles!staff_profile_id_fkey(first_name, father_name, last_name)
            `)
            .eq('school_id', campusId)
            .eq('role', 'teacher')
            .eq('is_active', true)
            .order('employee_number', { ascending: true })
        if (hourlyOnly) query = query.eq('payment_type', 'hourly')

        const { data, error } = await query
        if (error) {
            console.error('Error getting teachers list:', error)
            throw error
        }
        return [...(data || [])].sort((a: any, b: any) => Number(b.payment_type === 'hourly') - Number(a.payment_type === 'hourly'))
    }

    async getTeacherHoursDetail(
        campusId: string,
        teacherId: string,
        startDate: string,
        endDate: string,
        academicYearId: string
    ): Promise<any[]> {
        // Get teacher's timetable entries with period times
        const { data: entries, error } = await supabase
            .from('timetable_entries')
            .select(`
                id,
                day_of_week,
                subject:subjects(id, name, code),
                period:periods(id, period_number, period_name, start_time, end_time, length_minutes),
                section:sections(id, name)
            `)
            .eq('teacher_id', teacherId)
            .eq('academic_year_id', academicYearId)
            .eq('is_active', true)
            .order('day_of_week', { ascending: true })

        if (error) throw error

        // Get hourly rates for this teacher
        const { data: rates, error: ratesError } = await supabase
            .from('teacher_hourly_rates')
            .select('timetable_entry_id, hourly_rate')
            .eq('teacher_id', teacherId)
            .eq('school_id', campusId)

        if (ratesError && ratesError.code !== 'PGRST116') throw ratesError

        const ratesMap = new Map((rates || []).map(r => [r.timetable_entry_id, Number(r.hourly_rate)]))

        // Calculate hours for each entry in the date range
        const start = new Date(startDate)
        const end = new Date(endDate)
        
        // Count occurrences of each day of week in the range
        const dayCountMap: Record<number, number> = {}
        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
            const dow = d.getDay() // 0=Sunday, 6=Saturday
            dayCountMap[dow] = (dayCountMap[dow] || 0) + 1
        }

        // The timetable numbers days 0 = Monday … 6 = Sunday (admin timetable page, attendance);
        // JS getDay() is 0 = Sunday. The old map assumed 1 = Monday and shifted every day by one.
        const dayMapping: Record<number, number> = { 0: 1, 1: 2, 2: 3, 3: 4, 4: 5, 5: 6, 6: 0 }

        return (entries || []).map(entry => {
            const period = entry.period as any
            const subject = entry.subject as any
            
            // Calculate hours per period from length_minutes or start_time/end_time
            let hoursPerPeriod = 0
            if (period?.length_minutes) {
                // Prefer length_minutes if available (stored in minutes, convert to hours)
                hoursPerPeriod = period.length_minutes / 60
            } else if (period?.start_time && period?.end_time) {
                // Fallback to calculating from start_time and end_time
                const [sh, sm] = period.start_time.split(':').map(Number)
                const [eh, em] = period.end_time.split(':').map(Number)
                hoursPerPeriod = (eh - sh) + (em - sm) / 60
            }

            // Count periods in range for this day of week
            const jsDow = dayMapping[entry.day_of_week] ?? entry.day_of_week
            const periodsInRange = dayCountMap[jsDow] || 0
            const totalHours = hoursPerPeriod * periodsInRange
            const hourlyRate = ratesMap.get(entry.id) || 0
            const totalAmount = totalHours * hourlyRate

            return {
                timetable_entry_id: entry.id,
                subject_name: subject?.name || 'Unknown',
                period_name: period?.period_name || `Period ${period?.period_number}`,
                day_of_week: entry.day_of_week,
                hours_per_period: Math.round(hoursPerPeriod * 100) / 100,
                periods_in_range: periodsInRange,
                total_hours: Math.round(totalHours * 100) / 100,
                hourly_rate: hourlyRate,
                total_amount: Math.round(totalAmount * 100) / 100
            }
        })
    }

    async updateTeacherHourlyRate(
        campusId: string,
        teacherId: string,
        timetableEntryId: string,
        hourlyRate: number
    ): Promise<void> {
        const { error } = await supabase
            .from('teacher_hourly_rates')
            .upsert({
                school_id: campusId,
                teacher_id: teacherId,
                timetable_entry_id: timetableEntryId,
                hourly_rate: hourlyRate,
                updated_at: new Date().toISOString()
            }, {
                onConflict: 'teacher_id,timetable_entry_id'
            })

        if (error) throw error
    }

    async updateTeacherHourlyRates(
        campusId: string,
        teacherId: string,
        rates: Array<{ timetable_entry_id: string; hourly_rate: number }>
    ): Promise<void> {
        for (const rate of rates) {
            await this.updateTeacherHourlyRate(campusId, teacherId, rate.timetable_entry_id, rate.hourly_rate)
        }
    }

    // ==========================================
    // PAYEES METHODS
    // ==========================================

    async getPayees(campusId: string): Promise<any[]> {
        const { data, error } = await supabase
            .from('payees')
            .select(`
                *,
                total_payments:payee_payments(amount)
            `)
            .eq('school_id', campusId)
            .eq('is_active', true)
            .order('name', { ascending: true })

        if (error) throw error

        // Calculate total payments for each payee
        return (data || []).map(payee => ({
            ...payee,
            total_payments: (payee.total_payments || []).reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0)
        }))
    }

    async getPayeeById(campusId: string, payeeId: string): Promise<any> {
        const { data, error } = await supabase
            .from('payees')
            .select('*')
            .eq('id', payeeId)
            .eq('school_id', campusId)
            .single()

        if (error) throw error
        return data
    }

    async createPayee(campusId: string, payeeData: {
        name: string
        email?: string
        phone?: string
        address?: string
        bank?: string
        account_number?: string
        swift_iban?: string
        bsb_bic?: string
        rollover?: boolean
    }, creatorId: string): Promise<any> {
        const { data, error } = await supabase
            .from('payees')
            .insert({
                school_id: campusId,
                name: payeeData.name,
                email: payeeData.email,
                phone: payeeData.phone,
                address: payeeData.address,
                bank: payeeData.bank,
                account_number: payeeData.account_number,
                swift_iban: payeeData.swift_iban,
                bsb_bic: payeeData.bsb_bic,
                rollover: payeeData.rollover || false,
                created_by: creatorId
            })
            .select()
            .single()

        if (error) throw error
        return data
    }

    async updatePayee(campusId: string, payeeId: string, payeeData: {
        name?: string
        email?: string
        phone?: string
        address?: string
        bank?: string
        account_number?: string
        swift_iban?: string
        bsb_bic?: string
        rollover?: boolean
    }): Promise<any> {
        const { data, error } = await supabase
            .from('payees')
            .update({
                // Only payee fields; anything else in the request body is ignored.
                ...Object.fromEntries(
                    (['name', 'email', 'phone', 'address', 'bank', 'account_number', 'swift_iban', 'bsb_bic', 'rollover', 'is_active'] as const)
                        .filter((k) => k in payeeData)
                        .map((k) => [k, (payeeData as Record<string, unknown>)[k]])
                ),
                updated_at: new Date().toISOString()
            })
            .eq('id', payeeId)
            .eq('school_id', campusId)
            .select()
            .single()

        if (error) throw error
        return data
    }

    async deletePayee(campusId: string, payeeId: string): Promise<void> {
        // Soft delete by setting is_active to false
        const { error } = await supabase
            .from('payees')
            .update({ is_active: false, updated_at: new Date().toISOString() })
            .eq('id', payeeId)
            .eq('school_id', campusId)

        if (error) throw error
    }

    async getPayeePayments(campusId: string, payeeId: string): Promise<any[]> {
        const { data, error } = await supabase
            .from('payee_payments')
            .select('*')
            .eq('school_id', campusId)
            .eq('payee_id', payeeId)
            .order('payment_date', { ascending: false })

        if (error) throw error
        return data || []
    }

    async createPayeePayment(campusId: string, paymentData: {
        payee_id: string
        academic_year_id?: string
        amount: number
        payment_date: string
        description?: string
        reference_number?: string
        file_attached?: string
        payment_method?: string
    }, creatorId: string): Promise<any> {
        const { data, error } = await supabase
            .from('payee_payments')
            .insert({
                school_id: campusId,
                payee_id: paymentData.payee_id,
                academic_year_id: paymentData.academic_year_id,
                amount: paymentData.amount,
                payment_date: paymentData.payment_date,
                description: paymentData.description,
                reference_number: paymentData.reference_number,
                file_attached: paymentData.file_attached,
                payment_method: paymentData.payment_method || 'cash',
                created_by: creatorId
            })
            .select()
            .single()

        if (error) throw error
        return data
    }

    async deletePayeePayment(campusId: string, paymentId: string): Promise<void> {
        const { error } = await supabase
            .from('payee_payments')
            .delete()
            .eq('id', paymentId)
            .eq('school_id', campusId)

        if (error) throw error
    }
}

export const accountingService = new AccountingService()
