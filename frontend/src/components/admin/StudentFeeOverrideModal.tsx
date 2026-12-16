'use client'

import { useState, useEffect } from 'react'
import { X, AlertCircle, DollarSign, Edit2, Trash2, Plus } from 'lucide-react'
import { toast } from 'sonner'
import {
    createStudentFeeOverride,
    getStudentFeeOverrides,
    updateStudentFeeOverride,
    deleteStudentFeeOverride,
    StudentFeeOverride,
    FeeCategory,
    getFeeCategories
} from '@/lib/api/fees'
import { createClient } from '@/lib/supabase/client'
import { useTranslations } from 'next-intl'
import { useSchoolSettings } from '@/hooks/useSchoolSettings'

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'

interface Student {
    id: string
    student_number?: string
    profile?: { first_name: string; last_name: string }
    profiles?: { first_name: string; last_name: string }
    grade_level?: string
    grade_levels?: { name: string }
}

interface AcademicYear {
    id: string
    name: string
    is_current: boolean
}

interface StudentFeeOverrideModalProps {
    isOpen: boolean
    onClose: () => void
    student: Student
    schoolId: string
    onUpdated?: () => void
}

export default function StudentFeeOverrideModal({
    isOpen,
    onClose,
    student,
    schoolId,
    onUpdated
}: StudentFeeOverrideModalProps) {
    const t = useTranslations('fees.overrideModal')
    const to = useTranslations('fees.overrides')
    const tc = useTranslations('common')
    const { formatCurrency, amountStep } = useSchoolSettings()
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [overrides, setOverrides] = useState<StudentFeeOverride[]>([])
    const [loadingOverrides, setLoadingOverrides] = useState(false)
    const [feeCategories, setFeeCategories] = useState<FeeCategory[]>([])
    const [academicYears, setAcademicYears] = useState<AcademicYear[]>([])
    const [loadingData, setLoadingData] = useState(false)

    // Form state
    const [isAdding, setIsAdding] = useState(false)
    const [editingId, setEditingId] = useState<string | null>(null)
    const [selectedCategoryId, setSelectedCategoryId] = useState<string>('')
    const [selectedAcademicYear, setSelectedAcademicYear] = useState<string>('')
    const [overrideAmount, setOverrideAmount] = useState<string>('')
    const [reason, setReason] = useState('')

    useEffect(() => {
        if (isOpen && student && schoolId) {
            loadData()
            loadOverrides()
        }
    }, [isOpen, student, schoolId])

    const loadData = async () => {
        setLoadingData(true)
        try {
            // Load fee categories
            const categories = await getFeeCategories(schoolId)
            setFeeCategories(categories)

            // Load academic years
            const supabase = createClient()
            const token = (await supabase.auth.getSession()).data.session?.access_token
            const res = await fetch(`${API_BASE}/academics/academic-years?school_id=${schoolId}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            })
            const json = await res.json()
            if (json.success) {
                setAcademicYears(json.data || [])
                // Set default to current academic year
                const currentYear = json.data?.find((y: AcademicYear) => y.is_current)
                if (currentYear) {
                    setSelectedAcademicYear(currentYear.name)
                }
            }
        } catch (error) {
            console.error('Failed to load data:', error)
        } finally {
            setLoadingData(false)
        }
    }

    const loadOverrides = async () => {
        setLoadingOverrides(true)
        try {
            const data = await getStudentFeeOverrides(student.id, schoolId)
            setOverrides(data)
        } catch (error: any) {
            console.error('Failed to load overrides:', error)
            toast.error(t('loadFailed'))
        } finally {
            setLoadingOverrides(false)
        }
    }

    const resetForm = () => {
        setSelectedCategoryId('')
        setOverrideAmount('')
        setReason('')
        setIsAdding(false)
        setEditingId(null)
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()

        if (!selectedCategoryId || !selectedAcademicYear || !overrideAmount) {
            toast.error(t('fillRequired'))
            return
        }

        const amount = parseFloat(overrideAmount)
        if (isNaN(amount) || amount < 0) {
            toast.error(t('invalidAmount'))
            return
        }

        setIsSubmitting(true)
        try {
            if (editingId) {
                await updateStudentFeeOverride(editingId, {
                    school_id: schoolId,
                    override_amount: amount,
                    reason: reason.trim() || undefined
                })
                toast.success(t('updated'))
            } else {
                await createStudentFeeOverride({
                    school_id: schoolId,
                    student_id: student.id,
                    fee_category_id: selectedCategoryId,
                    academic_year: selectedAcademicYear,
                    override_amount: amount,
                    reason: reason.trim() || undefined
                })
                toast.success(t('created'))
            }
            resetForm()
            loadOverrides()
            onUpdated?.()
        } catch (error: any) {
            toast.error(error.message || t('saveFailed'))
        } finally {
            setIsSubmitting(false)
        }
    }

    const handleEdit = (override: StudentFeeOverride) => {
        setEditingId(override.id)
        setSelectedCategoryId(override.fee_category_id)
        setSelectedAcademicYear(override.academic_year)
        setOverrideAmount(override.override_amount.toString())
        setReason(override.reason || '')
        setIsAdding(true)
    }

    const handleDelete = async (overrideId: string) => {
        if (!confirm(t('deleteConfirm'))) return

        try {
            await deleteStudentFeeOverride(overrideId, schoolId)
            toast.success(t('deleted'))
            loadOverrides()
            onUpdated?.()
        } catch (error: any) {
            toast.error(error.message || t('deleteFailed'))
        }
    }

    const handleToggleActive = async (override: StudentFeeOverride) => {
        try {
            await updateStudentFeeOverride(override.id, {
                school_id: schoolId,
                is_active: !override.is_active
            })
            toast.success(override.is_active ? t('deactivated') : t('activated'))
            loadOverrides()
            onUpdated?.()
        } catch (error: any) {
            toast.error(error.message || t('updateFailed'))
        }
    }

    if (!isOpen) return null

    // Handle both profile and profiles data formats
    const studentProfile = student.profile || student.profiles
    const studentName = studentProfile 
        ? `${studentProfile.first_name} ${studentProfile.last_name}`
        : t('unknownStudent')
    
    // Handle both grade_level (string) and grade_levels (object) formats
    const gradeName = student.grade_levels?.name || student.grade_level

    // Filter out categories that already have overrides for this academic year (unless editing)
    const availableCategories = feeCategories.filter(cat => {
        if (editingId) {
            const editingOverride = overrides.find(o => o.id === editingId)
            if (editingOverride?.fee_category_id === cat.id) return true
        }
        return !overrides.some(
            o => o.fee_category_id === cat.id &&
                o.academic_year === selectedAcademicYear &&
                o.id !== editingId
        )
    })

    return (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <div className="bg-white dark:bg-gray-800 dark:border dark:border-gray-700 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
                {/* Header */}
                <div className="flex items-center justify-between p-6 border-b dark:border-gray-700 bg-gradient-to-r from-emerald-600 to-teal-600 rounded-t-xl">
                    <div className="text-white">
                        <h2 className="text-xl font-semibold">{t('title')}</h2>
                        <p className="text-sm text-white/80 mt-1">{studentName}</p>
                        {gradeName && (
                            <p className="text-xs text-white/60">{gradeName}</p>
                        )}
                    </div>
                    <button onClick={onClose} className="text-white/80 hover:text-white transition-colors">
                        <X size={24} />
                    </button>
                </div>

                {/* Content */}
                <div className="p-6">
                    {/* Info Banner */}
                    <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-4 mb-6">
                        <div className="flex items-start gap-3">
                            <AlertCircle className="text-blue-600 dark:text-blue-400 mt-0.5" size={18} />
                            <div className="text-sm text-blue-700 dark:text-blue-300">
                                <p className="font-medium">{t('bannerTitle')}</p>
                                <p className="mt-1 text-blue-600 dark:text-blue-400">
                                    {t('bannerDesc')}
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Existing Overrides */}
                    <div className="mb-6">
                        <div className="flex items-center justify-between mb-3">
                            <h3 className="text-sm font-medium text-gray-700 dark:text-gray-200">
                                {t('current')}
                            </h3>
                            {!isAdding && (
                                <button
                                    onClick={() => setIsAdding(true)}
                                    className="flex items-center gap-1 text-sm text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300"
                                >
                                    <Plus size={16} />
                                    {t('add')}
                                </button>
                            )}
                        </div>

                        {loadingOverrides ? (
                            <div className="text-center py-4 text-gray-500 dark:text-gray-400">
                                {t('loading')}
                            </div>
                        ) : overrides.length === 0 ? (
                            <div className="text-center py-6 text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                                <DollarSign className="mx-auto mb-2 opacity-50" size={24} />
                                <p>{t('none')}</p>
                            </div>
                        ) : (
                            <div className="space-y-2">
                                {overrides.map((override) => (
                                    <div
                                        key={override.id}
                                        className={`bg-gray-50 dark:bg-gray-700/50 p-4 rounded-lg border dark:border-gray-600 ${
                                            !override.is_active ? 'opacity-60' : ''
                                        }`}
                                    >
                                        <div className="flex items-start justify-between">
                                            <div>
                                                <div className="flex items-center gap-2">
                                                    <p className="font-medium text-gray-900 dark:text-gray-100">
                                                        {override.fee_categories?.name || t('unknownCategory')}
                                                    </p>
                                                    {!override.is_active && (
                                                        <span className="text-xs bg-gray-200 dark:bg-gray-600 text-gray-600 dark:text-gray-300 px-2 py-0.5 rounded">
                                                            {t('inactive')}
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                                                    {override.academic_year}
                                                </p>
                                                {override.reason && (
                                                    <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                                                        {override.reason}
                                                    </p>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-3">
                                                <p className="font-semibold text-emerald-600 dark:text-emerald-400">
                                                    {formatCurrency(override.override_amount)}
                                                </p>
                                                <div className="flex items-center gap-1">
                                                    <button
                                                        onClick={() => handleEdit(override)}
                                                        className="p-1 text-gray-400 hover:text-blue-600 dark:hover:text-blue-400"
                                                        title={t('edit')}
                                                    >
                                                        <Edit2 size={16} />
                                                    </button>
                                                    <button
                                                        onClick={() => handleToggleActive(override)}
                                                        className={`p-1 text-gray-400 hover:text-yellow-600 dark:hover:text-yellow-400`}
                                                        title={override.is_active ? t('deactivate') : t('activate')}
                                                    >
                                                        {override.is_active ? (
                                                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                                <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/>
                                                                <line x1="1" y1="1" x2="23" y2="23"/>
                                                            </svg>
                                                        ) : (
                                                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                                                                <circle cx="12" cy="12" r="3"/>
                                                            </svg>
                                                        )}
                                                    </button>
                                                    <button
                                                        onClick={() => handleDelete(override.id)}
                                                        className="p-1 text-gray-400 hover:text-red-600 dark:hover:text-red-400"
                                                        title={t('delete')}
                                                    >
                                                        <Trash2 size={16} />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Add/Edit Form */}
                    {isAdding && (
                        <form onSubmit={handleSubmit} className="border-t dark:border-gray-700 pt-6">
                            <h3 className="text-sm font-medium text-gray-700 dark:text-gray-200 mb-4">
                                {editingId ? t('editTitle') : t('newTitle')}
                            </h3>

                            <div className="grid grid-cols-2 gap-4 mb-4">
                                {/* Academic Year */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-2">
                                        {to('academicYear')} <span className="text-red-500">*</span>
                                    </label>
                                    <select
                                        value={selectedAcademicYear}
                                        onChange={(e) => setSelectedAcademicYear(e.target.value)}
                                        className="w-full px-4 py-2 border dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 dark:bg-gray-700 dark:text-gray-100"
                                        required
                                        disabled={!!editingId}
                                    >
                                        <option value="">{t('selectYear')}</option>
                                        {academicYears.map((year) => (
                                            <option key={year.id} value={year.name}>
                                                {year.name} {year.is_current ? to('currentYearSuffix') : ''}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                {/* Fee Category */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-2">
                                        {t('category')} <span className="text-red-500">*</span>
                                    </label>
                                    <select
                                        value={selectedCategoryId}
                                        onChange={(e) => setSelectedCategoryId(e.target.value)}
                                        className="w-full px-4 py-2 border dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 dark:bg-gray-700 dark:text-gray-100"
                                        required
                                        disabled={!!editingId}
                                    >
                                        <option value="">{t('selectCategory')}</option>
                                        {availableCategories.map((cat) => (
                                            <option key={cat.id} value={cat.id}>
                                                {cat.name} ({cat.code})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            {/* Override Amount */}
                            <div className="mb-4">
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-2">
                                    {t('amount')} <span className="text-red-500">*</span>
                                </label>
                                <input
                                    type="number"
                                    min="0"
                                    step={amountStep}
                                    value={overrideAmount}
                                    onChange={(e) => setOverrideAmount(e.target.value)}
                                    className="w-full px-4 py-2 border dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 dark:bg-gray-700 dark:text-gray-100"
                                    placeholder={t('amountPlaceholder')}
                                    required
                                />
                                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                                    {t('amountHint')}
                                </p>
                            </div>

                            {/* Reason */}
                            <div className="mb-4">
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-2">
                                    {t('reason')}
                                </label>
                                <textarea
                                    value={reason}
                                    onChange={(e) => setReason(e.target.value)}
                                    rows={2}
                                    className="w-full px-4 py-2 border dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 dark:bg-gray-700 dark:text-gray-100"
                                    placeholder={t('reasonPlaceholder')}
                                />
                            </div>

                            {/* Form Actions */}
                            <div className="flex gap-3">
                                <button
                                    type="button"
                                    onClick={resetForm}
                                    className="flex-1 px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                                >
                                    {tc('cancel')}
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSubmitting || loadingData}
                                    className="flex-1 px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {isSubmitting ? t('saving') : editingId ? t('update') : t('create')}
                                </button>
                            </div>
                        </form>
                    )}
                </div>

                {/* Footer */}
                <div className="p-4 border-t dark:border-gray-700 bg-gray-50 dark:bg-gray-700/50 rounded-b-xl">
                    <button
                        onClick={onClose}
                        className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors"
                    >
                        {tc('close')}
                    </button>
                </div>
            </div>
        </div>
    )
}
