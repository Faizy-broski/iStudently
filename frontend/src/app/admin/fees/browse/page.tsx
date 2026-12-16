'use client'

import { useState, useEffect } from 'react'
import { useAuth } from '@/context/AuthContext'
import { useCampus } from '@/context/CampusContext'
import { getFeesByGrade, StudentFee } from '@/lib/api/fees'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Skeleton } from '@/components/ui/skeleton'
import { IconFilter, IconAdjustments, IconFileText, IconUser } from '@tabler/icons-react'
import Link from 'next/link'
import FeeAdjustmentModal from '@/components/admin/FeeAdjustmentModal'
import { FeeDueDateBadge } from '@/components/shared/FeeDueDateBadge'
import FeeChallanModal from '@/components/admin/FeeChallanModal'
import useSWR from 'swr'
import { useLocale, useTranslations } from 'next-intl'
import { useSchoolSettings } from '@/hooks/useSchoolSettings'
import { useFeeLabels } from '@/lib/fee-labels'
import { jgDate } from '@/lib/jahbadh-dates'

interface GradeLevel {
    id: string
    name: string
    order_index: number
}

interface Section {
    id: string
    name: string
    grade_level_id: string
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'

export default function BrowseFeesByGradePage() {
    const { profile } = useAuth()
    const { selectedCampus } = useCampus()
    const t = useTranslations('fees.browse')
    const tf = useTranslations('fees')
    const locale = useLocale()
    const { formatCurrency: formatMoney } = useSchoolSettings()
    const { statusLabel } = useFeeLabels()
    // The backend now allows fee records to be queried for a campus other
    // than the admin's own home school (validateCampusAccess), so this uses
    // the same campus-aware id as grades/sections below instead of always
    // the admin's home school.
    const schoolId = selectedCampus?.id || profile?.school_id || ''
    const gradeScopeId = schoolId

    const [gradeLevelId, setGradeLevelId] = useState<string>('all')
    const [sectionId, setSectionId] = useState<string>('all')
    const [feeMonth, setFeeMonth] = useState<string>('all')
    const [statusFilter, setStatusFilter] = useState<string>('all')
    const [page, setPage] = useState(1)

    const [feesData, setFeesData] = useState<{ data: StudentFee[]; pagination: any } | null>(null)
    const [loading, setLoading] = useState(false)

    // Modal states
    const [selectedFee, setSelectedFee] = useState<StudentFee | null>(null)
    const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false)
    const [isChallanModalOpen, setIsChallanModalOpen] = useState(false)
    const [challanFeeId, setChallanFeeId] = useState<string | null>(null)

    // Fetch grade levels
    const { data: gradeLevels } = useSWR<GradeLevel[]>(
        gradeScopeId ? `grade-levels-${gradeScopeId}` : null,
        async () => {
            const { createClient } = await import('@/lib/supabase/client')
            const token = (await createClient().auth.getSession()).data.session?.access_token
            const res = await fetch(`${API_BASE}/academics/grades?school_id=${gradeScopeId}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            })
            const json = await res.json()
            return json.success ? json.data : []
        }
    )

    // Fetch sections for selected grade
    const { data: sections } = useSWR<Section[]>(
        gradeLevelId && gradeLevelId !== 'all' ? `sections-${gradeLevelId}` : null,
        async () => {
            const { createClient } = await import('@/lib/supabase/client')
            const token = (await createClient().auth.getSession()).data.session?.access_token
            const res = await fetch(`${API_BASE}/academics/sections?grade_level_id=${gradeLevelId}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            })
            const json = await res.json()
            return json.success ? json.data : []
        }
    )

    useEffect(() => {
        if (schoolId) {
            loadFees()
        }
    }, [schoolId, gradeLevelId, sectionId, feeMonth, statusFilter, page])

    const loadFees = async () => {
        setLoading(true)
        try {
            const data = await getFeesByGrade({
                schoolId: schoolId || undefined,
                gradeLevelId: gradeLevelId === 'all' ? undefined : gradeLevelId,
                sectionId: sectionId === 'all' ? undefined : sectionId,
                feeMonth: feeMonth === 'all' ? undefined : feeMonth,
                status: statusFilter === 'all' ? undefined : statusFilter,
                page,
                limit: 30
            })
            setFeesData(data)
        } catch (error) {
            console.error('Failed to load fees:', error)
        } finally {
            setLoading(false)
        }
    }

    const getStatusBadge = (status: string) => {
        const variants: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
            pending: 'secondary',
            partial: 'outline',
            paid: 'default',
            overdue: 'destructive',
            waived: 'secondary'
        }
        return <Badge variant={variants[status] || 'secondary'}>{statusLabel(status)}</Badge>
    }

    const formatCurrency = (amount: number) => formatMoney(amount || 0)

    const handleAdjustFee = (fee: StudentFee) => {
        setSelectedFee(fee)
        setIsAdjustModalOpen(true)
    }

    const handleViewChallan = (feeId: string) => {
        setChallanFeeId(feeId)
        setIsChallanModalOpen(true)
    }

    // Generate month options (last 12 months)
    const getMonthOptions = () => {
        const months = []
        const now = new Date()
        for (let i = 0; i < 12; i++) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
            const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
            const label = d.toLocaleDateString(locale === 'ar' ? 'ar-LY' : 'en-GB', { month: 'long', year: 'numeric', numberingSystem: 'latn' })
            months.push({ value, label })
        }
        return months
    }

    return (
        <div className="container mx-auto py-6 space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold">{t('title')}</h1>
                    <p className="text-muted-foreground">{t('subtitle')}</p>
                </div>
            </div>

            {/* Filters */}
            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                        <IconFilter className="h-5 w-5" />
                        {t('filters')}
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="flex flex-wrap gap-4">
                        <Select value={gradeLevelId} onValueChange={(v) => { setGradeLevelId(v); setSectionId('all') }}>
                            <SelectTrigger className="w-[180px]">
                                <SelectValue placeholder={t('gradeLevel')} />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">{t('allGrades')}</SelectItem>
                                {gradeLevels?.map((grade) => (
                                    <SelectItem key={grade.id} value={grade.id}>{grade.name}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>

                        <Select value={sectionId} onValueChange={setSectionId} disabled={gradeLevelId === 'all'}>
                            <SelectTrigger className="w-[150px]">
                                <SelectValue placeholder={t('section')} />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">{t('allSections')}</SelectItem>
                                {sections?.map((section) => (
                                    <SelectItem key={section.id} value={section.id}>{section.name}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>

                        <Select value={feeMonth} onValueChange={setFeeMonth}>
                            <SelectTrigger className="w-[180px]">
                                <SelectValue placeholder={t('month')} />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">{t('allMonths')}</SelectItem>
                                {getMonthOptions().map((month) => (
                                    <SelectItem key={month.value} value={month.value}>{month.label}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>

                        <Select value={statusFilter} onValueChange={setStatusFilter}>
                            <SelectTrigger className="w-[150px]">
                                <SelectValue placeholder={tf('payments.th_status')} />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">{t('allStatus')}</SelectItem>
                                <SelectItem value="pending">{tf('statusPending')}</SelectItem>
                                <SelectItem value="partial">{tf('statusPartial')}</SelectItem>
                                <SelectItem value="paid">{tf('statusPaid')}</SelectItem>
                                <SelectItem value="overdue">{tf('statusOverdue')}</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </CardContent>
            </Card>

            {/* Fee Records */}
            <Card>
                <CardHeader>
                    <CardTitle>{t('records')}</CardTitle>
                    <CardDescription>
                        {t('recordsCount', { count: feesData?.pagination?.total || 0 })}
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    {loading ? (
                        <div className="space-y-2">
                            {[...Array(5)].map((_, i) => (
                                <Skeleton key={i} className="h-12 w-full" />
                            ))}
                        </div>
                    ) : (
                        <div className="rounded-md border">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>{tf('payments.student')}</TableHead>
                                        <TableHead>{t('month')}</TableHead>
                                        <TableHead>{tf('challan.amount')}</TableHead>
                                        <TableHead>{tf('payments.amountPaid')}</TableHead>
                                        <TableHead>{tf('payments.balance')}</TableHead>
                                        <TableHead>{tf('structures.dueDate')}</TableHead>
                                        <TableHead>{tf('payments.th_status')}</TableHead>
                                        <TableHead className="text-end">{tf('structures.actions')}</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {feesData?.data?.length === 0 ? (
                                        <TableRow>
                                            <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                                                {t('noRecords')}
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        feesData?.data?.map((fee) => (
                                            <TableRow key={fee.id}>
                                                <TableCell className="font-medium">
                                                    {fee.students?.profiles?.first_name} {fee.students?.profiles?.last_name}
                                                    <span className="block text-xs text-muted-foreground">
                                                        {fee.students?.student_number}
                                                    </span>
                                                </TableCell>
                                                <TableCell>{(fee as any).fee_month || '-'}</TableCell>
                                                <TableCell>{formatCurrency(fee.final_amount)}</TableCell>
                                                <TableCell className="text-green-600">{formatCurrency(fee.amount_paid)}</TableCell>
                                                <TableCell className="text-red-600">
                                                    {formatCurrency(fee.final_amount - fee.amount_paid)}
                                                </TableCell>
                                                <TableCell>
                                                    <div className="flex flex-col gap-1">
                                                        <span>{jgDate(fee.due_date)}</span>
                                                        <FeeDueDateBadge dueDate={fee.due_date} status={fee.status} />
                                                    </div>
                                                </TableCell>
                                                <TableCell>{getStatusBadge(fee.status)}</TableCell>
                                                <TableCell className="text-end">
                                                    <div className="flex gap-1 justify-end">
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            asChild
                                                            title={tf('balances.viewStudentHistory')}
                                                        >
                                                            <Link href={`/admin/students/${fee.student_id}/fees`}>
                                                                <IconUser className="h-4 w-4" />
                                                            </Link>
                                                        </Button>
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={() => handleAdjustFee(fee)}
                                                            title={tf('balances.adjustFee')}
                                                        >
                                                            <IconAdjustments className="h-4 w-4" />
                                                        </Button>
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={() => handleViewChallan(fee.id)}
                                                            title={tf('balances.viewChallan')}
                                                        >
                                                            <IconFileText className="h-4 w-4" />
                                                        </Button>
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    )}
                                </TableBody>
                            </Table>
                        </div>
                    )}

                    {/* Pagination */}
                    {feesData?.pagination && feesData.pagination.totalPages > 1 && (
                        <div className="flex items-center justify-between">
                            <p className="text-sm text-muted-foreground">
                                {tf('overrides.pageOf', { current: page, total: feesData.pagination.totalPages })}
                            </p>
                            <div className="flex gap-2">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setPage(p => Math.max(1, p - 1))}
                                    disabled={page === 1}
                                >
                                    {tf('overrides.previous')}
                                </Button>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setPage(p => p + 1)}
                                    disabled={page >= feesData.pagination.totalPages}
                                >
                                    {tf('overrides.next')}
                                </Button>
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* Modals */}
            {selectedFee && (
                <FeeAdjustmentModal
                    isOpen={isAdjustModalOpen}
                    onClose={() => {
                        setIsAdjustModalOpen(false)
                        setSelectedFee(null)
                    }}
                    fee={selectedFee}
                    onAdjusted={loadFees}
                    schoolId={schoolId || undefined}
                />
            )}

            {challanFeeId && schoolId && (
                <FeeChallanModal
                    isOpen={isChallanModalOpen}
                    onClose={() => {
                        setIsChallanModalOpen(false)
                        setChallanFeeId(null)
                    }}
                    feeId={challanFeeId}
                    schoolId={schoolId}
                />
            )}
        </div>
    )
}
