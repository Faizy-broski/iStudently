'use client'

import { useState, useMemo } from 'react'
import { useCampus } from '@/context/CampusContext'
import { useAcademic } from '@/context/AcademicContext'
import * as feesApi from '@/lib/api/fees'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { SortableTableHead } from '@/components/ui/sortable-table-head'
import { IconLoader, IconSearch, IconUsers, IconDownload } from '@tabler/icons-react'
import { Button } from '@/components/ui/button'
import useSWR from 'swr'
import { createClient } from '@/lib/supabase/client'
import { useTranslations } from 'next-intl'
import { sortItems, useTableSort } from '@/hooks/useTableSort'
import { useSchoolSettings } from '@/hooks/useSchoolSettings'
import { feeBalance } from '@/lib/money'
import { GradeSectionFilter, type GradeSectionValue } from '@/components/admin/fees/GradeSectionFilter'

type StudentBalanceSortKey = 'student_name' | 'student_number' | 'grade_level' | 'ethnicity' | 'gender' | 'address' | 'city' | 'state' | 'zip_code' | 'total_fees' | 'amount_paid' | 'balance'

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'

interface ParentLink {
    parent_id: string
    relationship: string
    parents: {
        id: string
        address: string | null
        city: string | null
        state: string | null
        zip_code: string | null
        profiles: {
            first_name: string
            last_name: string
        }
    }
}

interface StudentBalance {
    student_id: string
    student_name: string
    student_number: string
    grade_level: string
    total_fees: number
    amount_paid: number
    balance: number
    ethnicity?: string
    gender?: string
    address?: string
    city?: string
    state?: string
    zip_code?: string
    parent_student_links?: ParentLink[]
}

interface FamilyGroup {
    familyId: string
    familyName: string
    students: StudentBalance[]
    totalBalance: number
}

// Fetch expanded student data with parent links (every page: it stopped at 500 students).
async function fetchStudentsWithParents(schoolId: string) {
    const supabase = createClient()
    const { data: { session } } = await supabase.auth.getSession()

    const all: unknown[] = []
    for (let page = 1; page <= 200; page++) {
        const params = new URLSearchParams({ school_id: schoolId, limit: '500', page: String(page) })
        const res = await fetch(`${API_BASE}/fees/payments/students?${params}`, {
            headers: { 'Authorization': `Bearer ${session?.access_token}` }
        })
        const json = await res.json()
        if (!json.success) break
        const rows: unknown[] = json.data || []
        all.push(...rows)
        if (page >= (Number(json.pagination?.totalPages) || 1) || rows.length === 0) break
    }
    return all
}

// Every fee row, page by page (the server returns at most 1,000 rows per request).
async function fetchAllStudentFees(schoolId: string, academicYear?: string) {
    const all: feesApi.StudentFee[] = []
    for (let page = 1; page <= 500; page++) {
        const res = await feesApi.getStudentFees(schoolId, {
            limit: 1000,
            page,
            ...(academicYear ? { academicYear } : {}),
        })
        const rows = res.data || []
        all.push(...rows)
        if (page >= (Number(res.pagination?.totalPages) || 1) || rows.length === 0) break
    }
    return { data: all }
}

type ViewMode = 'original' | 'expanded' | 'family'

export default function StudentBalancesPage() {
    const t = useTranslations('fees.balances')
    const tp = useTranslations('fees.payments') // for view modes and common terms
    const { selectedCampus, loading: campusLoading } = useCampus() || {}
    const { currentAcademicYear } = useAcademic()
    const tFee = useTranslations('admin.fees.page')
    const { formatCurrency: formatMoney, moneyDecimals } = useSchoolSettings()
    const schoolId = selectedCampus?.id

    const [searchQuery, setSearchQuery] = useState('')
    const [viewMode, setViewMode] = useState<ViewMode>('original')
    const [cumulativeBalance, setCumulativeBalance] = useState(false)
    // Grade / section filter (client request): matched on the student's current grade and section.
    const [classFilter, setClassFilter] = useState<GradeSectionValue>({ gradeIds: [], sectionIds: [] })
    const filtering = classFilter.gradeIds.length > 0 || classFilter.sectionIds.length > 0

    // Fetch student fees — filter by current academic year unless cumulative is checked
    const { data: feesResponse, isLoading: feesLoading } = useSWR(
        schoolId ? ['student-fees-balances', schoolId, cumulativeBalance, currentAcademicYear?.name] : null,
        () => fetchAllStudentFees(schoolId!, !cumulativeBalance ? currentAcademicYear?.name : undefined),
        { revalidateOnFocus: false }
    )

    // Fetch expanded student data with parent links
    const { data: studentsData } = useSWR(
        schoolId ? ['students-expanded', schoolId] : null,
        () => fetchStudentsWithParents(schoolId!),
        { revalidateOnFocus: false }
    )

    // Create a map of student data for quick lookup
    const studentDataMap = useMemo(() => {
        const map = new Map<string, any>()
        studentsData?.forEach((s: any) => map.set(s.id, s))
        return map
    }, [studentsData])

    // Calculate balances per student directly from fees data
    const studentBalances = useMemo(() => {
        const studentFees = feesResponse?.data || []
        if (studentFees.length === 0) return []

        const balanceMap = new Map<string, StudentBalance>()

        // Aggregate fees per student
        studentFees.forEach(fee => {
            const existing = balanceMap.get(fee.student_id)
            
            if (existing) {
                existing.total_fees += Number(fee.final_amount || 0)
                existing.amount_paid += Number(fee.amount_paid || 0)
                existing.balance = feeBalance(existing.total_fees, existing.amount_paid, moneyDecimals)
            } else {
                // Get student info from the fee record
                const studentInfo = fee.students as { student_number: string; grade_level?: string; grade_levels?: { name?: string }; profiles: { first_name: string; last_name: string } } | undefined
                const firstName = studentInfo?.profiles?.first_name || ''
                const lastName = studentInfo?.profiles?.last_name || ''
                
                // Get expanded data from students API
                const expandedData = studentDataMap.get(fee.student_id)
                const customFields = expandedData?.custom_fields || {}
                const parentLinks = expandedData?.parent_student_links || []
                
                // Get address from custom_fields or parent
                let address = customFields.address || ''
                let city = customFields.city || ''
                let state = customFields.state || ''
                let zip_code = customFields.zip_code || ''
                
                if (!address && parentLinks.length > 0) {
                    const parent = parentLinks[0]?.parents
                    address = parent?.address || ''
                    city = parent?.city || ''
                    state = parent?.state || ''
                    zip_code = parent?.zip_code || ''
                }
                
                balanceMap.set(fee.student_id, {
                    student_id: fee.student_id,
                    student_name: `${firstName} ${lastName}`.trim() || t('familyUnknown'),
                    student_number: studentInfo?.student_number || '-',
                    grade_level: studentInfo?.grade_levels?.name || studentInfo?.grade_level || '-',
                    total_fees: Number(fee.final_amount || 0),
                    amount_paid: Number(fee.amount_paid || 0),
                    balance: feeBalance(fee.final_amount, fee.amount_paid, moneyDecimals),
                    ethnicity: customFields.ethnicity,
                    gender: customFields.gender,
                    address,
                    city,
                    state,
                    zip_code,
                    parent_student_links: parentLinks
                })
            }
        })

        // Convert to array and filter by search
        return Array.from(balanceMap.values())
            .filter(sb => {
                if (!filtering) return true
                const s = studentDataMap.get(sb.student_id)
                const gradeId: string | undefined = s?.grade_levels?.id ?? s?.grade_level_id
                const sectionId: string | undefined = s?.sections?.id ?? s?.section_id
                if (classFilter.gradeIds.length > 0 && !(gradeId && classFilter.gradeIds.includes(gradeId))) return false
                if (classFilter.sectionIds.length > 0 && !(sectionId && classFilter.sectionIds.includes(sectionId))) return false
                return true
            })
            .filter(sb => {
                if (!searchQuery) return true
                const query = searchQuery.toLowerCase()
                return sb.student_name.toLowerCase().includes(query) ||
                       sb.student_number.toLowerCase().includes(query)
            })
            .sort((a, b) => a.student_name.localeCompare(b.student_name))
    }, [feesResponse, searchQuery, studentDataMap, moneyDecimals, t, filtering, classFilter])

    // Group students by family (shared parent_id)
    const familyGroups = useMemo(() => {
        if (!studentBalances.length) return []
        
        const familyMap = new Map<string, FamilyGroup>()
        const noFamily: StudentBalance[] = []
        
        studentBalances.forEach(student => {
            const parentLinks = student.parent_student_links || []
            if (parentLinks.length === 0) {
                noFamily.push(student)
                return
            }
            
            // Use first parent's ID as family identifier
            const firstParent = parentLinks[0]?.parents
            if (!firstParent) {
                noFamily.push(student)
                return
            }
            
            const familyId = parentLinks[0].parent_id
            const familyName = `${firstParent.profiles?.first_name || ''} ${firstParent.profiles?.last_name || ''}`.trim() || t('familyUnknown')
            
            if (familyMap.has(familyId)) {
                const family = familyMap.get(familyId)!
                family.students.push(student)
                family.totalBalance += student.balance
            } else {
                familyMap.set(familyId, {
                    familyId,
                    familyName,
                    students: [student],
                    totalBalance: student.balance
                })
            }
        })
        
        // Add students without family as individual groups
        noFamily.forEach(student => {
            familyMap.set(`no-family-${student.student_id}`, {
                familyId: `no-family-${student.student_id}`,
                familyName: student.student_name,
                students: [student],
                totalBalance: student.balance
            })
        })
        
        return Array.from(familyMap.values()).sort((a, b) => a.familyName.localeCompare(b.familyName))
    }, [studentBalances, t])

    const getStudentSortValue = (sb: StudentBalance, key: StudentBalanceSortKey): string | number => {
        if (key === 'balance' || key === 'total_fees' || key === 'amount_paid') return sb[key]
        return (sb[key] || '').toString().toLowerCase()
    }
    const { sorted: sortedStudentBalances, sortKey: studentSortKey, sortDir: studentSortDir, toggleSort: toggleStudentSort } =
        useTableSort<StudentBalance, StudentBalanceSortKey>(studentBalances, getStudentSortValue, 'student_name', 'asc')

    const sortedFamilyGroups = useMemo(
        () => familyGroups.map(family => ({
            ...family,
            students: sortItems(family.students, getStudentSortValue, studentSortKey, studentSortDir),
        })),
        [familyGroups, studentSortKey, studentSortDir]
    )

    // Amounts use the campus currency's decimals (3 for LYD).
    const formatCurrency = (amount: number) => String(formatMoney(amount))
    // A negative balance means the student paid more than owed: show it as credit.
    const formatBalance = (amount: number) => {
        const f = 10 ** moneyDecimals
        const rounded = Math.round(amount * f) / f
        return rounded < 0 ? `${formatCurrency(-rounded)} (${tFee('credit')})` : formatCurrency(rounded)
    }

    // Get balance color based on payment status
    const getBalanceColor = (sb: StudentBalance) => {
        if (sb.amount_paid === 0 && sb.total_fees > 0) return 'text-red-600'
        if (sb.amount_paid === sb.total_fees && sb.total_fees > 0) return 'text-green-600'
        return ''
    }

    // Calculate total balance
    const totalBalance = useMemo(() => {
        return studentBalances.reduce((sum, sb) => sum + sb.balance, 0)
    }, [studentBalances])
    const totalFeesSum = useMemo(() => studentBalances.reduce((sum, sb) => sum + sb.total_fees, 0), [studentBalances])
    const totalPaidSum = useMemo(() => studentBalances.reduce((sum, sb) => sum + sb.amount_paid, 0), [studentBalances])

    // Handle export
    const handleExport = () => {
        if (!studentBalances.length) return
        
        const headers = viewMode === 'expanded' 
            ? [t('th_student'), t('th_studentId'), t('gradeLevel'), t('th_ethnicity'), t('th_gender'), t('th_address'), t('th_city'), t('th_state'), t('th_zip'), t('th_totalFees'), t('th_paid'), t('th_balance')]
            : [t('th_student'), t('th_studentId'), t('gradeLevel'), t('th_totalFees'), t('th_paid'), t('th_balance')]
        
        const rows = sortedStudentBalances.map(sb => {
            const baseRow = [sb.student_name, sb.student_number, sb.grade_level]
            if (viewMode === 'expanded') {
                return [...baseRow, sb.ethnicity || '', sb.gender || '', sb.address || '', sb.city || '', sb.state || '', sb.zip_code || '', formatCurrency(sb.total_fees), formatCurrency(sb.amount_paid), formatBalance(sb.balance)]
            }
            return [...baseRow, formatCurrency(sb.total_fees), formatCurrency(sb.amount_paid), formatBalance(sb.balance)]
        })
        
        // Amounts carry thousands separators: quote every cell.
        const cell = (v: string) => `"${String(v).replace(/"/g, '""')}"`
        const csvContent = [headers.map(cell).join(','), ...rows.map(r => r.map(cell).join(','))].join('\n')

        // UTF-8 BOM — without it, Excel opens this CSV using the system ANSI
        // codepage instead of UTF-8, garbling any Arabic/non-Latin value.
        const blob = new Blob(['﻿' + csvContent], { type: 'text/csv;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = 'student_balances.csv'
        a.click()
        URL.revokeObjectURL(url)
    }

    if (campusLoading) {
        return (
            <div className="flex items-center justify-center h-64">
                <IconLoader className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
        )
    }

    if (!selectedCampus) {
        return (
            <div className="container mx-auto py-6">
                <Card>
                    <CardContent className="pt-6">
                        <p className="text-muted-foreground text-center">{t('selectCampus')}</p>
                    </CardContent>
                </Card>
            </div>
        )
    }

    // The grade/section of each student comes from the students list: wait for it when filtering.
    const isLoading = feesLoading || (filtering && !studentsData)

    return (
        <div className="container mx-auto py-6 space-y-6">
            {/* Header */}
            <div>
                <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
                <p className="text-muted-foreground">
                    {t('subtitle', { campusName: selectedCampus.name })}
                </p>
            </div>

            {/* Cumulative Balance Checkbox */}
            <div className="flex items-center gap-2">
                <Checkbox
                    id="cumulative-balance"
                    checked={cumulativeBalance}
                    onCheckedChange={(checked) => setCumulativeBalance(checked === true)}
                />
                <label htmlFor="cumulative-balance" className="text-sm cursor-pointer select-none">
                    {t('cumulativeBalance')}
                </label>
            </div>

            <GradeSectionFilter campusId={schoolId} value={classFilter} onChange={setClassFilter} />

            {/* View Toggle */}
            <div className="flex gap-2 text-sm">
                <button
                    onClick={() => setViewMode('original')}
                    className={`hover:underline ${viewMode === 'original' ? 'text-[#3d8fb5] font-semibold' : 'text-gray-600'}`}
                >
                    {t('viewOriginal')}
                </button>
                <span>|</span>
                <button
                    onClick={() => setViewMode('expanded')}
                    className={`hover:underline ${viewMode === 'expanded' ? 'text-[#3d8fb5] font-semibold' : 'text-gray-600'}`}
                >
                    {t('viewExpanded')}
                </button>
                <span>|</span>
                <button
                    onClick={() => setViewMode('family')}
                    className={`hover:underline ${viewMode === 'family' ? 'text-[#3d8fb5] font-semibold' : 'text-gray-600'}`}
                >
                    {t('groupByFamily')}
                </button>
            </div>

            {/* Student Count and Search */}
            <Card>
                <CardContent className="pt-6">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <p className="text-sm text-muted-foreground">
                                {viewMode === 'family' 
                                    ? t('foundFamilies', { count: familyGroups.length, studentCount: studentBalances.length })
                                    : t('foundStudentsCount', { count: studentBalances.length })
                                }
                            </p>
                            <Button 
                                variant="ghost" 
                                size="sm" 
                                className="p-1 h-auto"
                                onClick={handleExport}
                                title={t('exportCSV')}
                            >
                                <IconDownload className="h-5 w-5 text-gray-700" />
                            </Button>
                        </div>
                        <div className="relative">
                            <Input
                                placeholder={tp('searchStudent')}
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-64 pe-8"
                            />
                            <IconSearch className="absolute end-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Student Balances Table */}
            <Card>
                <CardContent className="pt-6">
                    {isLoading ? (
                        <div className="flex items-center justify-center py-8">
                            <IconLoader className="h-6 w-6 animate-spin text-muted-foreground" />
                        </div>
                    ) : studentBalances.length === 0 ? (
                        <p className="text-muted-foreground text-center py-8">{t('noStudents')}</p>
                    ) : viewMode === 'family' ? (
                        // Family View
                        <div className="space-y-4">
                            {sortedFamilyGroups.map(family => (
                                <div key={family.familyId} className="border rounded-lg overflow-hidden">
                                    <div className="bg-[#3d8fb5] text-white px-4 py-2 flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            <IconUsers className="h-4 w-4" />
                                            <span className="font-semibold">{t('familyPrefix', { name: family.familyName })}</span>
                                            <span className="text-sm opacity-80">({family.students.length} {tp('student')})</span>
                                        </div>
                                        <span className="font-semibold">{tp('balance')}: {formatBalance(family.totalBalance)}</span>
                                    </div>
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <SortableTableHead className="text-[#3d8fb5]" label={t('th_student')} sortKey="student_name" activeKey={studentSortKey} direction={studentSortDir} onSort={key => toggleStudentSort(key, 'asc')} />
                                                <SortableTableHead className="text-[#3d8fb5]" label={t('th_studentId')} sortKey="student_number" activeKey={studentSortKey} direction={studentSortDir} onSort={key => toggleStudentSort(key, 'asc')} />
                                                <SortableTableHead className="text-[#3d8fb5]" label={tp('gradeLevel')} sortKey="grade_level" activeKey={studentSortKey} direction={studentSortDir} onSort={key => toggleStudentSort(key, 'asc')} />
                                                <TableHead className="text-[#3d8fb5]">{t('th_relationship')}</TableHead>
                                                <SortableTableHead className="text-[#3d8fb5]" label={t('th_totalFees')} sortKey="total_fees" activeKey={studentSortKey} direction={studentSortDir} onSort={key => toggleStudentSort(key, 'desc')} align="right" />
                                                <SortableTableHead className="text-[#3d8fb5]" label={t('th_paid')} sortKey="amount_paid" activeKey={studentSortKey} direction={studentSortDir} onSort={key => toggleStudentSort(key, 'desc')} align="right" />
                                                <SortableTableHead className="text-[#3d8fb5]" label={t('th_balance')} sortKey="balance" activeKey={studentSortKey} direction={studentSortDir} onSort={key => toggleStudentSort(key, 'desc')} align="right" />
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {family.students.map(sb => (
                                                <TableRow key={sb.student_id}>
                                                    <TableCell>{sb.student_name}</TableCell>
                                                    <TableCell>{sb.student_number}</TableCell>
                                                    <TableCell>{sb.grade_level}</TableCell>
                                                    <TableCell className="capitalize">
                                                        {sb.parent_student_links?.[0]?.relationship || '-'}
                                                    </TableCell>
                                                    <TableCell className="text-end">{formatCurrency(sb.total_fees)}</TableCell>
                                                    <TableCell className="text-end">{formatCurrency(sb.amount_paid)}</TableCell>
                                                    <TableCell className={`text-end ${getBalanceColor(sb)}`}>
                                                        {formatBalance(sb.balance)}
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>
                            ))}
                            {/* Grand Total Row */}
                            <div className="bg-muted/50 px-4 py-3 rounded-lg flex justify-between items-center font-semibold">
                                <span>{t('grandTotal', { count: studentBalances.length })}</span>
                                <span>{t('th_balance')}: {formatBalance(totalBalance)}</span>
                            </div>
                        </div>
                    ) : (
                        // Original or Expanded View
                         <Table>
                             <TableHeader>
                                 <TableRow>
                                     <SortableTableHead className="text-[#3d8fb5]" label={t('th_student')} sortKey="student_name" activeKey={studentSortKey} direction={studentSortDir} onSort={key => toggleStudentSort(key, 'asc')} />
                                     <SortableTableHead className="text-[#3d8fb5]" label={t('th_studentId')} sortKey="student_number" activeKey={studentSortKey} direction={studentSortDir} onSort={key => toggleStudentSort(key, 'asc')} />
                                     <SortableTableHead className="text-[#3d8fb5]" label={tp('gradeLevel')} sortKey="grade_level" activeKey={studentSortKey} direction={studentSortDir} onSort={key => toggleStudentSort(key, 'asc')} />
                                     {viewMode === 'expanded' && (
                                         <>
                                             <SortableTableHead className="text-[#3d8fb5]" label={t('th_ethnicity')} sortKey="ethnicity" activeKey={studentSortKey} direction={studentSortDir} onSort={key => toggleStudentSort(key, 'asc')} />
                                             <SortableTableHead className="text-[#3d8fb5]" label={t('th_gender')} sortKey="gender" activeKey={studentSortKey} direction={studentSortDir} onSort={key => toggleStudentSort(key, 'asc')} />
                                             <SortableTableHead className="text-[#3d8fb5]" label={t('th_address')} sortKey="address" activeKey={studentSortKey} direction={studentSortDir} onSort={key => toggleStudentSort(key, 'asc')} />
                                             <SortableTableHead className="text-[#3d8fb5]" label={t('th_city')} sortKey="city" activeKey={studentSortKey} direction={studentSortDir} onSort={key => toggleStudentSort(key, 'asc')} />
                                             <SortableTableHead className="text-[#3d8fb5]" label={t('th_state')} sortKey="state" activeKey={studentSortKey} direction={studentSortDir} onSort={key => toggleStudentSort(key, 'asc')} />
                                             <SortableTableHead className="text-[#3d8fb5]" label={t('th_zip')} sortKey="zip_code" activeKey={studentSortKey} direction={studentSortDir} onSort={key => toggleStudentSort(key, 'asc')} />
                                         </>
                                     )}
                                     <SortableTableHead className="text-[#3d8fb5]" label={t('th_totalFees')} sortKey="total_fees" activeKey={studentSortKey} direction={studentSortDir} onSort={key => toggleStudentSort(key, 'desc')} align="right" />
                                     <SortableTableHead className="text-[#3d8fb5]" label={t('th_paid')} sortKey="amount_paid" activeKey={studentSortKey} direction={studentSortDir} onSort={key => toggleStudentSort(key, 'desc')} align="right" />
                                     <SortableTableHead className="text-[#3d8fb5]" label={t('th_balance')} sortKey="balance" activeKey={studentSortKey} direction={studentSortDir} onSort={key => toggleStudentSort(key, 'desc')} align="right" />
                                 </TableRow>
                             </TableHeader>
                            <TableBody>
                                {sortedStudentBalances.map(sb => (
                                    <TableRow key={sb.student_id}>
                                        <TableCell>{sb.student_name}</TableCell>
                                        <TableCell>{sb.student_number}</TableCell>
                                        <TableCell>{sb.grade_level}</TableCell>
                                        {viewMode === 'expanded' && (
                                            <>
                                                <TableCell>{sb.ethnicity || '-'}</TableCell>
                                                <TableCell>{sb.gender || '-'}</TableCell>
                                                <TableCell>{sb.address || '-'}</TableCell>
                                                <TableCell>{sb.city || '-'}</TableCell>
                                                <TableCell>{sb.state || '-'}</TableCell>
                                                <TableCell>{sb.zip_code || '-'}</TableCell>
                                            </>
                                        )}
                                        <TableCell className="text-end">{formatCurrency(sb.total_fees)}</TableCell>
                                        <TableCell className="text-end">{formatCurrency(sb.amount_paid)}</TableCell>
                                        <TableCell className={`text-end ${getBalanceColor(sb)}`}>
                                            {formatBalance(sb.balance)}
                                        </TableCell>
                                    </TableRow>
                                ))}
                                {/* Total Row */}
                                <TableRow className="font-semibold bg-muted/50">
                                    {/* Sums per column; the last one is the balance (it was labelled «total fees»). */}
                                    <TableCell colSpan={viewMode === 'expanded' ? 9 : 3}>{t('totalsRow')}</TableCell>
                                    <TableCell className="text-end">{formatCurrency(totalFeesSum)}</TableCell>
                                    <TableCell className="text-end">{formatCurrency(totalPaidSum)}</TableCell>
                                    <TableCell className="text-end">
                                        {formatBalance(totalBalance)}
                                    </TableCell>
                                </TableRow>
                            </TableBody>
                        </Table>
                    )}
                </CardContent>
            </Card>
        </div>
    )
}
