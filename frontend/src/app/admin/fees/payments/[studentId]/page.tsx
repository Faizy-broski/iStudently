'use client'

import { useState, useRef, useCallback, use, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useCampus } from '@/context/CampusContext'
import { useAuth } from '@/context/AuthContext'
import { useSchoolSettings } from '@/hooks/useSchoolSettings'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { IconLoader, IconPlus, IconTrash, IconCalendar, IconUpload, IconPencil, IconCheck, IconX, IconBell, IconChevronLeft, IconChevronRight, IconReceiptRefund } from '@tabler/icons-react'
import useSWR, { useSWRConfig } from 'swr'
import { dayString, localDay, refreshFeeViews } from '@/lib/fee-refresh'
import { jcConfirm } from '@/components/jahbadh/dialogs'
import { jgDate } from '@/lib/jahbadh-dates'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { toast } from 'sonner'
import { useLocale, useTranslations } from 'next-intl'
import { getSchoolSettings, PAYMENT_METHOD_OPTIONS, type PaymentMethodOption } from '@/lib/api/school-settings'
import { JgDateInput } from '@/components/jahbadh/DateInput'
import { Calendar } from '@/components/ui/calendar'
import { ar as arLocale, enGB } from 'date-fns/locale'
import { useFeeLabels } from '@/lib/fee-labels'
import { openPrintPreview } from '@/lib/utils/printLayout'

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'

interface Payment {
    id: string
    receipt_number?: string
    manual_receipt_number?: string
    refund_of?: string | null
    amount: number
    payment_date: string
    comment?: string
    is_lunch_payment: boolean
    payment_method?: string
    file_url?: string
    created_at: string
    created_by_profile?: {
        first_name: string
        last_name: string
    }
}

interface StudentInfo {
    id: string
    student_number: string
    first_name: string
    last_name: string
    grade_name?: string | null
    section_name?: string | null
}

interface PaymentResponse {
    payments: Payment[]
    summary: {
        totalFees: number
        totalPayments: number
        balance: number
    }
    studentInfo?: StudentInfo
}

interface NewPayment {
    receipt_number?: string
    manual_receipt_number: string
    amount: string
    month: string
    day: string
    year: string
    comment: string
    is_lunch_payment: boolean
    payment_method: PaymentMethodOption
    file?: File | null
}

async function fetchStudentList(schoolId: string): Promise<{ id: string; student_number: string; profiles: { first_name: string; last_name: string } }[]> {
    const supabase = createClient()
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch(`${API_BASE}/fees/payments/students?school_id=${schoolId}&limit=500`, {
        headers: { 'Authorization': `Bearer ${session?.access_token}` }
    })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}

async function fetchStudentPayments(studentId: string, schoolId: string): Promise<PaymentResponse> {
    const supabase = createClient()
    const { data: { session } } = await supabase.auth.getSession()
    
    const res = await fetch(`${API_BASE}/fees/payments/student/${studentId}?school_id=${schoolId}`, {
        headers: { 'Authorization': `Bearer ${session?.access_token}` }
    })
    const json = await res.json()
    if (!json.success) throw new Error(json.error)
    return json.data
}


const MONTH_KEYS = [
    'january', 'february', 'march', 'april', 'may', 'june',
    'july', 'august', 'september', 'october', 'november', 'december'
]

const getDaysInMonth = (monthKey: string, year: string) => {
    const monthIndex = MONTH_KEYS.indexOf(monthKey) + 1 // 1-based
    const daysInMonth = new Date(parseInt(year), monthIndex, 0).getDate()
    return Array.from({ length: daysInMonth }, (_, i) => (i + 1).toString())
}

export default function StudentPaymentsPage({ params }: { params: Promise<{ studentId: string }> }) {
    const t = useTranslations('fees.payments')
    const tm = useTranslations('fees.months')
    const tfees = useTranslations('fees')
    const locale = useLocale()
    const { methodLabel, printOptions } = useFeeLabels()
    const resolvedParams = use(params)
    const studentId = resolvedParams.studentId
    // Client navigation between students (a full reload re-ran the whole sign-in chain).
    const router = useRouter()
    
    const { selectedCampus, loading: campusLoading } = useCampus() || {}
    useAuth()
    const { formatCurrency: formatDynamicCurrency } = useSchoolSettings()
    const schoolId = selectedCampus?.id

    const [viewMode, setViewMode] = useState<'original' | 'expanded'>('original')
    const printRef = useRef<HTMLDivElement>(null)

    // Load campus-specific default payment method
    const [defaultPaymentMethod, setDefaultPaymentMethod] = useState<PaymentMethodOption>('cash')
    useEffect(() => {
        getSchoolSettings(schoolId ?? null).then((res) => {
            if (res.success && res.data?.default_payment_method) {
                setDefaultPaymentMethod(res.data.default_payment_method)
            }
        }).catch(() => {})
    }, [schoolId])

    // Receipt print (finance test report): page language and direction, the school logo header
    // (openPrintPreview's auto header) and translated toolbar buttons.
    const handlePrint = useCallback(() => {
        const content = printRef.current
        if (!content) return

        const bodyStyles = `
                    .receipt { border: 2px solid #333; padding: 24px; margin-bottom: 32px; page-break-after: always; }
                    .header { text-align: center; border-bottom: 2px solid #333; padding-bottom: 16px; margin-bottom: 16px; }
                    .header h1 { font-size: 24px; margin-bottom: 4px; }
                    .header p { color: #666; }
                    .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px; }
                    .info-grid .right { text-align: end; }
                    .amount-box { display: flex; justify-content: space-around; background: #f0f0f0; border: 1px solid #ddd; padding: 24px; text-align: center; margin-bottom: 24px; }
                    .amount-box .label { color: #666; font-size: 14px; margin-bottom: 8px; }
                    .amount-box .amount { font-size: 28px; font-weight: bold; color: #16a34a; }
                    table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
                    th, td { border: 1px solid #333; padding: 8px; text-align: start; }
                    th { background: #f0f0f0; }
                    .payments-table th, .payments-table td { font-size: 13px; }
                    .payments-table td.amount-col { text-align: end; }
                    .footer { display: flex; justify-content: space-between; align-items: flex-end; border-top: 1px solid #333; padding-top: 16px; }
                    .footer .date { font-size: 12px; color: #666; }
                    .footer .signature { text-align: center; }
                    .footer .signature-line { border-top: 1px solid #333; padding-top: 4px; margin-top: 48px; width: 200px; }
                    @media print {
                        .receipt:last-child { page-break-after: auto; }
                    }
        `

        openPrintPreview({
            title: t('paymentReceipts'),
            bodyHtml: content.innerHTML,
            bodyStyles,
            school: {
                name: selectedCampus?.name || '',
                address: selectedCampus?.address,
                phone: selectedCampus?.phone,
                logo_url: selectedCampus?.logo_url,
            },
            reportLabel: tfees('printReceipts.receiptTitle'),
            dir: printOptions.dir,
            lang: printOptions.lang,
            labels: { ...printOptions.labels, print: t('printReceipt') },
        })
    }, [selectedCampus, t, tfees, printOptions])
    const [saving, setSaving] = useState(false)
    const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null)
    const [editingValues, setEditingValues] = useState<{
        amount: string
        payment_date: string
        comment: string
        payment_method: string
        is_lunch_payment: boolean
        manual_receipt_number: string
    }>({ amount: '', payment_date: '', comment: '', payment_method: 'cash', is_lunch_payment: false, manual_receipt_number: '' })
    const [openCalendarIndex, setOpenCalendarIndex] = useState<number | null>(null)
    const [uploadingFileForId, setUploadingFileForId] = useState<string | null>(null)
    const fileUploadRef = useRef<HTMLInputElement>(null)
    const uploadTargetPaymentId = useRef<string | null>(null)

    const handleCalendarSelect = (index: number, date: Date | undefined) => {
        if (!date) return
        const updated = [...newPayments]
        updated[index] = {
            ...updated[index],
            month: MONTH_KEYS[date.getMonth()],
            day: date.getDate().toString(),
            year: date.getFullYear().toString(),
        }
        setNewPayments(updated)
        setOpenCalendarIndex(null)
    }
    const [newPayments, setNewPayments] = useState<NewPayment[]>([{
        receipt_number: '',
        manual_receipt_number: '',
        amount: '',
        month: MONTH_KEYS[new Date().getMonth()],
        day: new Date().getDate().toString(),
        year: new Date().getFullYear().toString(),
        comment: '',
        is_lunch_payment: false,
        payment_method: defaultPaymentMethod,
        file: null
    }])

    // Fetch student list for prev/next navigation
    const { data: studentList } = useSWR(
        schoolId ? ['payment-students-list', schoolId] : null,
        () => fetchStudentList(schoolId!),
        { revalidateOnFocus: false }
    )

    const { prevStudentId, nextStudentId } = useMemo(() => {
        if (!studentList || studentList.length === 0) return { prevStudentId: null, nextStudentId: null }
        const idx = studentList.findIndex(s => s.id === studentId)
        if (idx === -1) return { prevStudentId: null, nextStudentId: null }
        return {
            prevStudentId: idx > 0 ? studentList[idx - 1].id : null,
            nextStudentId: idx < studentList.length - 1 ? studentList[idx + 1].id : null,
        }
    }, [studentList, studentId])

    // Fetch payments (includes studentInfo)
    const { mutate } = useSWRConfig()
    const { data: paymentData, isLoading: paymentsLoading, mutate: mutatePayments } = useSWR<PaymentResponse>(
        schoolId && studentId ? ['student-payments', studentId, schoolId] : null,
        () => fetchStudentPayments(studentId, schoolId!)
    )

    const payments = paymentData?.payments || []
    const summary = paymentData?.summary || { totalFees: 0, totalPayments: 0, balance: 0 }
    const student = paymentData?.studentInfo

    // Format currency
    // Use the dynamic formatter from the hook
    const formatCurrency = (amount: number) => formatDynamicCurrency(amount)

    // Format date
    const formatDate = (dateStr: string) => jgDate(dateStr)

    // Format student name
    const formatStudentName = () => {
        if (!student) return ''
        return `${student.first_name} ${student.last_name}`.toUpperCase()
    }

    // Add new payment row
    const addPaymentRow = () => {
        setNewPayments([...newPayments, {
            receipt_number: '',
            manual_receipt_number: '',
            amount: '',
            month: MONTH_KEYS[new Date().getMonth()],
            day: new Date().getDate().toString(),
            year: new Date().getFullYear().toString(),
            comment: '',
            is_lunch_payment: false,
            payment_method: defaultPaymentMethod,
            file: null
        }])
    }

    // Update payment row
    const updatePaymentRow = (index: number, field: keyof NewPayment, value: string | boolean | File | null) => {
        const updated = [...newPayments]
        const updatedRow = { ...updated[index], [field]: value }

        // When month or year changes, clamp day to avoid invalid dates (e.g. Feb 31)
        if (field === 'month' || field === 'year') {
            const maxDay = getDaysInMonth(
                field === 'month' ? (value as string) : updatedRow.month,
                field === 'year' ? (value as string) : updatedRow.year
            ).length
            if (parseInt(updatedRow.day) > maxDay) {
                updatedRow.day = maxDay.toString()
            }
        }

        updated[index] = updatedRow
        setNewPayments(updated)
    }

    // Remove payment row
    const removePaymentRow = (index: number) => {
        if (newPayments.length > 1) {
            setNewPayments(newPayments.filter((_, i) => i !== index))
        }
    }

    // Inline edit existing payments
    const startEdit = (payment: Payment) => {
        setEditingPaymentId(payment.id)
        setEditingValues({
            amount: payment.amount.toString(),
            // The day as the school saw it (the UTC slice showed the previous day, issue 24).
            payment_date: localDay(payment.payment_date),
            comment: payment.comment || '',
            payment_method: payment.payment_method || 'cash',
            is_lunch_payment: payment.is_lunch_payment,
            manual_receipt_number: payment.manual_receipt_number || '',
        })
    }

    const cancelEdit = () => setEditingPaymentId(null)

    /** A refused money rule from the server, in the page's language. */
    const feeErrorText = (json: { error?: string; code?: string; details?: { outstanding?: number; amount?: number; manual_receipt_number?: string } }) => {
        const d = json.details || {}
        switch (json.code) {
            case 'overpayment': return t('overpaymentRefused', { outstanding: String(formatCurrency(d.outstanding ?? 0)), extra: String(formatCurrency(Math.max(0, (d.amount ?? 0) - (d.outstanding ?? 0)))) })
            case 'duplicate_manual_receipt': return t('duplicateManualReceipt', { number: String(d.manual_receipt_number ?? '') })
            case 'invalid_amount': return t('amountMustBePositive')
            default: return json.error || t('saveFailed')
        }
    }

    const saveEdit = async (paymentId: string) => {
        if (!editingValues.amount || parseFloat(editingValues.amount) <= 0) {
            toast.error(t('amountMustBePositive'))
            return
        }
        const original = payments.find((p) => p.id === paymentId)
        const newAmount = parseFloat(editingValues.amount)
        const amountChanged = !!original && Math.abs(Number(original.amount) - newAmount) > 0.0005
        // A changed amount is confirmed, and the server keeps a record of it (issue 28).
        if (amountChanged && !(await jcConfirm(t('confirmAmountChange', { from: String(formatCurrency(original!.amount)), to: String(formatCurrency(newAmount)) }), { destructive: true }))) return
        try {
            const supabase = createClient()
            const { data: { session } } = await supabase.auth.getSession()
            const send = (allowCredit: boolean) => fetch(`${API_BASE}/fees/payments/${paymentId}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${session?.access_token}`
                },
                body: JSON.stringify({
                    school_id: schoolId,
                    amount: newAmount,
                    // A calendar day: the server stores it at noon UTC (no shift on each edit).
                    payment_date: editingValues.payment_date,
                    comment: editingValues.comment || null,
                    is_lunch_payment: editingValues.is_lunch_payment,
                    payment_method: editingValues.payment_method,
                    manual_receipt_number: editingValues.manual_receipt_number || null,
                    confirm_amount_change: amountChanged,
                    allow_credit: allowCredit,
                })
            }).then((r) => r.json())
            let json = await send(false)
            if (!json.success && json.code === 'overpayment' &&
                await jcConfirm(t('overpaymentConfirm', {
                    outstanding: String(formatCurrency(json.details?.outstanding ?? 0)),
                    extra: String(formatCurrency(Math.max(0, (json.details?.amount ?? 0) - (json.details?.outstanding ?? 0)))),
                }))) {
                json = await send(true)
            }
            if (!json.success) throw new Error(feeErrorText(json))
            toast.success(t('paymentSaved'))
            setEditingPaymentId(null)
            await mutatePayments()
            void refreshFeeViews(mutate)
        } catch (error: unknown) {
            const err = error as Error
            toast.error(err.message || t('saveFailed'))
        }
    }

    // Save payments
    const handleSave = async () => {
        // Every filled row must be a positive amount (a negative one was dropped with no message, issue 31).
        const badRow = newPayments.findIndex(p => p.amount.trim() !== '' && !(parseFloat(p.amount) > 0))
        if (badRow >= 0) {
            toast.error(t('amountMustBePositiveRow', { row: badRow + 1 }))
            return
        }
        const validPayments = newPayments.filter(p => p.amount && parseFloat(p.amount) > 0)
        
        if (validPayments.length === 0) {
            toast.error(t('enterAtLeastOne'))
            return
        }

        // More than what is owed: refused unless the admin confirms the extra as credit (issue 2).
        const total = validPayments.reduce((sum, p) => sum + parseFloat(p.amount), 0)
        let allowCredit = false
        if (validPayments.some(p => !p.is_lunch_payment) && total > summary.balance + 0.0005) {
            const owed = Math.max(0, summary.balance)
            if (!(await jcConfirm(t('overpaymentConfirm', { outstanding: String(formatCurrency(owed)), extra: String(formatCurrency(total - owed)) })))) return
            allowCredit = true
        }

        setSaving(true)
        const supabase = createClient()
        const { data: { session } } = await supabase.auth.getSession()

        try {
            for (const payment of validPayments) {
                const monthIndex = MONTH_KEYS.indexOf(payment.month)
                // A calendar day (local midnight sent as UTC was stored as the previous day).
                const paymentDate = dayString(payment.year, monthIndex, payment.day)

                let fileUrl = undefined
                if (payment.file) {
                    const safeName = payment.file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
                    const fileName = `payments/${studentId}/${Date.now()}_${safeName}`
                    const { data: uploadData, error: uploadError } = await supabase.storage
                        .from('fee-attachments')
                        .upload(fileName, payment.file, { upsert: true })

                    if (!uploadError && uploadData) {
                        const { data: urlData } = supabase.storage
                            .from('fee-attachments')
                            .getPublicUrl(fileName)
                        fileUrl = urlData.publicUrl
                    }
                }

                const res = await fetch(`${API_BASE}/fees/payments/record`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${session?.access_token}`
                    },
                    body: JSON.stringify({
                        school_id: schoolId,
                        student_id: studentId,
                        amount: parseFloat(payment.amount),
                        payment_date: paymentDate,
                        comment: payment.comment || null,
                        is_lunch_payment: payment.is_lunch_payment,
                        payment_method: payment.payment_method || defaultPaymentMethod,
                        file_url: fileUrl,
                        receipt_number: payment.receipt_number || undefined,
                        manual_receipt_number: payment.manual_receipt_number || undefined,
                        allow_credit: allowCredit,
                    })
                })

                const json = await res.json()
                if (!json.success) throw new Error(feeErrorText(json))
            }

            toast.success(t('paymentSaved'))
            
            // Reset form and refresh data
            setNewPayments([{
                receipt_number: '',
                manual_receipt_number: '',
                amount: '',
                month: MONTH_KEYS[new Date().getMonth()],
                day: new Date().getDate().toString(),
                year: new Date().getFullYear().toString(),
                comment: '',
                is_lunch_payment: false,
                payment_method: defaultPaymentMethod,
                file: null
            }])
            
            await mutatePayments()
            void refreshFeeViews(mutate)
        } catch (error: unknown) {
            const err = error as Error
            toast.error(err.message || t('saveFailed'))
        } finally {
            setSaving(false)
        }
    }

    // Upload file for an existing payment
    const handleUploadFileForPayment = async (paymentId: string, file: File) => {
        setUploadingFileForId(paymentId)
        try {
            const supabase = createClient()
            const { data: { session } } = await supabase.auth.getSession()

            const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
            const fileName = `payments/${studentId}/${Date.now()}_${safeName}`
            const { data: uploadData, error: uploadError } = await supabase.storage
                .from('fee-attachments')
                .upload(fileName, file, { upsert: true })

            if (uploadError || !uploadData) {
                toast.error(uploadError?.message || t('uploadFailed'))
                return
            }

            const { data: urlData } = supabase.storage
                .from('fee-attachments')
                .getPublicUrl(fileName)

            const res = await fetch(`${API_BASE}/fees/payments/${paymentId}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${session?.access_token}`
                },
                body: JSON.stringify({
                    school_id: schoolId,
                    file_url: urlData.publicUrl
                })
            })

            const json = await res.json()
            if (!json.success) throw new Error(json.error)

            toast.success(t('uploadSuccess'))
            await mutatePayments()
            void refreshFeeViews(mutate)
        } catch (error: unknown) {
            const err = error as Error
            toast.error(err.message || t('uploadFailed'))
        } finally {
            setUploadingFileForId(null)
            uploadTargetPaymentId.current = null
        }
    }

    // Refund: recorded as a negative payment row linked to the original
    const [refundTarget, setRefundTarget] = useState<Payment | null>(null)
    const [refundAmount, setRefundAmount] = useState('')
    const [refundReason, setRefundReason] = useState('')
    const [refunding, setRefunding] = useState(false)

    const refundedByPaymentId = useMemo(() => {
        const map = new Map<string, number>()
        payments.forEach(p => {
            if (p.refund_of) map.set(p.refund_of, (map.get(p.refund_of) || 0) + Math.abs(Number(p.amount)))
        })
        return map
    }, [payments])

    const refundableFor = (p: Payment) =>
        Math.max(0, Math.round((Number(p.amount) - (refundedByPaymentId.get(p.id) || 0)) * 100) / 100)

    const openRefund = (p: Payment) => {
        setRefundTarget(p)
        setRefundAmount(refundableFor(p).toString())
        setRefundReason('')
    }

    const submitRefund = async () => {
        if (!refundTarget) return
        const max = refundableFor(refundTarget)
        const amt = parseFloat(refundAmount)
        if (!Number.isFinite(amt) || amt <= 0 || amt > max) {
            toast.error(t('refundInvalidAmount'))
            return
        }
        setRefunding(true)
        try {
            const supabase = createClient()
            const { data: { session } } = await supabase.auth.getSession()
            const res = await fetch(`${API_BASE}/fees/payments/${refundTarget.id}/refund`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${session?.access_token}`
                },
                body: JSON.stringify({ school_id: schoolId, amount: amt, comment: refundReason || undefined })
            })
            const json = await res.json()
            if (!json.success) throw new Error(json.error)
            toast.success(t('refundSuccess'))
            setRefundTarget(null)
            await mutatePayments()
            void refreshFeeViews(mutate)
        } catch (error: unknown) {
            toast.error((error as Error).message || t('refundFailed'))
        } finally {
            setRefunding(false)
        }
    }

    // Delete existing payment
    const handleDeletePayment = async (paymentId: string) => {
        if (!confirm(t('deleteConfirm'))) return

        const supabase = createClient()
        const { data: { session } } = await supabase.auth.getSession()

        try {
            const res = await fetch(`${API_BASE}/fees/payments/${paymentId}?school_id=${schoolId}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${session?.access_token}` }
            })

            const json = await res.json()
            if (!json.success) throw new Error(json.error)

            toast.success(t('paymentDeleted'))
            await mutatePayments()
            void refreshFeeViews(mutate)
        } catch (error: unknown) {
            const err = error as Error
            toast.error(err.message || t('deleteFailed'))
        }
    }

    // Generate days for select
    // years list static
    const years = Array.from({ length: 10 }, (_, i) => (new Date().getFullYear() - 5 + i).toString())

    if (campusLoading || paymentsLoading) {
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
                        <p className="text-muted-foreground text-center">{t('pleaseSelectCampus')}</p>
                    </CardContent>
                </Card>
            </div>
        )
    }

    return (
        <>
        <div className="container mx-auto py-6 space-y-4">
            {/* Header */}
            <div className="flex items-center gap-3">
                <IconBell className="h-8 w-8 text-[#3d8fb5]" />
                <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
            </div>

            {/* Print Receipt Link */}
            <div>
                <Link
                    href="#"
                    className="text-[#3d8fb5] hover:underline text-sm"
                    onClick={(e) => {
                        e.preventDefault()
                        if (payments.length > 0) handlePrint()
                    }}
                >
                    {payments.length > 1 ? t('printReceipts') : t('printReceipt')}
                </Link>
            </div>

            {/* View Toggle */}
            <div className="flex items-center justify-between">
                <Link 
                    href="#" 
                    className="text-[#3d8fb5] hover:underline text-sm"
                    onClick={(e) => { 
                        e.preventDefault()
                        setViewMode(viewMode === 'original' ? 'expanded' : 'original')
                    }}
                >
                    {viewMode === 'original' ? t('expandedView') : t('originalView')}
                </Link>
                <Button 
                    className="bg-[#3d8fb5] hover:bg-[#357a9e]"
                    onClick={handleSave}
                    disabled={saving}
                >
                    {saving ? <IconLoader className="h-4 w-4 animate-spin me-2" /> : null}
                    {t('codes_save')}
                </Button>
            </div>

            {/* Divider */}
            <hr className="border-gray-300 dark:border-gray-700" />

            {/* Student Name Header with Prev/Next */}
            {student && (
                <div className="bg-gray-100 dark:bg-gray-800 p-3 flex items-center justify-between">
                    <Button
                        size="sm"
                        className="h-7 w-7 p-0 bg-[#3d8fb5] hover:bg-[#3480a3] text-white disabled:opacity-30"
                        disabled={!prevStudentId}
                        onClick={() => prevStudentId && router.push(`/admin/fees/payments/${prevStudentId}`)}
                    >
                        <IconChevronLeft className="h-4 w-4 rtl:rotate-180" />
                    </Button>
                    <span className="text-sm font-medium text-gray-700 dark:text-gray-200">
                        {formatStudentName()} | {student.student_number}
                    </span>
                    <Button
                        size="sm"
                        className="h-7 w-7 p-0 bg-[#3d8fb5] hover:bg-[#3480a3] text-white disabled:opacity-30"
                        disabled={!nextStudentId}
                        onClick={() => nextStudentId && router.push(`/admin/fees/payments/${nextStudentId}`)}
                    >
                        <IconChevronRight className="h-4 w-4 rtl:rotate-180" />
                    </Button>
                </div>
            )}

            {/* No Payments Message */}
            {payments.length === 0 && (
                <p className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('noPayments')}</p>
            )}

            {/* Payments Table */}
            <Card className="border shadow-sm">
                <CardContent className="p-0">
                    {paymentsLoading ? (
                        <div className="flex items-center justify-center py-8">
                            <IconLoader className="h-6 w-6 animate-spin text-muted-foreground" />
                        </div>
                    ) : (
                        <Table>
                            <TableHeader>
                                <TableRow className="bg-gray-100 dark:bg-gray-800">
                                    <TableHead className="w-10"></TableHead>
                                    <TableHead className="text-[#3d8fb5] font-semibold text-center">{t('th_receipt')}</TableHead>
                                    <TableHead className="text-[#3d8fb5] font-semibold text-center">{t('th_mrn')}</TableHead>
                                    <TableHead className="text-[#3d8fb5] font-semibold text-center">{t('th_amount')}</TableHead>
                                    <TableHead className="text-[#3d8fb5] font-semibold text-center">{t('paymentDate')}</TableHead>
                                    <TableHead className="text-[#3d8fb5] font-semibold text-center">{t('th_comment')}</TableHead>
                                    <TableHead className="text-[#3d8fb5] font-semibold text-center">{t('th_method')}</TableHead>
                                    <TableHead className="text-[#3d8fb5] font-semibold text-center">{t('th_lunchPayment')}</TableHead>
                                    <TableHead className="text-[#3d8fb5] font-semibold text-center">{t('th_attachment')}</TableHead>
                                    {viewMode === 'expanded' && (
                                        <>
                                            <TableHead className="text-[#3d8fb5] font-semibold text-center">{t('th_createdBy')}</TableHead>
                                            <TableHead className="text-[#3d8fb5] font-semibold text-center">{t('th_createdAt')}</TableHead>
                                        </>
                                    )}
                                    <TableHead className="w-10"></TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {/* Existing Payments */}
                                {payments.map((payment, index) => {
                                    const isEditing = editingPaymentId === payment.id
                                    return (
                                    <TableRow
                                        key={payment.id}
                                        className={index % 2 === 0 ? 'bg-white dark:bg-gray-900' : 'bg-gray-50 dark:bg-gray-800'}
                                    >
                                        <TableCell></TableCell>
                                        <TableCell className="text-center">
                                            {payment.receipt_number || '-'}
                                            {payment.refund_of && (
                                                <span className="ms-1 inline-block rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">{t('refundBadge')}</span>
                                            )}
                                            {!payment.refund_of && (refundedByPaymentId.get(payment.id) || 0) > 0 && (
                                                <div className="text-[10px] text-red-600">{t('refundedNote', { amount: formatCurrency(refundedByPaymentId.get(payment.id) || 0) })}</div>
                                            )}
                                        </TableCell>

                                        {/* MRN (manual/paper receipt number) */}
                                        <TableCell className="text-center">
                                            {isEditing ? (
                                                <Input
                                                    value={editingValues.manual_receipt_number}
                                                    onChange={e => setEditingValues(v => ({ ...v, manual_receipt_number: e.target.value }))}
                                                    className="w-24 h-8"
                                                />
                                            ) : (payment.manual_receipt_number || '-')}
                                        </TableCell>

                                        {/* Amount */}
                                        <TableCell className="text-center">
                                            {isEditing ? (
                                                <Input
                                                    type="number"
                                                    step="0.001"
                                                    value={editingValues.amount}
                                                    onChange={e => setEditingValues(v => ({ ...v, amount: e.target.value }))}
                                                    className="w-24 h-8"
                                                />
                                            ) : <span className={payment.refund_of ? 'text-red-600 font-medium' : undefined}>{formatCurrency(payment.amount)}</span>}
                                        </TableCell>

                                        {/* Payment Date */}
                                        <TableCell className="text-center">
                                            {isEditing ? (
                                                <JgDateInput
                                                    value={editingValues.payment_date}
                                                    onChange={v => setEditingValues(ev => ({ ...ev, payment_date: v }))}
                                                    clearable={false}
                                                    className="min-w-36"
                                                />
                                            ) : formatDate(payment.payment_date)}
                                        </TableCell>

                                        {/* Comment */}
                                        <TableCell className="text-center">
                                            {isEditing ? (
                                                <Input
                                                    value={editingValues.comment}
                                                    onChange={e => setEditingValues(v => ({ ...v, comment: e.target.value }))}
                                                    className="w-full h-8"
                                                />
                                            ) : (payment.comment || '-')}
                                        </TableCell>

                                        {/* Method */}
                                        <TableCell className="text-center">
                                            {isEditing ? (
                                                <Select
                                                    value={editingValues.payment_method}
                                                    onValueChange={v => setEditingValues(ev => ({ ...ev, payment_method: v }))}
                                                >
                                                    <SelectTrigger className="w-32 h-8">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {PAYMENT_METHOD_OPTIONS.map(opt => (
                                                            <SelectItem key={opt.value} value={opt.value}>{methodLabel(opt.value)}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            ) : (
                                                <span>{methodLabel(payment.payment_method || 'cash')}</span>
                                            )}
                                        </TableCell>

                                        {/* Lunch Payment */}
                                        <TableCell className="text-center">
                                            <Checkbox
                                                checked={isEditing ? editingValues.is_lunch_payment : payment.is_lunch_payment}
                                                disabled={!isEditing}
                                                onCheckedChange={isEditing ? (checked) => setEditingValues(v => ({ ...v, is_lunch_payment: !!checked })) : undefined}
                                            />
                                        </TableCell>

                                        {/* Attachment */}
                                        <TableCell className="text-center">
                                            <div className="flex items-center justify-center gap-1">
                                                {payment.file_url ? (
                                                    <a
                                                        href={payment.file_url}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="text-[#3d8fb5] hover:underline text-sm"
                                                    >
                                                        {t('view')}
                                                    </a>
                                                ) : (
                                                    <span className="text-gray-400 text-sm">-</span>
                                                )}
                                                {uploadingFileForId === payment.id ? (
                                                    <IconLoader className="h-4 w-4 animate-spin text-gray-400" />
                                                ) : (
                                                    <button
                                                        type="button"
                                                        title={payment.file_url ? t('replaceFile') : t('attachFile')}
                                                        className="text-gray-400 hover:text-[#3d8fb5] transition-colors"
                                                        onClick={() => {
                                                            uploadTargetPaymentId.current = payment.id
                                                            fileUploadRef.current?.click()
                                                        }}
                                                    >
                                                        <IconUpload className="h-4 w-4" />
                                                    </button>
                                                )}
                                            </div>
                                        </TableCell>

                                        {viewMode === 'expanded' && (
                                            <>
                                                <TableCell className="text-center">
                                                    {payment.created_by_profile
                                                        ? `${payment.created_by_profile.first_name} ${payment.created_by_profile.last_name}`
                                                        : '-'
                                                    }
                                                </TableCell>
                                                <TableCell className="text-center">{formatDate(payment.created_at)}</TableCell>
                                            </>
                                        )}

                                        {/* Actions */}
                                        <TableCell>
                                            {isEditing ? (
                                                <div className="flex items-center gap-1">
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        className="h-8 w-8 p-0 text-green-600 hover:text-green-700 hover:bg-green-50"
                                                        onClick={() => saveEdit(payment.id)}
                                                    >
                                                        <IconCheck className="h-4 w-4" />
                                                    </Button>
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        className="h-8 w-8 p-0 text-gray-500 hover:text-gray-700 hover:bg-gray-100"
                                                        onClick={cancelEdit}
                                                    >
                                                        <IconX className="h-4 w-4" />
                                                    </Button>
                                                </div>
                                            ) : (
                                                <div className="flex items-center gap-1">
                                                    {!payment.refund_of && refundableFor(payment) > 0 && (
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            title={t('refund')}
                                                            className="h-8 gap-1 px-2 text-amber-600 hover:text-amber-700 hover:bg-amber-50"
                                                            onClick={() => openRefund(payment)}
                                                        >
                                                            <IconReceiptRefund className="h-4 w-4" />
                                                            <span className="text-xs">{t('refund')}</span>
                                                        </Button>
                                                    )}
                                                    {!payment.refund_of && (
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            className="h-8 w-8 p-0 text-blue-500 hover:text-blue-700 hover:bg-blue-50"
                                                            onClick={() => startEdit(payment)}
                                                        >
                                                            <IconPencil className="h-4 w-4" />
                                                        </Button>
                                                    )}
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        className="h-8 w-8 p-0 text-red-500 hover:text-red-700 hover:bg-red-50"
                                                        onClick={() => handleDeletePayment(payment.id)}
                                                    >
                                                        <IconTrash className="h-4 w-4" />
                                                    </Button>
                                                </div>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                    )
                                })}

                                {/* New Payment Rows */}
                                {newPayments.map((payment, index) => (
                                    <TableRow key={`new-${index}`} className="bg-white dark:bg-gray-900">
                                        <TableCell>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                className="h-8 w-8 p-0"
                                                onClick={addPaymentRow}
                                            >
                                                <IconPlus className="h-4 w-4" />
                                            </Button>
                                        </TableCell>
                                        <TableCell className="text-center">
                                            <Input
                                                value={payment.receipt_number ?? ''}
                                                readOnly
                                                placeholder={t('auto')}
                                                className="w-24 h-8 bg-muted cursor-not-allowed select-none"
                                                title={t('receiptAutoGenerated')}
                                            />
                                        </TableCell>
                                        <TableCell className="text-center">
                                            <Input
                                                value={payment.manual_receipt_number}
                                                onChange={(e) => updatePaymentRow(index, 'manual_receipt_number', e.target.value)}
                                                placeholder={t('th_mrn')}
                                                className="w-24 h-8"
                                            />
                                        </TableCell>
                                        <TableCell className="text-center">
                                            <Input
                                                type="number"
                                                step="0.001"
                                                placeholder="0.00"
                                                value={payment.amount}
                                                onChange={(e) => updatePaymentRow(index, 'amount', e.target.value)}
                                                className="w-24 h-8"
                                            />
                                        </TableCell>
                                        <TableCell className="text-center">
                                            <div className="flex items-center gap-1">
                                                <Select
                                                    value={payment.month}
                                                    onValueChange={(v) => updatePaymentRow(index, 'month', v)}
                                                >
                                                    <SelectTrigger className="w-24 h-8">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {MONTH_KEYS.map(m => (
                                                            <SelectItem key={m} value={m}>{tm(m)}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                                <Select
                                                    value={payment.day}
                                                    onValueChange={(v) => updatePaymentRow(index, 'day', v)}
                                                >
                                                    <SelectTrigger className="w-16 h-8">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {getDaysInMonth(payment.month, payment.year).map(d => (
                                                            <SelectItem key={d} value={d}>{d}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                                <Select
                                                    value={payment.year}
                                                    onValueChange={(v) => updatePaymentRow(index, 'year', v)}
                                                >
                                                    <SelectTrigger className="w-20 h-8">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {years.map(y => (
                                                            <SelectItem key={y} value={y}>{y}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                                <Popover
                                                    open={openCalendarIndex === index}
                                                    onOpenChange={(open) => setOpenCalendarIndex(open ? index : null)}
                                                >
                                                    <PopoverTrigger asChild>
                                                        <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                                                            <IconCalendar className="h-4 w-4" />
                                                        </Button>
                                                    </PopoverTrigger>
                                                    <PopoverContent className="w-auto p-0" align="start">
                                                        {/* dd/mm calendar in the page language (the native date input showed mm/dd/yyyy). */}
                                                        <Calendar
                                                            mode="single"
                                                            selected={new Date(parseInt(payment.year), MONTH_KEYS.indexOf(payment.month), parseInt(payment.day))}
                                                            defaultMonth={new Date(parseInt(payment.year), MONTH_KEYS.indexOf(payment.month), 1)}
                                                            locale={locale === 'ar' ? arLocale : enGB}
                                                            dir={locale === 'ar' ? 'rtl' : 'ltr'}
                                                            numerals="latn"
                                                            captionLayout="dropdown"
                                                            onSelect={(d) => handleCalendarSelect(index, d)}
                                                        />
                                                    </PopoverContent>
                                                </Popover>
                                            </div>
                                        </TableCell>
                                        <TableCell className="text-center">
                                            <Input
                                                placeholder=""
                                                value={payment.comment}
                                                onChange={(e) => updatePaymentRow(index, 'comment', e.target.value)}
                                                className="w-full h-8"
                                            />
                                        </TableCell>
                                        <TableCell className="text-center">
                                            <Select
                                                value={payment.payment_method}
                                                onValueChange={(v) => updatePaymentRow(index, 'payment_method', v)}
                                            >
                                                <SelectTrigger className="w-32 h-8">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {PAYMENT_METHOD_OPTIONS.map((opt) => (
                                                        <SelectItem key={opt.value} value={opt.value}>
                                                            {methodLabel(opt.value)}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </TableCell>
                                        <TableCell className="text-center">
                                            <Checkbox
                                                checked={payment.is_lunch_payment}
                                                onCheckedChange={(checked) => updatePaymentRow(index, 'is_lunch_payment', checked)}
                                            />
                                        </TableCell>
                                        <TableCell className="text-center">
                                            <label className="cursor-pointer">
                                                <input
                                                    type="file"
                                                    className="hidden"
                                                    onChange={(e) => {
                                                        const file = e.target.files?.[0] || null
                                                        updatePaymentRow(index, 'file', file)
                                                    }}
                                                />
                                                <IconPlus className="h-4 w-4 mx-auto text-gray-500 hover:text-gray-700" />
                                            </label>
                                            {payment.file && (
                                                <span className="text-xs text-green-600 block">
                                                    {payment.file.name.substring(0, 10)}...
                                                </span>
                                            )}
                                        </TableCell>
                                        {viewMode === 'expanded' && (
                                            <>
                                                <TableCell className="text-center">-</TableCell>
                                                <TableCell className="text-center">-</TableCell>
                                            </>
                                        )}
                                        <TableCell>
                                            {newPayments.length > 1 && (
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    className="h-8 w-8 p-0 text-red-500 hover:text-red-700 hover:bg-red-50"
                                                    onClick={() => removePaymentRow(index)}
                                                >
                                                    <IconTrash className="h-4 w-4" />
                                                </Button>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </CardContent>
            </Card>

            {/* Save Button (centered) */}
            <div className="flex justify-center">
                <Button 
                    className="bg-[#3d8fb5] hover:bg-[#357a9e] px-8"
                    onClick={handleSave}
                    disabled={saving}
                >
                    {saving ? <IconLoader className="h-4 w-4 animate-spin me-2" /> : null}
                    {t('codes_save')}
                </Button>
            </div>

            {/* Summary */}
            <Card className="border shadow-sm">
                <CardContent className="p-4">
                    <div className="space-y-1 text-end">
                        <div className="flex justify-end gap-4">
                            <span className="text-sm font-medium">{t('totalFees')}:</span>
                            <span className="text-sm w-24">{formatCurrency(summary.totalFees)}</span>
                        </div>
                        <div className="flex justify-end gap-4">
                            <span className="text-sm font-medium">{t('lessTotalPayments')}:</span>
                            <span className="text-sm w-24">{formatCurrency(summary.totalPayments)}</span>
                        </div>
                        <div className="flex justify-end gap-4">
                            <span className="text-sm font-bold">{t('balance')}:</span>
                            <span className="text-sm font-bold w-24">{formatCurrency(summary.balance)}</span>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Back Link */}
            <div>
                <Link href="/admin/fees/payments" className="text-[#3d8fb5] hover:underline text-sm">
                    ← {t('backToStudents')}
                </Link>
            </div>

            {/* Hidden print template — all of this student's payments on a single page/receipt */}
            <div className="hidden">
                <div ref={printRef}>
                    <div className="receipt">
                        <div className="header">
                            <h1>{tfees('printReceipts.receiptTitle')}</h1>
                        </div>
                        <div className="info-grid">
                            <div>
                                <p><strong>{t('student')}:</strong> {student ? `${student.first_name} ${student.last_name}` : '-'}</p>
                                <p><strong>{tfees('printInvoices.studentId')}:</strong> {student?.student_number || '-'}</p>
                                <p><strong>{tfees('printInvoices.grade')}:</strong> {[student?.grade_name, student?.section_name].filter(Boolean).join(' / ') || '-'}</p>
                            </div>
                            <div className="right">
                                <p><strong>{t('th_createdAt')}:</strong> {jgDate(new Date())}</p>
                            </div>
                        </div>
                        <table className="payments-table">
                            <thead>
                                <tr>
                                    <th>{t('th_paymentDate')}</th>
                                    <th>{t('th_receipt')}</th>
                                    <th>{t('th_method')}</th>
                                    <th>{t('th_amount')}</th>
                                    <th>{t('th_balance')}</th>
                                    <th>{t('th_comment')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {(() => {
                                    let runningPaid = 0
                                    return [...payments]
                                        .sort((a, b) => new Date(a.payment_date).getTime() - new Date(b.payment_date).getTime())
                                        .map(payment => {
                                            runningPaid += payment.amount
                                            const runningBalance = summary.totalFees - runningPaid
                                            return (
                                                <tr key={payment.id}>
                                                    <td>{formatDate(payment.payment_date)}</td>
                                                    <td>{payment.receipt_number || `RCP-${payment.id.substring(0, 8).toUpperCase()}`}</td>
                                                    <td>{payment.payment_method ? methodLabel(payment.payment_method) : '-'}</td>
                                                    <td className="amount-col">{formatCurrency(payment.amount)}</td>
                                                    <td className="amount-col">{formatCurrency(runningBalance)}</td>
                                                    <td>{payment.comment || '-'}</td>
                                                </tr>
                                            )
                                        })
                                })()}
                            </tbody>
                        </table>
                        <div className="amount-box">
                            <div>
                                <p className="label">{t('th_amount')}</p>
                                <p className="amount">{formatCurrency(summary.totalPayments)}</p>
                            </div>
                            <div>
                                <p className="label">{t('th_balance')}</p>
                                <p className="amount">{formatCurrency(summary.balance)}</p>
                            </div>
                        </div>
                        <div className="footer">
                            <div className="date">
                                <p>{t('computerGenerated')}</p>
                            </div>
                            <div className="signature">
                                <div className="signature-line">
                                    <p>{t('authorizedSignature')}</p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Hidden file input for uploading to existing payments */}
            <input
                ref={fileUploadRef}
                type="file"
                className="hidden"
                onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file && uploadTargetPaymentId.current) {
                        handleUploadFileForPayment(uploadTargetPaymentId.current, file)
                    }
                    e.target.value = ''
                }}
            />
        </div>
        <Dialog open={!!refundTarget} onOpenChange={(o) => { if (!o) setRefundTarget(null) }}>
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle>{t('refundPayment')}</DialogTitle>
                </DialogHeader>
                {refundTarget && (
                    <div className="space-y-3">
                        <div className="space-y-1.5">
                            <Label>{t('refundAmount')}</Label>
                            <Input
                                type="number"
                                step="0.001"
                                min="0"
                                value={refundAmount}
                                onChange={e => setRefundAmount(e.target.value)}
                            />
                            <p className="text-xs text-muted-foreground">
                                {t('refundMaxHint', { amount: formatCurrency(refundableFor(refundTarget)) })}
                            </p>
                        </div>
                        <div className="space-y-1.5">
                            <Label>{t('refundReason')}</Label>
                            <Input value={refundReason} onChange={e => setRefundReason(e.target.value)} />
                        </div>
                    </div>
                )}
                <DialogFooter>
                    <Button variant="outline" onClick={() => setRefundTarget(null)} disabled={refunding}>{t('cancel')}</Button>
                    <Button className="bg-amber-600 hover:bg-amber-700 text-white" onClick={submitRefund} disabled={refunding}>
                        {refunding ? <IconLoader className="h-4 w-4 animate-spin me-2" /> : null}
                        {t('refundConfirm')}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
        </>
    )
}
