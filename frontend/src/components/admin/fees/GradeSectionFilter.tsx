'use client'

// Grade level + section filter for the fee pages (client request, Dec 2026: Student balances and
// Individual student fee). Same lists and cascade as the Payments page: sections narrow to the
// selected grades, and a section that no longer fits the grades is dropped.

import { useEffect, useMemo, useState } from 'react'
import useSWR from 'swr'
import { useTranslations } from 'next-intl'
import { Label } from '@/components/ui/label'
import { MultiSelectPopover } from '@/components/shared/MultiSelectPopover'
import { createClient } from '@/lib/supabase/client'

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'

interface GradeOption { id: string; name: string }
interface SectionOption { id: string; name: string; grade_level_id: string }

async function fetchList<T>(path: string): Promise<T[]> {
    const { data: { session } } = await createClient().auth.getSession()
    const res = await fetch(`${API_BASE}${path}`, { headers: { Authorization: `Bearer ${session?.access_token}` } })
    const json = await res.json()
    return json.success ? json.data : []
}

export interface GradeSectionValue {
    gradeIds: string[]
    sectionIds: string[]
}

export function GradeSectionFilter({
    campusId,
    value,
    onChange,
}: {
    campusId: string | undefined
    value: GradeSectionValue
    onChange: (next: GradeSectionValue) => void
}) {
    const t = useTranslations('fees.payments')
    const tCommon = useTranslations('common')
    const [gradeOpen, setGradeOpen] = useState(false)
    const [sectionOpen, setSectionOpen] = useState(false)

    // Same SWR keys as the Payments page, so the lists are shared.
    const { data: grades } = useSWR<GradeOption[]>(
        campusId ? ['grades-payments', campusId] : null,
        () => fetchList<GradeOption>(`/academics/grades?school_id=${campusId}`),
    )
    const { data: allSections } = useSWR<SectionOption[]>(
        campusId ? ['sections-payments', campusId] : null,
        () => fetchList<SectionOption>(`/academics/sections?school_id=${campusId}`),
    )

    const sections = useMemo(
        () => (value.gradeIds.length > 0 ? (allSections || []).filter(s => value.gradeIds.includes(s.grade_level_id)) : allSections || []),
        [allSections, value.gradeIds],
    )

    // Drop selected sections that the narrowed grade selection no longer shows.
    useEffect(() => {
        if (value.gradeIds.length === 0 || !allSections) return
        const visible = new Set(sections.map(s => s.id))
        const kept = value.sectionIds.filter(id => visible.has(id))
        if (kept.length !== value.sectionIds.length) onChange({ ...value, sectionIds: kept })
    }, [sections, value, allSections, onChange])

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
                <Label>{t('gradeLevel')}</Label>
                <MultiSelectPopover
                    options={(grades || []).map(g => ({ id: g.id, label: g.name }))}
                    selectedIds={value.gradeIds}
                    onChange={gradeIds => onChange({ ...value, gradeIds })}
                    placeholder={t('allGrades')}
                    emptyMessage={t('allGrades')}
                    open={gradeOpen}
                    onOpenChange={setGradeOpen}
                />
            </div>
            <div className="space-y-2">
                <Label>{tCommon('section')}</Label>
                <MultiSelectPopover
                    options={sections.map(s => ({ id: s.id, label: s.name }))}
                    selectedIds={value.sectionIds}
                    onChange={sectionIds => onChange({ ...value, sectionIds })}
                    placeholder={t('allSections')}
                    emptyMessage={value.gradeIds.length === 0 ? t('selectGradeFirst') : t('allSections')}
                    open={sectionOpen}
                    onOpenChange={setSectionOpen}
                />
            </div>
        </div>
    )
}
