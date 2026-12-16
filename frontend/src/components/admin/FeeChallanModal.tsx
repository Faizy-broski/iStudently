'use client'

import { useState, useEffect, useRef } from 'react'
import { X, Printer, Download, Clock, CreditCard, History, FileText } from 'lucide-react'
import { getStudentFeeById, getFeeAdjustments, FeeAdjustment, StudentFee, FeePayment } from '@/lib/api/fees'
import { useTranslations } from 'next-intl'
import { useSchoolSettings } from '@/hooks/useSchoolSettings'
import { useFeeLabels } from '@/lib/fee-labels'
import { jgDate, jgDateTime } from '@/lib/jahbadh-dates'

interface FeeChallanModalProps {
    isOpen: boolean
    onClose: () => void
    feeId: string
    schoolId: string
}

export default function FeeChallanModal({ isOpen, onClose, feeId, schoolId }: FeeChallanModalProps) {
    const [fee, setFee] = useState<(StudentFee & { payments: FeePayment[] }) | null>(null)
    const [adjustments, setAdjustments] = useState<FeeAdjustment[]>([])
    const [loading, setLoading] = useState(true)
    const [activeTab, setActiveTab] = useState<'details' | 'payments' | 'adjustments'>('details')
    const printRef = useRef<HTMLDivElement>(null)
    const t = useTranslations('fees.challan')
    const ta = useTranslations('fees.adjust')
    const tf = useTranslations('fees')
    const tc = useTranslations('common')
    const { formatCurrency } = useSchoolSettings()
    const { statusLabel, methodLabel, printOptions } = useFeeLabels()
    const escapeHtml = (v: string) => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c))

    useEffect(() => {
        if (isOpen && feeId) {
            loadFeeDetails()
        }
    }, [isOpen, feeId])

    const loadFeeDetails = async () => {
        setLoading(true)
        try {
            const [feeData, adjustmentData] = await Promise.all([
                getStudentFeeById(feeId, schoolId),
                getFeeAdjustments(feeId)
            ])
            setFee(feeData)
            setAdjustments(adjustmentData)
        } catch (error) {
            console.error('Failed to load fee details:', error)
        } finally {
            setLoading(false)
        }
    }

    const handlePrint = () => {
        const printContent = printRef.current
        if (!printContent) return

        const printWindow = window.open('', '_blank')
        if (!printWindow) return

        printWindow.document.write(`
            <!DOCTYPE html>
            <html lang="${printOptions.lang}" dir="${printOptions.dir}">
            <head>
                <meta charset="utf-8" />
                <title>${escapeHtml(t('title'))} - ${escapeHtml(studentName)}</title>
                <style>
                    body { font-family: 'Noto Sans Arabic', 'Segoe UI', Tahoma, Arial, sans-serif; padding: 20px; max-width: 800px; margin: 0 auto; }
                    .header { text-align: center; border-bottom: 2px solid #333; padding-bottom: 20px; margin-bottom: 20px; }
                    .header h1 { margin: 0; color: #333; }
                    .header p { margin: 5px 0; color: #666; }
                    .student-info { display: flex; justify-content: space-between; margin-bottom: 20px; }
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
                    .print-btn-container { text-align: center; margin-bottom: 20px; }
                    .print-btn { padding: 10px 24px; background: #059669; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 16px; font-weight: 500; }
                    @media print { body { padding: 0; } .print-btn-container { display: none; } }
                </style>
            </head>
            <body>
                <div class="print-btn-container">
                    <button class="print-btn" onclick="window.print()">${escapeHtml(t('print'))}</button>
                </div>
                ${printContent.innerHTML}
                <div class="footer">
                    <p>${escapeHtml(t('generatedOn', { date: jgDateTime(new Date()) }))}</p>
                    <p>${escapeHtml(tf('payments.computerGenerated'))}</p>
                </div>
            </body>
            </html>
        `)
        printWindow.document.close()
    }

    if (!isOpen) return null

    const studentName = fee?.students?.profiles
        ? [fee.students.profiles.first_name, fee.students.profiles.father_name, fee.students.profiles.last_name].filter(Boolean).join(' ')
        : tc('loading')

    const studentNumber = fee?.students?.student_number || ''
    const feeCategory = fee?.fee_structures?.fee_categories?.name || t('unknown')

    const getStatusClass = (status: string) => {
        switch (status) {
            case 'paid': return 'bg-green-100 text-green-800'
            case 'overdue': return 'bg-red-100 text-red-800'
            case 'partial': return 'bg-yellow-100 text-yellow-800'
            case 'waived': return 'bg-gray-100 text-gray-800'
            default: return 'bg-blue-100 text-blue-800'
        }
    }

    const getAdjustmentTypeLabel = (type: string) => {
        switch (type) {
            case 'late_fee_removed': return ta('typeLateFeeRemoved')
            case 'late_fee_reduced': return ta('typeLateFeeReduced')
            case 'custom_discount': return ta('customDiscount')
            case 'fee_waived': return ta('typeFeeWaived')
            case 'discount_restored': return ta('typeDiscountRestored')
            default: return type
        }
    }

    return (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <div className="bg-white dark:bg-gray-800 dark:border dark:border-gray-700 rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-hidden flex flex-col">
                {/* Header */}
                <div className="flex items-center justify-between p-6 border-b bg-gradient-to-r from-emerald-600 to-teal-600">
                    <div className="text-white">
                        <h2 className="text-xl font-semibold flex items-center gap-2">
                            <FileText size={24} />
                            {t('title')}
                        </h2>
                        <p className="text-sm text-white/80 mt-1">{studentName} • {studentNumber}</p>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            onClick={handlePrint}
                            className="p-2 rounded-lg bg-white/20 hover:bg-white/30 text-white transition-colors"
                            title={t('print')}
                        >
                            <Printer size={20} />
                        </button>
                        <button onClick={onClose} className="text-white/80 hover:text-white transition-colors">
                            <X size={24} />
                        </button>
                    </div>
                </div>

                {/* Tabs */}
                <div className="flex border-b dark:border-gray-600">
                    <button
                        onClick={() => setActiveTab('details')}
                        className={`flex-1 py-3 px-4 text-sm font-medium transition-colors ${activeTab === 'details'
                                ? 'border-b-2 border-emerald-600 text-emerald-600 dark:text-emerald-400'
                                : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                            }`}
                    >
                        <FileText size={16} className="inline me-2" />
                        {t('detailsTab')}
                    </button>
                    <button
                        onClick={() => setActiveTab('payments')}
                        className={`flex-1 py-3 px-4 text-sm font-medium transition-colors ${activeTab === 'payments'
                                ? 'border-b-2 border-emerald-600 text-emerald-600 dark:text-emerald-400'
                                : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                            }`}
                    >
                        <CreditCard size={16} className="inline me-2" />
                        {t('paymentsTab', { count: fee?.payments?.length || 0 })}
                    </button>
                    <button
                        onClick={() => setActiveTab('adjustments')}
                        className={`flex-1 py-3 px-4 text-sm font-medium transition-colors ${activeTab === 'adjustments'
                                ? 'border-b-2 border-emerald-600 text-emerald-600 dark:text-emerald-400'
                                : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                            }`}
                    >
                        <History size={16} className="inline me-2" />
                        {t('adjustmentsTab', { count: adjustments.length })}
                    </button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6">
                    {loading ? (
                        <div className="flex items-center justify-center h-48">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600"></div>
                        </div>
                    ) : (
                        <>
                            {/* Fee Details Tab */}
                            {activeTab === 'details' && fee && (
                                <div ref={printRef}>
                                    {/* Printable Header */}
                                    <div className="header hidden print:block">
                                        <h1>{t('title')}</h1>
                                        <p>{t('academicYear', { year: String(fee.academic_year ?? '') })}</p>
                                    </div>

                                    {/* Student Info */}
                                    <div className="grid grid-cols-2 gap-4 mb-6 p-4 bg-gray-50 dark:bg-gray-700 rounded-lg">
                                        <div>
                                            <p className="text-xs text-gray-500 dark:text-gray-400">{tf('payments.student')}</p>
                                            <p className="font-semibold dark:text-gray-100">{studentName}</p>
                                            <p className="text-sm text-gray-600 dark:text-gray-300">{studentNumber}</p>
                                        </div>
                                        <div className="text-end">
                                            <p className="text-xs text-gray-500 dark:text-gray-400">{tf('structures.dueDate')}</p>
                                            <p className="font-semibold dark:text-gray-100">{jgDate(fee.due_date)}</p>
                                            <span className={`text-xs px-2 py-1 rounded ${getStatusClass(fee.status)}`}>
                                                {statusLabel(fee.status)}
                                            </span>
                                        </div>
                                    </div>

                                    {/* Fee Breakdown Table */}
                                    <table className="w-full border-collapse mb-6">
                                        <thead>
                                            <tr className="bg-gray-100 dark:bg-gray-700">
                                                <th className="border dark:border-gray-600 p-3 text-start dark:text-gray-100">{t('description')}</th>
                                                <th className="border dark:border-gray-600 p-3 text-end w-32 dark:text-gray-100 amount">{t('amount')}</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {/* Fee Category Breakdown */}
                                            {fee.fee_breakdown && Array.isArray(fee.fee_breakdown) && fee.fee_breakdown.length > 0 ? (
                                                fee.fee_breakdown.map((category, index) => (
                                                    <tr key={index}>
                                                        <td className="border dark:border-gray-600 p-3 dark:text-gray-200">
                                                            {category.category_name}
                                                            {category.category_code && (
                                                                <span className="text-gray-500 dark:text-gray-400 text-sm ms-2">({category.category_code})</span>
                                                            )}
                                                        </td>
                                                        <td className="border dark:border-gray-600 p-3 text-end dark:text-gray-200 amount">{formatCurrency(category.amount)}</td>
                                                    </tr>
                                                ))
                                            ) : (
                                                // Fallback for old records without breakdown
                                                <tr>
                                                    <td className="border dark:border-gray-600 p-3 dark:text-gray-200">
                                                        {feeCategory}
                                                        <span className="text-gray-500 dark:text-gray-400 text-sm ms-2">({tf('baseAmount')})</span>
                                                    </td>
                                                    <td className="border dark:border-gray-600 p-3 text-end dark:text-gray-200 amount">{formatCurrency(fee.base_amount || 0)}</td>
                                                </tr>
                                            )}

                                            {(fee as any).services_amount > 0 && (
                                                <tr>
                                                    <td className="border dark:border-gray-600 p-3 dark:text-gray-200">{t('serviceCharges')}</td>
                                                    <td className="border dark:border-gray-600 p-3 text-end dark:text-gray-200 amount">{formatCurrency((fee as any).services_amount || 0)}</td>
                                                </tr>
                                            )}

                                            {fee.sibling_discount > 0 && (
                                                <tr className="text-green-700 dark:text-green-400">
                                                    <td className="border dark:border-gray-600 p-3">{tf('settings.siblingDiscount')}</td>
                                                    <td className="border dark:border-gray-600 p-3 text-end amount">-{formatCurrency(fee.sibling_discount || 0)}</td>
                                                </tr>
                                            )}

                                            {fee.custom_discount > 0 && (
                                                <tr className="text-green-700 dark:text-green-400">
                                                    <td className="border dark:border-gray-600 p-3">
                                                        {ta('customDiscount')}
                                                        {(fee as any).discount_reason && (
                                                            <span className="text-gray-500 dark:text-gray-400 text-sm ms-2">({(fee as any).discount_reason})</span>
                                                        )}
                                                    </td>
                                                    <td className="border dark:border-gray-600 p-3 text-end amount">-{formatCurrency(fee.custom_discount || 0)}</td>
                                                </tr>
                                            )}

                                            {fee.late_fee_applied > 0 && (
                                                <tr className="text-orange-700 dark:text-orange-400">
                                                    <td className="border dark:border-gray-600 p-3 flex items-center gap-2">
                                                        {ta('lateFee')}
                                                        {(fee as any).late_fee_applied_at && (
                                                            <span className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1">
                                                                <Clock size={12} />
                                                                {jgDate((fee as any).late_fee_applied_at)}
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="border dark:border-gray-600 p-3 text-end amount">+{formatCurrency(fee.late_fee_applied || 0)}</td>
                                                </tr>
                                            )}

                                            <tr className="bg-gray-50 dark:bg-gray-700 font-bold">
                                                <td className="border dark:border-gray-600 p-3 dark:text-gray-100">{tf('totalAmount')}</td>
                                                <td className="border dark:border-gray-600 p-3 text-end dark:text-gray-100 amount">{formatCurrency(fee.final_amount || 0)}</td>
                                            </tr>

                                            <tr className="text-green-700 dark:text-green-400">
                                                <td className="border dark:border-gray-600 p-3">{tf('payments.amountPaid')}</td>
                                                <td className="border dark:border-gray-600 p-3 text-end amount">-{formatCurrency(fee.amount_paid || 0)}</td>
                                            </tr>

                                            <tr className="bg-emerald-50 dark:bg-emerald-900/30 font-bold text-emerald-800 dark:text-emerald-300">
                                                <td className="border dark:border-gray-600 p-3">{tf('balanceDue')}</td>
                                                <td className="border dark:border-gray-600 p-3 text-end amount">
                                                    {formatCurrency(Math.round((Number(fee.final_amount || 0) - Number(fee.amount_paid || 0)) * 1000) / 1000)}
                                                </td>
                                            </tr>
                                        </tbody>
                                    </table>

                                    {/* Notes */}
                                    {(fee as any).notes && (
                                        <div className="p-4 bg-yellow-50 dark:bg-yellow-900/30 rounded-lg border border-yellow-200 dark:border-yellow-700">
                                            <p className="text-sm text-yellow-800 dark:text-yellow-300">
                                                <strong>{t('note')}</strong> {(fee as any).notes}
                                            </p>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Payments Tab */}
                            {activeTab === 'payments' && (
                                <div>
                                    {fee?.payments && fee.payments.length > 0 ? (
                                        <div className="space-y-3">
                                            {fee.payments.map((payment) => (
                                                <div key={payment.id} className="p-4 border dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700">
                                                    <div className="flex justify-between items-start">
                                                        <div>
                                                            <p className="font-semibold text-green-700 dark:text-green-400">
                                                                {formatCurrency(payment.amount)}
                                                            </p>
                                                            <p className="text-sm text-gray-500 dark:text-gray-400">
                                                                {methodLabel(payment.payment_method || 'cash')}
                                                                {payment.payment_reference && (
                                                                    <span className="ms-2">• {t('reference', { ref: payment.payment_reference })}</span>
                                                                )}
                                                            </p>
                                                        </div>
                                                        <div className="text-end">
                                                            <p className="text-sm text-gray-600 dark:text-gray-300">
                                                                {jgDate(payment.payment_date)}
                                                            </p>
                                                            <p className="text-xs text-gray-400 dark:text-gray-500">
                                                                {new Date(payment.payment_date).toLocaleTimeString(printOptions.lang === 'ar' ? 'ar-LY' : 'en-GB', { hour: '2-digit', minute: '2-digit', numberingSystem: 'latn' })}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    {payment.notes && (
                                                        <p className="text-sm text-gray-500 dark:text-gray-400 mt-2 italic">"{payment.notes}"</p>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="text-center py-12 text-gray-500 dark:text-gray-400">
                                            <CreditCard size={48} className="mx-auto mb-4 opacity-30" />
                                            <p>{t('noPayments')}</p>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Adjustments Tab */}
                            {activeTab === 'adjustments' && (
                                <div>
                                    {adjustments.length > 0 ? (
                                        <div className="space-y-3">
                                            {adjustments.map((adj) => (
                                                <div key={adj.id} className="p-4 border dark:border-gray-600 rounded-lg">
                                                    <div className="flex justify-between items-start">
                                                        <div>
                                                            <p className="font-medium dark:text-gray-100">
                                                                {getAdjustmentTypeLabel(adj.adjustment_type)}
                                                            </p>
                                                            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{adj.reason}</p>
                                                        </div>
                                                        <div className="text-end">
                                                            <p className={`font-semibold ${adj.adjustment_amount < 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                                                                {adj.adjustment_amount < 0 ? '-' : '+'}{formatCurrency(Math.abs(adj.adjustment_amount))}
                                                            </p>
                                                            <p className="text-xs text-gray-400 dark:text-gray-500">
                                                                {jgDate(adj.created_at)}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <div className="flex justify-between text-xs text-gray-400 dark:text-gray-500 mt-2 pt-2 border-t dark:border-gray-600">
                                                        <span>{t('before', { amount: String(formatCurrency(adj.amount_before)) })}</span>
                                                        <span>{t('after', { amount: String(formatCurrency(adj.amount_after)) })}</span>
                                                    </div>
                                                    {adj.adjusted_by_profile && (
                                                        <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                                                            {ta('by', { name: `${adj.adjusted_by_profile.first_name || ''} ${adj.adjusted_by_profile.last_name || ''}`.trim() })}
                                                        </p>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="text-center py-12 text-gray-500 dark:text-gray-400">
                                            <History size={48} className="mx-auto mb-4 opacity-30" />
                                            <p>{t('noAdjustments')}</p>
                                        </div>
                                    )}
                                </div>
                            )}
                        </>
                    )}
                </div>

                {/* Footer */}
                <div className="p-4 border-t dark:border-gray-600 bg-gray-50 dark:bg-gray-700 flex justify-between items-center">
                    <button
                        onClick={onClose}
                        className="px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors"
                    >
                        {tc('close')}
                    </button>
                    <button
                        onClick={handlePrint}
                        className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors flex items-center gap-2"
                    >
                        <Printer size={18} />
                        {t('print')}
                    </button>
                </div>
            </div>
        </div>
    )
}
