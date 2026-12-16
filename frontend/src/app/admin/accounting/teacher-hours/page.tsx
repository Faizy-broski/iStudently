'use client'

import { useState, useMemo } from 'react'
import { useCampus } from '@/context/CampusContext'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { IconLoader, IconSearch, IconClock } from '@tabler/icons-react'
import useSWR from 'swr'
import Link from 'next/link'
import * as accountingApi from '@/lib/api/accounting'
import type { TeacherWithHours } from '@/lib/api/accounting'
import { useTranslations } from 'next-intl'

export default function TeacherHoursPage() {
    const t = useTranslations('admin.accounting.teacher_hours_list')
    const tCommon = useTranslations('common')
    const { selectedCampus, loading: campusLoading } = useCampus() || {}
    const campusId = selectedCampus?.id

    const [searchQuery, setSearchQuery] = useState('')
    // The server lists every teacher (hourly-paid first); this keeps only the hourly-paid ones.
    const [hourlyOnly, setHourlyOnly] = useState(false)

    // Fetch teachers list
    const { data: teachersResponse, isLoading } = useSWR(
        campusId ? ['teacher-hours-list', campusId, hourlyOnly] : null,
        () => accountingApi.getTeachersWithHours(campusId!, hourlyOnly),
        { revalidateOnFocus: false }
    )

    const teachers: TeacherWithHours[] = useMemo(() => teachersResponse?.data || [], [teachersResponse?.data])

    // Filter teachers by search
    const filteredTeachers = useMemo(() => {
        if (!searchQuery) return teachers
        const query = searchQuery.toLowerCase()
        return teachers.filter(t => {
            const fullName = `${t.profile?.first_name || ''} ${t.profile?.last_name || ''}`.toLowerCase()
            return fullName.includes(query) || t.employee_number?.toLowerCase().includes(query)
        })
    }, [teachers, searchQuery])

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
                        <p className="text-muted-foreground text-center">{t('select_campus')}</p>
                    </CardContent>
                </Card>
            </div>
        )
    }

    return (
        <div className="container mx-auto py-6 space-y-6">
            {/* Header */}
            <div className="flex items-center gap-3">
                <IconClock className="h-8 w-8 text-[#3d8fb5]" />
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
                    <p className="text-muted-foreground">
                        {t('subtitle')}
                    </p>
                </div>
            </div>

            {/* Count and Search */}
            <Card>
                <CardContent className="pt-6">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4 flex-wrap">
                            <p className="text-sm text-muted-foreground">
                                {t('found_count', { count: filteredTeachers.length })}
                            </p>
                            <div className="flex items-center gap-2">
                                <Switch id="teacher-hours-hourly-only" checked={hourlyOnly} onCheckedChange={setHourlyOnly} />
                                <Label htmlFor="teacher-hours-hourly-only" className="text-sm cursor-pointer">{t('hourly_only')}</Label>
                            </div>
                        </div>
                        <div className="relative">
                            <Input
                                placeholder={tCommon('search')}
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-64 pe-8"
                            />
                            <IconSearch className="absolute end-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Teachers Table */}
            <Card>
                <CardContent className="pt-6">
                    {isLoading ? (
                        <div className="flex items-center justify-center py-8">
                            <IconLoader className="h-6 w-6 animate-spin text-muted-foreground" />
                        </div>
                    ) : filteredTeachers.length === 0 ? (
                        <p className="text-muted-foreground text-center py-8">{hourlyOnly ? t('empty') : t('empty_all')}</p>
                    ) : (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="text-[#3d8fb5]">{t('col_teacher')}</TableHead>
                                    <TableHead className="text-[#3d8fb5]">{t('studently_id')}</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredTeachers.map(teacher => {
                                    const fullName = `${teacher.profile?.first_name || ''} ${teacher.profile?.last_name || ''}`.trim()
                                    
                                    return (
                                        <TableRow key={teacher.id}>
                                            <TableCell>
                                                <Link 
                                                    href={`/admin/accounting/teacher-hours/${teacher.id}`}
                                                    className="text-[#3d8fb5] hover:underline"
                                                >
                                                    {fullName}
                                                </Link>
                                            </TableCell>
                                            <TableCell>{teacher.employee_number || '-'}</TableCell>
                                        </TableRow>
                                    )
                                })}
                            </TableBody>
                        </Table>
                    )}
                </CardContent>
            </Card>
        </div>
    )
}
