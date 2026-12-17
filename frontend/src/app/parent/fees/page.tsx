'use client'

import { useState, useMemo, useRef } from 'react'
import { useParentDashboard } from '@/context/ParentDashboardContext'
import { usePaymentHistory } from '@/hooks/useParentDashboard'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { 
  CreditCard, 
  CheckCircle, 
  Clock, 
  AlertCircle, 
  Loader2, 
  Download,
  Receipt,
  Filter,
  Calendar,
  Printer
} from 'lucide-react'

import { FeeDueDateBadge } from '@/components/shared/FeeDueDateBadge'
import { useSchoolSettings } from '@/hooks/useSchoolSettings'
import { useTranslations } from 'next-intl'
import { useFeeLabels } from '@/lib/fee-labels'
import { jgDate } from '@/lib/jahbadh-dates'
import { openPrintPreview } from '@/lib/utils/printLayout'

// Finance test report (Dec 2026): this page and its challan were written in English with "$" only.
// Everything now comes from `fees.parentFees`, amounts use the campus currency (3 decimals for LYD),
// and the challan prints through the shared print window in the page language and direction.

const escapeHtml = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c))

export default function ParentFeesPage() {
  const currentDate = new Date()
  const [selectedMonth, setSelectedMonth] = useState(0) // 0 = All months
  const [selectedYear, setSelectedYear] = useState(currentDate.getFullYear())
  const t = useTranslations('fees.parentFees')
  const tf = useTranslations('fees')
  const { statusLabel, methodLabel, printOptions, locale } = useFeeLabels()

  const { selectedStudent, students, isLoading: studentsLoading } = useParentDashboard()
  const { fees, isLoading: feesLoading, error } = usePaymentHistory()

  const student = students.find(s => s.id === selectedStudent)
  const isLoading = studentsLoading || feesLoading

  const { formatCurrency: formatMoney } = useSchoolSettings()
  const formatCurrency = (amount: number) => String(formatMoney(Number(amount) || 0))
  // A negative balance is money paid above the fee: shown as credit, never as 0.
  const balanceText = (balance: number) =>
    Number(balance) < 0 ? `${tf('credit')}: ${formatCurrency(-Number(balance))}` : formatCurrency(balance)

  const months = useMemo(() => [
    { value: 0, label: t('allMonths') },
    ...Array.from({ length: 12 }, (_, i) => ({
      value: i + 1,
      label: new Date(2000, i, 1).toLocaleString(locale === 'ar' ? 'ar-LY' : locale, { month: 'long' }),
    })),
  ], [t, locale])

  // Categorize fees
  const categorizedFees = useMemo(() => {
    if (!fees || fees.length === 0) {
      return { paid: [], pending: [], overdue: [] }
    }

    const now = new Date()

    // Filter by month if selected
    let filtered = fees
    if (selectedMonth > 0) {
      filtered = fees.filter((f: any) => {
        const dueDate = f.due_date ? new Date(f.due_date) : now
        return dueDate.getMonth() + 1 === selectedMonth && dueDate.getFullYear() === selectedYear
      })
    }

    const paid = filtered.filter((f: any) =>
      f.status === 'paid' || f.balance <= 0
    )
    const pending = filtered.filter((f: any) =>
      f.status !== 'paid' && f.balance > 0 && (!f.due_date || new Date(f.due_date) >= now)
    )
    const overdue = filtered.filter((f: any) =>
      f.status !== 'paid' && f.balance > 0 && f.due_date && new Date(f.due_date) < now
    )

    return { paid, pending, overdue }
  }, [fees, selectedMonth, selectedYear])

  // Stats
  const stats = useMemo(() => {
    const paidAmount = categorizedFees.paid.reduce((sum: number, f: any) => sum + (f.final_amount || 0), 0)
    const pendingAmount = categorizedFees.pending.reduce((sum: number, f: any) => sum + (f.balance || 0), 0)
    const overdueAmount = categorizedFees.overdue.reduce((sum: number, f: any) => sum + (f.balance || 0), 0)

    return {
      paidAmount,
      pendingAmount,
      overdueAmount,
      paidCount: categorizedFees.paid.length,
      pendingCount: categorizedFees.pending.length,
      overdueCount: categorizedFees.overdue.length
    }
  }, [categorizedFees])

  const feeState = (fee: any): 'paid' | 'overdue' | 'pending' =>
    fee.status === 'paid' || fee.balance <= 0 ? 'paid' : fee.due_date && new Date(fee.due_date) < new Date() ? 'overdue' : 'pending'

  // Challan: printed in the page language and direction, with the campus header.
  const downloadChallan = (fee: any) => {
    const e = escapeHtml
    const state = feeState(fee)
    const studentName = `${student?.first_name || ''} ${student?.last_name || ''}`.trim()
    const box = (label: string, value: string) => `<div class="detail-box"><label>${e(label)}</label><span dir="auto">${value}</span></div>`
    const row = (label: string, value: string) => `<div class="amount-row"><span>${e(label)}</span><span>${e(value)}</span></div>`
    const payments: any[] = Array.isArray(fee.payments) ? fee.payments : []

    const bodyHtml = `
      <div class="challan">
        <div class="header">
          <h1>${e(tf('challan.title'))}</h1>
          <p>${e(tf('challan.academicYear', { year: String(fee.academic_year ?? '') }))}</p>
          <p>${e(tf('challan.generatedOn', { date: jgDate(new Date()) }))}</p>
        </div>
        <div class="details">
          ${box(t('studentName'), e(studentName || '—'))}
          ${box(t('studentNumber'), e(student?.student_number || '—'))}
          ${box(t('classSection'), e([student?.grade_level, student?.section].filter(Boolean).join(' - ') || '—'))}
          ${box(t('feeType'), e(fee.fee_name || fee.category || t('fee')))}
          ${box(t('dueDate'), e(fee.due_date ? jgDate(fee.due_date) : '—'))}
          ${box(t('status'), `<span class="status ${state}">${e(statusLabel(state))}</span>`)}
        </div>
        <div class="amount-section">
          ${row(tf('baseAmount'), formatCurrency(fee.base_amount || fee.final_amount || 0))}
          ${Number(fee.final_amount) !== Number(fee.base_amount) ? row(t('finalAmount'), formatCurrency(fee.final_amount || 0)) : ''}
          ${row(t('amountPaid'), formatCurrency(fee.amount_paid || 0))}
          ${row(tf('balanceDue'), balanceText(fee.balance || 0))}
        </div>
        ${payments.length > 0 ? `
        <h3>${e(t('paymentHistory'))}</h3>
        <table>
          <thead><tr><th>${e(t('date'))}</th><th>${e(tf('challan.amount'))}</th><th>${e(t('method'))}</th><th>${e(t('reference'))}</th></tr></thead>
          <tbody>
            ${payments.map((p: any) => `<tr>
              <td>${e(p.payment_date ? jgDate(p.payment_date) : '—')}</td>
              <td>${e(formatCurrency(p.amount || 0))}</td>
              <td>${e(methodLabel(p.payment_method) || '—')}</td>
              <td dir="auto">${e(p.payment_reference || '-')}</td>
            </tr>`).join('')}
          </tbody>
        </table>` : ''}
        <div class="footer">
          <p>${e(t('footerComputer'))}</p>
          <p>${e(t('footerContact'))}</p>
        </div>
      </div>`

    const bodyStyles = `
      .challan { max-width: 800px; margin: 0 auto; }
      .header { text-align: center; border-bottom: 2px solid #333; padding-bottom: 16px; margin-bottom: 24px; }
      .header h1 { margin: 0; color: #333; }
      .header p { margin: 5px 0; color: #666; }
      .details { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px; }
      .detail-box { padding: 12px; background: #f5f5f5; border-radius: 8px; }
      .detail-box label { font-size: 12px; color: #666; display: block; }
      .detail-box span { font-size: 15px; font-weight: bold; color: #333; }
      .amount-section { background: #e8f5e9; padding: 16px; border-radius: 8px; margin-bottom: 24px; }
      .amount-row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #c8e6c9; }
      .amount-row:last-child { border-bottom: none; font-size: 17px; font-weight: bold; }
      .status { display: inline-block; padding: 4px 12px; border-radius: 20px; font-weight: bold; }
      .status.paid { background: #c8e6c9; color: #2e7d32; }
      .status.pending { background: #fff3e0; color: #ef6c00; }
      .status.overdue { background: #ffebee; color: #c62828; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
      th, td { padding: 8px; border: 1px solid #ddd; text-align: start; }
      th { background: #f5f5f5; }
      .footer { margin-top: 32px; text-align: center; font-size: 12px; color: #666; }
    `

    openPrintPreview({
      title: `${tf('challan.title')} - ${fee.fee_name || fee.category || ''}`,
      bodyHtml,
      bodyStyles,
      school: { name: student?.campus_name || '' },
      reportLabel: tf('challan.title'),
      dir: printOptions.dir,
      lang: printOptions.lang,
      labels: { ...printOptions.labels, print: tf('challan.print') },
    })
  }

  const renderFeeRow = (fee: any, showStatus = true) => {
    const isPaid = fee.status === 'paid' || fee.balance <= 0
    const isOverdue = !isPaid && fee.due_date && new Date(fee.due_date) < new Date()

    return (
      <div 
        key={fee.id} 
        className="flex items-center justify-between p-4 border rounded-lg hover:bg-accent/50 transition-colors"
      >
        <div className="flex items-center gap-4 flex-1">
          <div className={`p-2 rounded-lg ${
            isPaid ? 'bg-green-100 dark:bg-green-900/30' :
            isOverdue ? 'bg-red-100 dark:bg-red-900/30' :
            'bg-yellow-100 dark:bg-yellow-900/30'
          }`}>
            <Receipt className={`h-5 w-5 ${
              isPaid ? 'text-green-600' :
              isOverdue ? 'text-red-600' :
              'text-yellow-600'
            }`} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="font-semibold truncate">{fee.fee_name || fee.category || t('fee')}</h4>
              {showStatus && (
                <Badge
                  variant={isPaid ? 'default' : isOverdue ? 'destructive' : 'secondary'}
                  className={isPaid ? 'bg-green-500' : ''}
                >
                  {statusLabel(isPaid ? 'paid' : isOverdue ? 'overdue' : 'pending')}
                </Badge>
              )}
              <FeeDueDateBadge dueDate={fee.due_date} status={fee.status} />
            </div>
            <div className="flex items-center gap-4 mt-1 text-xs text-muted-foreground">
              <span>{t('amountLabel')}: {formatCurrency(fee.final_amount || 0)}</span>
              {fee.due_date && (
                <span className="flex items-center gap-1">
                  <Calendar className="h-3 w-3" />
                  {t('dueLabel')}: {jgDate(fee.due_date)}
                </span>
              )}
            </div>
            {fee.amount_paid > 0 && !isPaid && (
              <p className="text-xs text-green-600 mt-1">
                {t('paidLabel')}: {formatCurrency(fee.amount_paid)} • {t('balanceLabel')}: {balanceText(fee.balance)}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-end">
            <p className={`text-lg font-bold ${
              isPaid ? 'text-green-600' : isOverdue ? 'text-red-600' : 'text-yellow-600'
            }`}>
              {Number(fee.balance) < 0 ? balanceText(fee.balance) : formatCurrency(isPaid ? fee.final_amount : fee.balance)}
            </p>
            <p className="text-xs text-muted-foreground">
              {isPaid ? t('totalPaid') : t('balanceLabel')}
            </p>
          </div>
          <Button 
            variant="outline" 
            size="sm"
            onClick={() => downloadChallan(fee)}
            className="flex items-center gap-1"
          >
            <Download className="h-4 w-4" />
            {t('challanButton')}
          </Button>
        </div>
      </div>
    )
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="p-8">
        <Card className="border-red-200 bg-red-50 dark:bg-red-950/20">
          <CardContent className="p-6 flex items-center gap-4">
            <AlertCircle className="h-8 w-8 text-red-600" />
            <div>
              <h3 className="font-semibold text-red-900 dark:text-red-200">{t('loadError')}</h3>
              <p className="text-red-700 dark:text-red-300">{error?.message}</p>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <CreditCard className="h-8 w-8" />
            {t('title')}
          </h1>
          <p className="text-muted-foreground mt-1">
            {student ? t('subtitleStudent', { name: `${student.first_name} ${student.last_name}`.trim() }) : t('subtitle')}
          </p>
        </div>

      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-6 text-center">
            <div className="p-3 bg-green-100 dark:bg-green-900/30 rounded-full w-fit mx-auto mb-3">
              <CheckCircle className="h-6 w-6 text-green-600" />
            </div>
            <p className="text-2xl font-bold text-green-600">{formatCurrency(stats.paidAmount)}</p>
            <p className="text-sm text-muted-foreground">{t('totalPaid')} ({stats.paidCount})</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6 text-center">
            <div className="p-3 bg-yellow-100 dark:bg-yellow-900/30 rounded-full w-fit mx-auto mb-3">
              <Clock className="h-6 w-6 text-yellow-600" />
            </div>
            <p className="text-2xl font-bold text-yellow-600">{formatCurrency(stats.pendingAmount)}</p>
            <p className="text-sm text-muted-foreground">{statusLabel('pending')} ({stats.pendingCount})</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6 text-center">
            <div className="p-3 bg-red-100 dark:bg-red-900/30 rounded-full w-fit mx-auto mb-3">
              <AlertCircle className="h-6 w-6 text-red-600" />
            </div>
            <p className="text-2xl font-bold text-red-600">{formatCurrency(stats.overdueAmount)}</p>
            <p className="text-sm text-muted-foreground">{statusLabel('overdue')} ({stats.overdueCount})</p>
          </CardContent>
        </Card>
      </div>

      {/* Tabs with Month Filter */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>{t('detailsTitle')}</CardTitle>
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <Select 
                value={`${selectedMonth}-${selectedYear}`} 
                onValueChange={(value) => {
                  const [month, year] = value.split('-')
                  setSelectedMonth(parseInt(month))
                  setSelectedYear(parseInt(year))
                }}
              >
                <SelectTrigger className="w-[180px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {months.map(month => (
                    <SelectItem key={month.value} value={`${month.value}-${selectedYear}`}>
                      {month.label} {month.value > 0 ? selectedYear : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="pending" className="w-full">
            <TabsList className="grid w-full grid-cols-3 mb-6">
              <TabsTrigger value="paid" className="flex items-center gap-2">
                <CheckCircle className="h-4 w-4" />
                {statusLabel('paid')} ({stats.paidCount})
              </TabsTrigger>
              <TabsTrigger value="pending" className="flex items-center gap-2">
                <Clock className="h-4 w-4" />
                {statusLabel('pending')} ({stats.pendingCount})
              </TabsTrigger>
              <TabsTrigger value="overdue" className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4" />
                {statusLabel('overdue')} ({stats.overdueCount})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="paid">
              {categorizedFees.paid.length > 0 ? (
                <div className="space-y-3">
                  {categorizedFees.paid
                    .sort((a: any, b: any) => new Date(b.due_date || 0).getTime() - new Date(a.due_date || 0).getTime())
                    .map((fee: any) => renderFeeRow(fee, false))}
                </div>
              ) : (
                <div className="text-center py-12 text-muted-foreground">
                  <Receipt className="h-16 w-16 mx-auto mb-4 opacity-30" />
                  <p className="text-lg">{t('noPaid')}</p>
                  <p className="text-sm">{t('noPaidHint')}</p>
                </div>
              )}
            </TabsContent>

            <TabsContent value="pending">
              {categorizedFees.pending.length > 0 ? (
                <div className="space-y-3">
                  {categorizedFees.pending
                    .sort((a: any, b: any) => new Date(a.due_date || 0).getTime() - new Date(b.due_date || 0).getTime())
                    .map((fee: any) => renderFeeRow(fee, false))}
                </div>
              ) : (
                <div className="text-center py-12 text-muted-foreground">
                  <CheckCircle className="h-16 w-16 mx-auto mb-4 text-green-500 opacity-50" />
                  <p className="text-lg text-green-600">{t('noPending')}</p>
                  <p className="text-sm">{t('noPendingHint')}</p>
                </div>
              )}
            </TabsContent>

            <TabsContent value="overdue">
              {categorizedFees.overdue.length > 0 ? (
                <div className="space-y-3">
                  {categorizedFees.overdue
                    .sort((a: any, b: any) => new Date(a.due_date || 0).getTime() - new Date(b.due_date || 0).getTime())
                    .map((fee: any) => renderFeeRow(fee, false))}
                </div>
              ) : (
                <div className="text-center py-12 text-muted-foreground">
                  <CheckCircle className="h-16 w-16 mx-auto mb-4 text-green-500 opacity-50" />
                  <p className="text-lg text-green-600">{t('noOverdue')}</p>
                  <p className="text-sm">{t('noOverdueHint')}</p>
                </div>
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      {/* Payment Information */}
      <Card className="border-blue-200 bg-blue-50 dark:bg-blue-950/20">
        <CardContent className="p-6">
          <h3 className="font-bold text-blue-900 dark:text-blue-200 mb-3 flex items-center gap-2">
            <AlertCircle className="h-5 w-5" />
            {t('infoTitle')}
          </h3>
          <ul className="text-blue-800 dark:text-blue-300 text-sm space-y-2 list-disc list-inside">
            <li>{t('info1')}</li>
            <li>{t('info2')}</li>
            <li>{t('info3')}</li>
            <li>{t('info4')}</li>
          </ul>
        </CardContent>
      </Card>
    </div>
  )
}
