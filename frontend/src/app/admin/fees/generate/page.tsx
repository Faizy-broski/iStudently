'use client'

import { useState, useMemo, useEffect, useRef } from 'react'
import { useSearchParams } from 'next/navigation'
import useSWR from 'swr'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { MultiSelectPopover } from '@/components/shared/MultiSelectPopover'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { IconArrowLeft, IconFileInvoice, IconLoader2, IconUsers, IconUser, IconPrinter } from '@tabler/icons-react'
import { toast } from 'sonner'
import Link from 'next/link'
import { useAuth } from '@/context/AuthContext'
import { useCampus } from '@/context/CampusContext'
import { useAcademic } from '@/context/AcademicContext'
import { useTranslations } from 'next-intl'
import { guessAcademicYear } from '@/lib/utils/academic-year'
import { Combobox, ComboboxOption } from '@/components/ui/combobox'
import { GradeSectionFilter, type GradeSectionValue } from '@/components/admin/fees/GradeSectionFilter'
import { getStudentFeeById } from '@/lib/api/fees'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useSchoolSettings } from '@/hooks/useSchoolSettings'
import { useFeeLabels } from '@/lib/fee-labels'
import { jgDate, jgDateTime } from '@/lib/jahbadh-dates'
import { openPrintPreview } from '@/lib/utils/printLayout'
import { JgDateInput } from '@/components/jahbadh/DateInput'

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'

interface GradeLevel {
    id: string
    name: string
}

interface FeeCategory {
    id: string
    name: string
    code: string
}

interface Section {
    id: string
    name: string
    grade_level_id: string
}

interface Student {
    id: string
    student_number: string
    grade_level_id?: string
    grade_level?: string
    grade_levels?: { name: string }
    profile: {
        first_name: string
        last_name: string
        father_name?: string
        grandfather_name?: string
    }
}

interface FeeStructureLite {
    id: string
    period_type: string
    period_name?: string | null
    period_number?: number | null
}

/** The fee read back for the challan print (GET /fees/students/:id). */
interface ChallanFee {
    id?: string
    students?: {
        student_number?: string
        profiles?: { first_name?: string; father_name?: string; last_name?: string }
    }
    fee_breakdown?: unknown
    base_amount?: number
    services_amount?: number
    sibling_discount?: number
    custom_discount?: number
    late_fee_applied?: number
    final_amount?: number
    amount_paid?: number
    academic_year?: string
    fee_month?: string | null
    due_date?: string
    status?: string
}

interface ChallanBreakdownItem {
    category_name?: string
    name?: string
    category_code?: string
    amount?: number
}

const MONTH_KEYS = [
    'january', 'february', 'march', 'april', 'may', 'june',
    'july', 'august', 'september', 'october', 'november', 'december'
] as const

export default function GenerateFeesPage() {
    const t = useTranslations('fees.generate')
    const tm = useTranslations('fees.months')
    const tf = useTranslations('fees')
    const tc = useTranslations('common')
    const { formatCurrency } = useSchoolSettings()
    const { statusLabel, printOptions } = useFeeLabels()
    // Controlled tabs so the page title follows the open tab (it always said "Bulk Fee Generation").
    const [activeTab, setActiveTab] = useState<'bulk' | 'individual'>('bulk')
    // Last single-student fee, for the «طباعة الوصل» button (no automatic print window any more).
    const [lastGenerated, setLastGenerated] = useState<{ id: string; data: ChallanFee | null } | null>(null)
    // Loaded challans by fee id (read by the toast action, whose closure predates the load).
    const challanCache = useRef<Map<string, ChallanFee>>(new Map())
    const { profile } = useAuth()
    const campusContext = useCampus()
    const selectedCampus = campusContext?.selectedCampus
    const schoolId = selectedCampus?.id || profile?.school_id || ''
    const { academicYears, currentAcademicYear } = useAcademic()
    const searchParams = useSearchParams()

    const currentDate = new Date()
    const nextMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1)

    // Shared state
    const [month, setMonth] = useState(nextMonth.getMonth() + 1)
    const [year, setYear] = useState(nextMonth.getFullYear())
    const [selectedCategories, setSelectedCategories] = useState<string[]>([])
    const [generating, setGenerating] = useState(false)

    // Billing period — 'monthly' keeps the existing month/year picker below;
    // any other period_type switches to a Period picker (termly/quarterly/
    // semester) or nothing at all (annual/one_time — a grade normally has a
    // single active structure per year, so there's nothing to disambiguate).
    const [billingPeriod, setBillingPeriod] = useState<
        'monthly' | 'termly' | 'quarterly' | 'semester' | 'annual' | 'one_time'
    >('monthly')
    const [periodNumber, setPeriodNumber] = useState<string>('')
    const isMonthlyBilling = billingPeriod === 'monthly'
    const isMultiInstancePeriod = billingPeriod === 'termly' || billingPeriod === 'quarterly' || billingPeriod === 'semester'

    // Bulk generation state — empty array means "all grades"/"all sections".
    // Pre-filled from ?grades=id1,id2 when arriving via the "Generate fees
    // now" link on /admin/fees/structures right after creating a structure.
    const [gradeLevelIds, setGradeLevelIds] = useState<string[]>(() => {
        const param = searchParams.get('grades')
        return param ? param.split(',').filter(Boolean) : []
    })
    const [sectionIds, setSectionIds] = useState<string[]>([])
    // Extra student filters for bulk generation. Status defaults to active so
    // withdrawn/inactive students aren't billed by accident.
    const [studentStatus, setStudentStatus] = useState<'active' | 'inactive' | 'all'>('active')
    const [genderFilter, setGenderFilter] = useState<'all' | 'male' | 'female'>('all')
    const [familyFilter, setFamilyFilter] = useState<'all' | 'with' | 'without'>('all')
    const [gradePopoverOpen, setGradePopoverOpen] = useState(false)
    const [sectionPopoverOpen, setSectionPopoverOpen] = useState(false)

    // Individual student state
    const [studentSearch, setStudentSearch] = useState('')
    // One request per pause in typing, not per key (300 ms).
    const debouncedStudentSearch = useDebouncedValue(studentSearch, 300)
    const [selectedStudent, setSelectedStudent] = useState<Student | null>(null)
    // Grade / section filter for the student picker (client request): with one set, the picker lists
    // that class without typing; typing still narrows it.
    const [studentClass, setStudentClass] = useState<GradeSectionValue>({ gradeIds: [], sectionIds: [] })
    const classFiltered = studentClass.gradeIds.length > 0 || studentClass.sectionIds.length > 0
    const [dueDate, setDueDate] = useState('')

    // Academic year used to match against fee structures. Fee structures are
    // tagged with an admin-chosen academic year (see /admin/fees/structures),
    // so default to the school's actual current academic year — the exact
    // same `currentAcademicYear.name` that page now defaults its own filter
    // to — so the two pages can no longer silently disagree on what "this
    // year" means. Only fall back to a calendar guess if that hasn't loaded
    // (e.g. the school has no academic_years records yet). Admin can always
    // override explicitly below.
    const guessedAcademicYear = useMemo(
        () => guessAcademicYear(new Date(year, month - 1, 1)),
        [year, month]
    )
    const [academicYearOverride, setAcademicYearOverride] = useState<string | null>(null)
    const academicYear = academicYearOverride ?? currentAcademicYear?.name ?? guessedAcademicYear

    // Generate fee month string in YYYY-MM format for database (e.g., "2026-02")
    const feeMonth = useMemo(() => {
        return `${year}-${String(month).padStart(2, '0')}`
    }, [month, year])

    // Generate default due date
    const defaultDueDate = useMemo(() => {
        const date = new Date(year, month - 1, 10)
        return date.toISOString().split('T')[0]
    }, [month, year])

    // Fetch grade levels
    const { data: gradeLevels } = useSWR<GradeLevel[]>(
        schoolId ? `grade-levels-${schoolId}` : null,
        async () => {
            const { createClient } = await import('@/lib/supabase/client')
            const token = (await createClient().auth.getSession()).data.session?.access_token
            const res = await fetch(`${API_BASE}/academics/grades?school_id=${schoolId}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            })
            const json = await res.json()
            return json.success ? json.data : []
        }
    )

    // Fetch all sections for the school (no grade filter) — the grade↔section
    // cascade is applied client-side below since multiple grades can now be
    // selected at once.
    const { data: allSections } = useSWR<Section[]>(
        schoolId ? `all-sections-${schoolId}` : null,
        async () => {
            const { createClient } = await import('@/lib/supabase/client')
            const token = (await createClient().auth.getSession()).data.session?.access_token
            const res = await fetch(`${API_BASE}/academics/sections?school_id=${schoolId}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            })
            const json = await res.json()
            return json.success ? json.data : []
        }
    )
    const sections = gradeLevelIds.length > 0
        ? (allSections || []).filter((s) => gradeLevelIds.includes(s.grade_level_id))
        : allSections

    // Drop any selected sections that no longer belong to a selected grade
    useEffect(() => {
        if (gradeLevelIds.length === 0) return
        setSectionIds((prev) => prev.filter((id) => (allSections || []).some((s) => s.id === id && gradeLevelIds.includes(s.grade_level_id))))
    }, [gradeLevelIds, allSections])

    // Fetch fee categories — the backend now allows targeting a campus other
    // than the admin's home school (validateCampusAccess), matching how
    // grades/sections/generation above already work, so this uses the same
    // campus-aware schoolId instead of always the admin's own home school.
    const { data: categories } = useSWR<FeeCategory[]>(
        schoolId ? `fee-categories-${schoolId}` : null,
        async () => {
            const { createClient } = await import('@/lib/supabase/client')
            const token = (await createClient().auth.getSession()).data.session?.access_token
            const res = await fetch(`${API_BASE}/fees/categories?school_id=${schoolId}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            })
            const json = await res.json()
            return json.success ? json.data : []
        }
    )

    // Fetch fee structures for the selected academic year — reused from the
    // Structures page's own endpoint (no new backend route needed) purely to
    // derive which term/quarter/semester numbers actually have a defined
    // structure, so the Period picker below only offers real choices.
    const { data: feeStructures } = useSWR<FeeStructureLite[]>(
        schoolId && academicYear ? `fee-structures-${schoolId}-${academicYear}` : null,
        async () => {
            const { createClient } = await import('@/lib/supabase/client')
            const token = (await createClient().auth.getSession()).data.session?.access_token
            const res = await fetch(`${API_BASE}/fees/structures?school_id=${schoolId}&academic_year=${encodeURIComponent(academicYear)}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            })
            const json = await res.json()
            return json.success ? json.data : []
        }
    )

    const availablePeriods = useMemo(() => {
        if (!feeStructures || !isMultiInstancePeriod) return []
        const byNumber = new Map<number, string>()
        feeStructures
            .filter((s) => s.period_type === billingPeriod && s.period_number != null)
            .forEach((s) => {
                if (!byNumber.has(s.period_number as number)) {
                    byNumber.set(s.period_number as number, s.period_name || `${billingPeriod} ${s.period_number}`)
                }
            })
        return Array.from(byNumber.entries())
            .map(([number, name]) => ({ number, name }))
            .sort((a, b) => a.number - b.number)
    }, [feeStructures, billingPeriod, isMultiInstancePeriod])

    // Reset the picked period whenever the billing period type changes, or
    // once its options load and the current selection is no longer valid.
    useEffect(() => {
        if (!isMultiInstancePeriod) {
            setPeriodNumber('')
            return
        }
        if (periodNumber && !availablePeriods.some((p) => String(p.number) === periodNumber)) {
            setPeriodNumber('')
        }
    }, [billingPeriod, isMultiInstancePeriod, availablePeriods, periodNumber])

    // Search students
    const [studentsMap, setStudentsMap] = useState<Record<string, Student>>({})
    const { data: searchResults, isLoading: searchLoading } = useSWR<Student[]>(
        schoolId && (classFiltered || debouncedStudentSearch.length >= 2)
            ? ['students-search', schoolId, debouncedStudentSearch, studentClass.gradeIds.join(','), studentClass.sectionIds.join(',')]
            : null,
        async () => {
            const { createClient } = await import('@/lib/supabase/client')
            const token = (await createClient().auth.getSession()).data.session?.access_token
            const params = new URLSearchParams({ campus_id: schoolId!, limit: classFiltered ? '500' : '10' })
            if (debouncedStudentSearch) params.set('search', debouncedStudentSearch)
            if (studentClass.gradeIds.length > 0) params.set('grade_level', studentClass.gradeIds.join(','))
            if (studentClass.sectionIds.length > 0) params.set('section_id', studentClass.sectionIds.join(','))
            const res = await fetch(`${API_BASE}/students?${params}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            })
            const json = await res.json()
            const students = json.success ? json.data : []
            // Store students in map for lookup
            const newMap: Record<string, Student> = { ...studentsMap }
            students.forEach((s: Student) => { newMap[s.id] = s })
            setStudentsMap(newMap)
            return students
        },
        { revalidateOnFocus: false }
    )

    // Convert search results to Combobox options
    const studentOptions: ComboboxOption[] = useMemo(() => {
        if (!searchResults) return []
        return searchResults.map(student => ({
            value: student.id,
            label: [
                student.profile?.first_name,
                student.profile?.father_name,
                student.profile?.grandfather_name,
                student.profile?.last_name,
            ].filter(Boolean).join(' ') || student.student_number,
            subtitle: `${t('istudentlyId')}: ${student.student_number} • ${student.grade_levels?.name || student.grade_level || t('takeAttendance_none')}`
        }))
    }, [searchResults, t])

    // Handle student selection from combobox
    const handleStudentSelect = (studentId: string) => {
        if (studentId && studentsMap[studentId]) {
            setSelectedStudent(studentsMap[studentId])
        } else {
            setSelectedStudent(null)
        }
    }

    const handleCategoryToggle = (categoryId: string) => {
        setSelectedCategories(prev =>
            prev.includes(categoryId)
                ? prev.filter(id => id !== categoryId)
                : [...prev, categoryId]
        )
    }

    const handleSelectAllCategories = () => {
        if (!categories) return
        const allCategoryIds = categories.map(cat => cat.id)
        const allSelected = allCategoryIds.every(id => selectedCategories.includes(id))
        if (allSelected) {
            setSelectedCategories([])
        } else {
            setSelectedCategories(allCategoryIds)
        }
    }

    // Bulk generation
    const handleBulkGenerate = async () => {
        if (!schoolId) {
            toast.error(t('missingInfo'))
            return
        }

        if (selectedCategories.length === 0) {
            toast.error(t('selectCategoryRequired'))
            return
        }

        if (isMultiInstancePeriod && !periodNumber) {
            toast.error(t('selectPeriodFirst'))
            return
        }

        setGenerating(true)
        try {
            const { createClient } = await import('@/lib/supabase/client')
            const token = (await createClient().auth.getSession()).data.session?.access_token

            const allCategoryIds = categories?.map(cat => cat.id) || []
            const isAllCategoriesSelected = selectedCategories.length > 0 &&
                allCategoryIds.every(id => selectedCategories.includes(id)) &&
                selectedCategories.length === allCategoryIds.length

            const response = await fetch(`${API_BASE}/fees/generate-monthly`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    school_id: schoolId,
                    // Month/year only matter (and are only sent as generation
                    // inputs) for monthly billing — non-monthly periods are
                    // identified by period_type/period_number instead.
                    month: isMonthlyBilling ? month : undefined,
                    year: isMonthlyBilling ? year : undefined,
                    // Without this the backend falls back to a default computed
                    // from today's server date instead of the month/year picked
                    // above, which silently matches zero fee structures (and thus
                    // generates zero fees) whenever that differs from the academic
                    // year the structures were actually created under (e.g. right
                    // after an academic-year rollover).
                    academic_year: academicYear,
                    // Empty array = all grades/sections. Backend accepts a
                    // single id or an array for each.
                    grade_level_id: gradeLevelIds.length > 0 ? gradeLevelIds : undefined,
                    section_id: sectionIds.length > 0 ? sectionIds : undefined,
                    student_status: studentStatus === 'all' ? undefined : studentStatus,
                    gender: genderFilter === 'all' ? undefined : genderFilter,
                    has_siblings: familyFilter === 'all' ? undefined : familyFilter === 'with',
                    category_ids: isAllCategoriesSelected ? null : selectedCategories,
                    period_type: billingPeriod,
                    period_number: isMultiInstancePeriod && periodNumber ? parseInt(periodNumber, 10) : undefined
                })
            })

            const result = await response.json()

            if (result.success) {
                if (result.data?.feesCreated > 0 && !result.data?.skippedNoGrade && !result.data?.skippedNoFeeStructures && !result.data?.skippedZeroAmount && !result.data?.skippedError) {
                    // Clean success, nothing skipped for a real reason.
                    const message = isAllCategoriesSelected
                        ? t('bulkSuccessComprehensive', { count: result.data?.feesCreated || 0, studentCount: result.data?.studentsProcessed || 0 })
                        : t('bulkSuccess', { count: result.data?.feesCreated || 0, studentCount: result.data?.studentsProcessed || 0 })
                    toast.success(message)
                } else {
                    // Either 0 created, or some created but others skipped —
                    // the backend's `message`/`severity` already distinguish
                    // "nothing wrong, just nothing left to do" from real data
                    // issues (missing grade / no matching fee structure /
                    // etc.), so surface that directly instead of a generic
                    // templated string that can't express partial results.
                    const severity = result.severity || result.data?.severity
                    if (severity === 'info') toast.info(result.message)
                    else if (severity === 'success') toast.success(result.message)
                    else toast.warning(result.message || t('generateFailed2'))
                }
            } else {
                toast.error(result.error || t('generateFailed'))
            }
        } catch (error: any) {
            toast.error(error.message || t('generateFailed'))
        } finally {
            setGenerating(false)
        }
    }
    // Fee challan print (finance test report): opened from the «طباعة الوصل» button/toast action after a
    // single-student generation (no automatic popup any more), in the page language and direction,
    // with the school logo header (openPrintPreview), the school currency and dd/mm/yyyy dates.
    const escapeHtml = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c))

    const loadChallanFee = async (feeId: string): Promise<ChallanFee> => {
        const { createClient } = await import('@/lib/supabase/client')
        const token = (await createClient().auth.getSession()).data.session?.access_token
        // Must match whichever school_id the fee was just created under (the campus-aware `schoolId`).
        const response = await fetch(`${API_BASE}/fees/students/${feeId}?school_id=${schoolId}`, {
            headers: { 'Authorization': `Bearer ${token}` }
        })
        const result = await response.json().catch(() => null)
        if (!response.ok || !result?.success || !result.data) {
            throw new Error(result?.error || `HTTP ${response.status}`)
        }
        return result.data as ChallanFee
    }

    const openChallanPrint = (feeData: ChallanFee) => {
        const studentName = feeData.students?.profiles
            ? [feeData.students.profiles.first_name, feeData.students.profiles.father_name, feeData.students.profiles.last_name].filter(Boolean).join(' ')
            : ''
        const studentNumber = feeData.students?.student_number || ''
        const money = (n: number | undefined) => escapeHtml(formatCurrency(Number(n || 0)))

        let feeBreakdown: ChallanBreakdownItem[] = []
        if (feeData.fee_breakdown) {
            try {
                const parsed: unknown = typeof feeData.fee_breakdown === 'string' ? JSON.parse(feeData.fee_breakdown) : feeData.fee_breakdown
                feeBreakdown = Array.isArray(parsed) ? (parsed as ChallanBreakdownItem[]) : []
            } catch {
                feeBreakdown = []
            }
        }
        const row = (label: string, amount: string, cls = '') => `<tr class="${cls}"><td>${escapeHtml(label)}</td><td class="amount">${amount}</td></tr>`
        const rows: string[] = []
        if (feeBreakdown.length > 0) {
            feeBreakdown.forEach((item) => rows.push(row(`${item.category_name || item.name || tf('tuitionFee')}${item.category_code ? ` (${item.category_code})` : ''}`, money(item.amount))))
        } else {
            rows.push(row(tf('tuitionFee'), money(feeData.base_amount)))
        }
        if (Number(feeData.services_amount) > 0) rows.push(row(tf('challan.serviceCharges'), money(feeData.services_amount)))
        if (Number(feeData.sibling_discount) > 0) rows.push(row(tf('settings.siblingDiscount'), `- ${money(feeData.sibling_discount)}`))
        if (Number(feeData.custom_discount) > 0) rows.push(row(tf('adjust.customDiscount'), `- ${money(feeData.custom_discount)}`))
        if (Number(feeData.late_fee_applied) > 0) rows.push(row(tf('adjust.lateFee'), money(feeData.late_fee_applied)))
        rows.push(row(tf('totalAmount'), money(feeData.final_amount), 'total-row'))
        if (Number(feeData.amount_paid) > 0) {
            rows.push(row(tf('payments.amountPaid'), money(feeData.amount_paid)))
            rows.push(row(tf('balanceDue'), money(Math.round((Number(feeData.final_amount || 0) - Number(feeData.amount_paid || 0)) * 1000) / 1000), 'total-row'))
        }

        const bodyHtml = `
            <div class="challan">
                <div class="header">
                    <h1>${escapeHtml(tf('challan.title'))}</h1>
                    <p>${escapeHtml(tf('challan.academicYear', { year: String(feeData.academic_year ?? '') }))}</p>
                    <p>${escapeHtml(tf('printInvoices.feeMonth'))}: ${escapeHtml(feeData.fee_month || tc('na'))}</p>
                </div>
                <div class="student-info">
                    <div class="info-block">
                        <p><span class="label">${escapeHtml(tf('printInvoices.studentName'))}:</span><br><span class="value">${escapeHtml(studentName)}</span></p>
                        <p><span class="label">${escapeHtml(tf('printInvoices.studentId'))}:</span><br><span class="value">${escapeHtml(studentNumber)}</span></p>
                    </div>
                    <div class="info-block">
                        <p><span class="label">${escapeHtml(tf('printInvoices.dueDate'))}:</span><br><span class="value">${escapeHtml(jgDate(feeData.due_date))}</span></p>
                        <p><span class="label">${escapeHtml(tf('payments.th_status'))}:</span><br><span class="status status-${escapeHtml(feeData.status)}">${escapeHtml(statusLabel(feeData.status))}</span></p>
                    </div>
                </div>
                <table>
                    <thead><tr><th>${escapeHtml(tf('overrideModal.category'))}</th><th class="amount">${escapeHtml(tf('challan.amount'))}</th></tr></thead>
                    <tbody>${rows.join('')}</tbody>
                </table>
                <div class="footer">
                    <p>${escapeHtml(tf('challan.generatedOn', { date: jgDateTime(new Date()) }))}</p>
                    <p>${escapeHtml(tf('payments.computerGenerated'))}</p>
                </div>
            </div>`

        const bodyStyles = `
            .challan { max-width: 800px; margin: 0 auto; }
            .header { text-align: center; border-bottom: 2px solid #333; padding-bottom: 20px; margin-bottom: 20px; }
            .header h1 { margin: 0; color: #333; font-size: 22px; }
            .header p { margin: 5px 0; color: #666; }
            .student-info { display: flex; justify-content: space-between; gap: 16px; margin-bottom: 20px; }
            .info-block { flex: 1; }
            .info-block p { margin: 5px 0; }
            .label { color: #666; font-size: 12px; }
            .value { font-weight: bold; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
            th, td { border: 1px solid #ddd; padding: 10px; text-align: start; }
            th { background: #f5f5f5; }
            .amount { text-align: end; }
            .total-row { font-weight: bold; background: #f9f9f9; }
            .status { padding: 5px 10px; border-radius: 4px; display: inline-block; }
            .status-pending { background: #fef3c7; color: #92400e; }
            .status-paid { background: #d1fae5; color: #065f46; }
            .status-overdue { background: #fee2e2; color: #991b1b; }
            .footer { margin-top: 40px; text-align: center; font-size: 12px; color: #666; }
        `

        openPrintPreview({
            title: `${tf('challan.title')} - ${studentName}`,
            bodyHtml,
            bodyStyles,
            school: {
                name: selectedCampus?.name || '',
                address: selectedCampus?.address,
                phone: selectedCampus?.phone,
                logo_url: selectedCampus?.logo_url,
            },
            reportLabel: tf('challan.title'),
            dir: printOptions.dir,
            lang: printOptions.lang,
            labels: { ...printOptions.labels, print: tf('challan.print') },
        })
    }

    /** «طباعة الوصل»: uses the fee loaded after generation; loads it first if that failed. */
    const printFeeChallan = async (feeId: string) => {
        if (!schoolId) {
            toast.error(t('missingInfo'))
            return
        }
        try {
            const cached = challanCache.current.get(feeId)
            const feeData = cached ?? await loadChallanFee(feeId)
            challanCache.current.set(feeId, feeData)
            openChallanPrint(feeData)
        } catch {
            toast.error(t('failedPrintChallan'))
        }
    }
    // Individual student generation
    const handleIndividualGenerate = async () => {
        if (!schoolId) {
            toast.error(t('missingInfo'))
            return
        }

        if (!selectedStudent) {
            toast.error(t('selectStudentFirst'))
            return
        }

        if (!selectedStudent.grade_level_id) {
            toast.error(t('noGradeAssigned'))
            return
        }
        if (selectedCategories.length === 0) {
            toast.error(t('selectCategoryRequired'))
            return
        }
        if (isMultiInstancePeriod && !periodNumber) {
            toast.error(t('selectPeriodFirst'))
            return
        }

        setGenerating(true)
        try {
            const { createClient } = await import('@/lib/supabase/client')
            const token = (await createClient().auth.getSession()).data.session?.access_token

            const allCategoryIds = categories?.map(cat => cat.id) || []
            const isAllCategoriesSelected = selectedCategories.length > 0 &&
                allCategoryIds.every(id => selectedCategories.includes(id)) &&
                selectedCategories.length === allCategoryIds.length

            const response = await fetch(`${API_BASE}/fees/generate-for-student`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    student_id: selectedStudent.id,
                    grade_id: selectedStudent.grade_level_id,
                    service_ids: [],
                    category_ids: isAllCategoriesSelected ? null : selectedCategories,
                    academic_year: academicYear,
                    // fee_month/due_date only apply to monthly billing —
                    // non-monthly periods are matched by period_type/
                    // period_number, and get their due date from the fee
                    // structure itself.
                    fee_month: isMonthlyBilling ? feeMonth : undefined,
                    due_date: isMonthlyBilling ? (dueDate || defaultDueDate) : undefined,
                    // Without this the backend used to always use the admin's
                    // own home school, even for a student in a different
                    // campus — causing "no active fee structure" for students
                    // outside the admin's default campus.
                    school_id: schoolId,
                    period_type: billingPeriod,
                    period_number: isMultiInstancePeriod && periodNumber ? parseInt(periodNumber, 10) : undefined
                })
            })

            const result = await response.json()

            if (result.success && result.data?.id) {
                const feeId: string = result.data.id
                // No print window opens by itself: the toast action and the button below print on request.
                toast.success(t('generated'), {
                    action: { label: tf('challan.print'), onClick: () => { void printFeeChallan(feeId) } },
                })
                setLastGenerated({ id: feeId, data: null })

                // Clear form
                setSelectedStudent(null)
                setStudentSearch('')

                // Load the challan now so the print click can open the window right away.
                loadChallanFee(feeId)
                    .then((data) => {
                        challanCache.current.set(feeId, data)
                        setLastGenerated((prev) => (prev?.id === feeId ? { id: feeId, data } : prev))
                    })
                    .catch(() => { /* printFeeChallan loads it again on click */ })
            } else {
                toast.error(result.error || t('generateFailed'))
            }
        } catch (error: any) {
            toast.error(error.message || t('generateFailed'))
        } finally {
            setGenerating(false)
        }
    }

    // Fee Categories Component (reusable)
    const FeeCategoriesSelector = () => (
        <div>
            <div className="flex items-center justify-between mb-3">
                <Label>{t('selectCategory')}</Label>
                <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    onClick={handleSelectAllCategories}
                    className="text-xs"
                >
                    {categories && selectedCategories.length === categories.length 
                        ? t('deselectAll')
                        : t('selectAll')
                    }
                </Button>
            </div>
            <div className="space-y-2 border rounded-lg p-4 max-h-48 overflow-y-auto">
                {categories && categories.length > 0 ? (
                    categories.map((category) => (
                        <div key={category.id} className="flex items-center space-x-2">
                            <Checkbox
                                id={`cat-${category.id}`}
                                checked={selectedCategories.includes(category.id)}
                                onCheckedChange={() => handleCategoryToggle(category.id)}
                            />
                            <label
                                htmlFor={`cat-${category.id}`}
                                className="text-sm font-medium leading-none cursor-pointer"
                            >
                                {category.name} <span className="text-muted-foreground">({category.code})</span>
                            </label>
                        </div>
                    ))
                ) : (
                    <p className="text-sm text-muted-foreground">
                        {t('noCategoriesHint')}
                    </p>
                )}
            </div>
        </div>
    )

    // Billing Period + Month/Year Selector Component (reusable across both tabs)
    const MonthYearSelector = () => (
        <div className="space-y-4">
            <div>
                <Label>{t('billingPeriod')}</Label>
                <Select value={billingPeriod} onValueChange={(v) => setBillingPeriod(v as typeof billingPeriod)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value="monthly">{t('monthly')}</SelectItem>
                        <SelectItem value="termly">{t('termly')}</SelectItem>
                        <SelectItem value="quarterly">{t('quarterly')}</SelectItem>
                        <SelectItem value="semester">{t('semester')}</SelectItem>
                        <SelectItem value="annual">{t('annual')}</SelectItem>
                        <SelectItem value="one_time">{t('oneTime')}</SelectItem>
                    </SelectContent>
                </Select>
            </div>

            {isMonthlyBilling && (
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <Label>{t('month')}</Label>
                        <Select value={month.toString()} onValueChange={(v) => setMonth(parseInt(v))}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {MONTH_KEYS.map((m, idx) => (
                                    <SelectItem key={m} value={(idx + 1).toString()}>{tm(m)}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div>
                        <Label>{t('yearRequired')}</Label>
                        <Select value={year.toString()} onValueChange={(v) => setYear(parseInt(v))}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="2024">2024</SelectItem>
                                <SelectItem value="2025">2025</SelectItem>
                                <SelectItem value="2026">2026</SelectItem>
                                <SelectItem value="2027">2027</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </div>
            )}

            {isMultiInstancePeriod && (
                <div>
                    <Label>{t('period')}</Label>
                    <Select value={periodNumber} onValueChange={setPeriodNumber} disabled={availablePeriods.length === 0}>
                        <SelectTrigger>
                            <SelectValue placeholder={availablePeriods.length === 0 ? t('noPeriodsDefined') : t('selectPeriod')} />
                        </SelectTrigger>
                        <SelectContent>
                            {availablePeriods.map((p) => (
                                <SelectItem key={p.number} value={p.number.toString()}>{p.name}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    {availablePeriods.length === 0 && (
                        <p className="text-xs text-muted-foreground mt-1">
                            {t('noPeriodsDefinedHint')}
                        </p>
                    )}
                </div>
            )}

            {!isMonthlyBilling && !isMultiInstancePeriod && (
                <p className="text-xs text-muted-foreground">
                    {t('annualOneTimeHint')}
                </p>
            )}

            <div>
                <Label>{t('academicYear')}</Label>
                <Select value={academicYear} onValueChange={setAcademicYearOverride}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                        {/* Sourced from the school's actual academic_years records —
                            same list /admin/fees/structures now uses — instead of a
                            hardcoded set of years that could omit the one a fee
                            structure was actually saved under. */}
                        {(academicYears.length > 0
                            ? Array.from(new Set(academicYears.map((y) => y.name)))
                            : [academicYear]
                        ).map((name) => (
                            <SelectItem key={name} value={name}>{name}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground mt-1">
                    {t('academicYearHint')}
                </p>
            </div>
        </div>
    )

    return (
        <div className="container mx-auto py-6 space-y-6">
            <div className="flex items-center gap-4">
                <Button variant="ghost" size="icon" asChild>
                    <Link href="/admin/fees"><IconArrowLeft className="h-4 w-4 rtl:rotate-180" /></Link>
                </Button>
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">{activeTab === 'bulk' ? t('bulkGenerationTitle') : t('individualStudentTitle')}</h1>
                    <p className="text-muted-foreground">{activeTab === 'bulk' ? t('subtitle') : t('individualStudentDesc')}</p>
                </div>
            </div>

            <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v === 'individual' ? 'individual' : 'bulk')} className="max-w-2xl">
                <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="bulk" className="flex items-center gap-2">
                        <IconUsers className="h-4 w-4" />
                        {t('bulkGeneration')}
                    </TabsTrigger>
                    <TabsTrigger value="individual" className="flex items-center gap-2">
                        <IconUser className="h-4 w-4" />
                        {t('individualStudent')}
                    </TabsTrigger>
                </TabsList>

                {/* Bulk Generation Tab */}
                <TabsContent value="bulk">
                    <Card>
                        <CardHeader>
                            <CardTitle>{t('bulkGenerationTitle')}</CardTitle>
                            <CardDescription>{t('bulkGenerationDesc')}</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            <MonthYearSelector />

                            <div>
                                <Label>{t('selectGrade')}</Label>
                                <MultiSelectPopover
                                    options={(gradeLevels || []).map((grade) => ({ id: grade.id, label: grade.name }))}
                                    selectedIds={gradeLevelIds}
                                    onChange={setGradeLevelIds}
                                    placeholder={t('selectGradeAll')}
                                    emptyMessage={t('selectGradeAll')}
                                    open={gradePopoverOpen}
                                    onOpenChange={setGradePopoverOpen}
                                />
                                <p className="text-xs text-muted-foreground mt-1">
                                    {t('selectGradeHint')}
                                </p>
                            </div>

                            {gradeLevelIds.length > 0 && sections && sections.length > 0 && (
                                <div>
                                    <Label>{t('section')}</Label>
                                    <MultiSelectPopover
                                        options={sections.map((sec) => ({ id: sec.id, label: sec.name }))}
                                        selectedIds={sectionIds}
                                        onChange={setSectionIds}
                                        placeholder={t('selectSectionAll')}
                                        emptyMessage={t('selectSectionAll')}
                                        open={sectionPopoverOpen}
                                        onOpenChange={setSectionPopoverOpen}
                                    />
                                </div>
                            )}

                            <div className="grid gap-4 sm:grid-cols-3">
                                <div className="space-y-1.5">
                                    <Label>{t('studentStatusFilter')}</Label>
                                    <Select value={studentStatus} onValueChange={(v) => setStudentStatus(v as typeof studentStatus)}>
                                        <SelectTrigger><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="active">{t('statusActive')}</SelectItem>
                                            <SelectItem value="inactive">{t('statusInactive')}</SelectItem>
                                            <SelectItem value="all">{t('statusAll')}</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1.5">
                                    <Label>{t('genderFilter')}</Label>
                                    <Select value={genderFilter} onValueChange={(v) => setGenderFilter(v as typeof genderFilter)}>
                                        <SelectTrigger><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">{t('genderAll')}</SelectItem>
                                            <SelectItem value="male">{t('genderMale')}</SelectItem>
                                            <SelectItem value="female">{t('genderFemale')}</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1.5">
                                    <Label>{t('familyFilter')}</Label>
                                    <Select value={familyFilter} onValueChange={(v) => setFamilyFilter(v as typeof familyFilter)}>
                                        <SelectTrigger><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">{t('familyAll')}</SelectItem>
                                            <SelectItem value="with">{t('familyWithSiblings')}</SelectItem>
                                            <SelectItem value="without">{t('familyWithoutSiblings')}</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            <FeeCategoriesSelector />

                            <div className="pt-4 border-t">
                                <Button
                                    onClick={handleBulkGenerate}
                                    disabled={generating || selectedCategories.length === 0 || (isMultiInstancePeriod && !periodNumber)}
                                    className="w-full"
                                    size="lg"
                                >
                                    {generating ? (
                                        <>
                                            <IconLoader2 className="me-2 h-5 w-5 animate-spin" />
                                            {t('generating')}
                                        </>
                                    ) : (
                                        <>
                                            <IconFileInvoice className="me-2 h-5 w-5" />
                                            {t('generateForAll')}
                                        </>
                                    )}
                                </Button>
                                <p className="text-xs text-center text-muted-foreground mt-2">
                                    {t('bulkFooterHint')}
                                </p>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Individual Student Tab */}
                <TabsContent value="individual">
                    <Card>
                        <CardHeader>
                            <CardTitle>{t('individualStudentTitle')}</CardTitle>
                            <CardDescription>{t('individualStudentDesc')}</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            {!selectedStudent && (
                                <GradeSectionFilter campusId={schoolId} value={studentClass} onChange={setStudentClass} />
                            )}

                            {/* Student Search */}
                            <div>
                                <Label>{t('selectStudentRequired')}</Label>
                                {selectedStudent ? (
                                    <div className="flex items-center justify-between p-3 border rounded-lg bg-green-50 border-green-200">
                                        <div>
                                            <p className="font-medium">
                                                {[
                                                    selectedStudent.profile?.first_name,
                                                    selectedStudent.profile?.father_name,
                                                    selectedStudent.profile?.grandfather_name,
                                                    selectedStudent.profile?.last_name,
                                                ].filter(Boolean).join(' ')}
                                            </p>
                                            <p className="text-sm text-muted-foreground">
                                                {t('istudentlyId')}: {selectedStudent.student_number} • {selectedStudent.grade_levels?.name || selectedStudent.grade_level || t('takeAttendance_none')}
                                            </p>
                                        </div>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => setSelectedStudent(null)}
                                        >
                                            {t('change')}
                                        </Button>
                                    </div>
                                ) : (
                                    <Combobox
                                        options={studentOptions}
                                        value=''
                                        onValueChange={handleStudentSelect}
                                        onSearchChange={setStudentSearch}
                                        placeholder={t('typeToSearch')}
                                        searchPlaceholder={t('searching')}
                                        emptyMessage={searchLoading || studentSearch !== debouncedStudentSearch ? t('searching') : !classFiltered && studentSearch.length < 2 ? t('atLeastTwoChars') : t('noStudentsFound')}
                                    />
                                )}
                            </div>

                            <MonthYearSelector />

                            {isMonthlyBilling && (
                                <div>
                                    <Label>{t('dueDate')}</Label>
                                    <JgDateInput
                                        value={dueDate || defaultDueDate}
                                        onChange={setDueDate}
                                        clearable={false}
                                    />
                                    <p className="text-xs text-muted-foreground mt-1">
                                        {t('dueDateHint')}
                                    </p>
                                </div>
                            )}

                            <FeeCategoriesSelector />

                            <div className="pt-4 border-t">
                                <Button
                                    onClick={handleIndividualGenerate}
                                    disabled={generating || !selectedStudent || selectedCategories.length === 0 || (isMultiInstancePeriod && !periodNumber)}
                                    className="w-full"
                                    size="lg"
                                >
                                    {generating ? (
                                        <>
                                            <IconLoader2 className="me-2 h-5 w-5 animate-spin" />
                                            {t('generating')}
                                        </>
                                    ) : (
                                        <>
                                            <IconFileInvoice className="me-2 h-5 w-5" />
                                            {t('generateForStudent')}
                                        </>
                                    )}
                                </Button>
                                {lastGenerated && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="w-full mt-3"
                                        onClick={() => { void printFeeChallan(lastGenerated.id) }}
                                    >
                                        <IconPrinter className="me-2 h-4 w-4" />
                                        {tf('challan.print')}
                                    </Button>
                                )}
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>

            <Card className="max-w-2xl bg-blue-50 border-blue-200">
                <CardHeader>
                    <CardTitle className="text-blue-900">💡 {t('howItWorks')}</CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-blue-900 space-y-2">
                    <p>• {t('howItWorksDesc1')}</p>
                    <p>• {t('howItWorksDesc2')}</p>
                    <p>• {t('howItWorksDesc3')}</p>
                    <p>• {t('howItWorksDesc4')}</p>
                    <p>• {t('howItWorksDesc5')}</p>
                </CardContent>
            </Card>

            <div className="max-w-2xl">
                <Button variant="outline" asChild>
                    <Link href="/admin/fees/structures">
                        {t('manageStructures')} ←
                    </Link>
                </Button>
            </div>
        </div>
    )
}
