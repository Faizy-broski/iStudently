'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { useCampus } from '@/context/CampusContext'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { IconLoader, IconUsers, IconPlus, IconTrash } from '@tabler/icons-react'
import { toast } from 'sonner'
import useSWR from 'swr'
import Link from 'next/link'
import * as accountingApi from '@/lib/api/accounting'
import type { Payee, PayeePayment } from '@/lib/api/accounting'
import { useTranslations } from 'next-intl'
import { useSchoolSettings } from '@/hooks/useSchoolSettings'
import { jgDate } from '@/lib/jahbadh-dates'

// Empty is allowed; anything else must look like an address (the server answers 400 otherwise).
const isValidPayeeEmail = (email: string) => !email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())

export default function PayeeDetailPage() {
    const router = useRouter()
    const t = useTranslations('admin.accounting.payees')
    const tf = useTranslations('admin.accounting.payees.form')
    const { formatCurrency, amountStep } = useSchoolSettings()
    const params = useParams()
    const payeeId = params.payeeId as string
    
    const { selectedCampus, loading: campusLoading } = useCampus() || {}
    const campusId = selectedCampus?.id

    const [saving, setSaving] = useState(false)
    const [deleting, setDeleting] = useState(false)
    const [formData, setFormData] = useState({
        name: '',
        email: '',
        phone: '',
        address: '',
        bank: '',
        account_number: '',
        swift_iban: '',
        bsb_bic: '',
        rollover: false
    })

    // New payment form
    const [showPaymentForm, setShowPaymentForm] = useState(false)
    const [paymentData, setPaymentData] = useState({
        amount: '',
        payment_date: new Date().toISOString().split('T')[0],
        description: '',
        reference_number: ''
    })
    const [savingPayment, setSavingPayment] = useState(false)

    // Fetch payee data
    const { data: payeeResponse, isLoading: loadingPayee, mutate: mutatePayee } = useSWR(
        campusId && payeeId ? ['payee', campusId, payeeId] : null,
        () => accountingApi.getPayeeById(campusId!, payeeId),
        { revalidateOnFocus: false }
    )

    // Fetch payee payments
    const { data: paymentsResponse, isLoading: loadingPayments, mutate: mutatePayments } = useSWR(
        campusId && payeeId ? ['payee-payments', campusId, payeeId] : null,
        () => accountingApi.getPayeePayments(campusId!, payeeId),
        { revalidateOnFocus: false }
    )

    const payee: Payee | undefined = payeeResponse?.data
    const payments: PayeePayment[] = useMemo(() => paymentsResponse?.data || [], [paymentsResponse?.data])

    // Initialize form when payee loads
    useEffect(() => {
        if (payee) {
            setFormData({
                name: payee.name || '',
                email: payee.email || '',
                phone: payee.phone || '',
                address: payee.address || '',
                bank: payee.bank || '',
                account_number: payee.account_number || '',
                swift_iban: payee.swift_iban || '',
                bsb_bic: payee.bsb_bic || '',
                rollover: payee.rollover || false
            })
        }
    }, [payee])

    const handleChange = (field: string, value: string | boolean) => {
        setFormData(prev => ({ ...prev, [field]: value }))
    }

    const handleSave = async () => {
        if (!campusId) return
        if (!formData.name.trim()) {
            toast.error(tf('name_required'))
            return
        }
        if (!isValidPayeeEmail(formData.email)) {
            toast.error(tf('invalid_email'))
            return
        }

        setSaving(true)
        try {
            await accountingApi.updatePayee(payeeId, {
                campus_id: campusId,
                ...formData,
                email: formData.email.trim()
            })
            toast.success(tf('updated'))
            mutatePayee()
        } catch (error: unknown) {
            const errorMessage = error instanceof Error ? error.message : tf('update_failed')
            toast.error(errorMessage)
        } finally {
            setSaving(false)
        }
    }

    const handleDelete = async () => {
        if (!campusId) return
        if (!confirm(tf('confirm_delete'))) return

        setDeleting(true)
        try {
            await accountingApi.deletePayee(campusId, payeeId)
            toast.success(tf('deleted'))
            router.push('/admin/accounting/payees')
        } catch (error: unknown) {
            const errorMessage = error instanceof Error ? error.message : tf('delete_failed')
            toast.error(errorMessage)
        } finally {
            setDeleting(false)
        }
    }

    const handleAddPayment = async () => {
        if (!campusId) return
        if (!paymentData.amount || parseFloat(paymentData.amount) <= 0) {
            toast.error(tf('amount_required'))
            return
        }

        setSavingPayment(true)
        try {
            await accountingApi.createPayeePayment(payeeId, {
                campus_id: campusId,
                amount: parseFloat(paymentData.amount),
                payment_date: paymentData.payment_date,
                description: paymentData.description,
                reference_number: paymentData.reference_number
            })
            toast.success(tf('payment_added'))
            setPaymentData({
                amount: '',
                payment_date: new Date().toISOString().split('T')[0],
                description: '',
                reference_number: ''
            })
            setShowPaymentForm(false)
            mutatePayments()
        } catch (error: unknown) {
            const errorMessage = error instanceof Error ? error.message : tf('payment_add_failed')
            toast.error(errorMessage)
        } finally {
            setSavingPayment(false)
        }
    }

    const handleDeletePayment = async (paymentId: string) => {
        if (!campusId) return
        if (!confirm(tf('confirm_delete_payment'))) return

        try {
            await accountingApi.deletePayeePayment(campusId, paymentId)
            toast.success(tf('payment_deleted'))
            mutatePayments()
        } catch (error: unknown) {
            const errorMessage = error instanceof Error ? error.message : tf('payment_delete_failed')
            toast.error(errorMessage)
        }
    }

    // Campus currency (3 decimals for LYD) and dd/mm/yyyy dates; it showed US dollars.
    const formatDate = (dateStr: string) => jgDate(dateStr)

    const totalPayments = useMemo(() => 
        payments.reduce((sum, p) => sum + Number(p.amount), 0), 
        [payments]
    )

    if (campusLoading || loadingPayee) {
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

    if (!payee) {
        return (
            <div className="container mx-auto py-6">
                <Card>
                    <CardContent className="pt-6">
                        <p className="text-muted-foreground text-center">{tf('not_found')}</p>
                    </CardContent>
                </Card>
            </div>
        )
    }

    return (
        <div className="container mx-auto py-6 space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <IconUsers className="h-8 w-8 text-[#3d8fb5]" />
                    <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
                </div>
                <div className="flex items-center gap-2">
                    <Button 
                        variant="outline"
                        onClick={handleDelete}
                        disabled={deleting}
                    >
                        {deleting ? tf('deleting') : tf('delete')}
                    </Button>
                    <Button 
                        onClick={handleSave}
                        disabled={saving}
                        className="bg-[#3d8fb5] hover:bg-[#357ea0]"
                    >
                        {saving ? tf('saving') : tf('save')}
                    </Button>
                </div>
            </div>

            {/* Back Link */}
            <div className="flex items-center gap-2">
                <Link href="/admin/accounting/payees" className="text-[#3d8fb5] hover:underline">
                    « {tf('back')}
                </Link>
                <span className="font-medium">{payee.name}</span>
            </div>

            {/* Payee Details Form */}
            <Card>
                <CardContent className="pt-6">
                    <div className="grid grid-cols-2 gap-x-12 gap-y-4">
                        {/* Start column */}
                        <div className="space-y-4">
                            <div>
                                <span className="text-sm underline">{formData.name}</span>
                                <Input
                                    value={formData.name}
                                    onChange={(e) => handleChange('name', e.target.value)}
                                    className="border-0 border-b rounded-none focus-visible:ring-0 px-0 hidden"
                                />
                                <Label className="text-[#3d8fb5] text-xs block">{tf('name')}</Label>
                            </div>
                            <div>
                                <span className="text-sm underline">{formData.phone || '-'}</span>
                                <Label className="text-[#3d8fb5] text-xs block">{tf('phone')}</Label>
                            </div>
                            <div>
                                <span className="text-sm underline">{formData.bank || '-'}</span>
                                <Label className="text-[#3d8fb5] text-xs block">{tf('bank')}</Label>
                            </div>
                            <div>
                                <span className="text-sm underline">{formData.swift_iban || '-'}</span>
                                <Label className="text-[#3d8fb5] text-xs block">{tf('swift_iban')}</Label>
                            </div>
                            <div className="pt-2">
                                <span className="text-sm underline">{formData.rollover ? tf('yes') : tf('no')}</span>
                                <span className="text-sm ms-1">{tf('rollover')}</span>
                            </div>
                        </div>

                        {/* End column */}
                        <div className="space-y-4">
                            <div>
                                <span className="text-sm underline">{formData.email || '-'}</span>
                                <Label className="text-[#3d8fb5] text-xs block">{tf('email')}</Label>
                            </div>
                            <div>
                                <span className="text-sm underline">{formData.address || '-'}</span>
                                <Label className="text-[#3d8fb5] text-xs block">{tf('address')}</Label>
                            </div>
                            <div>
                                <span className="text-sm underline">{formData.account_number || '-'}</span>
                                <Label className="text-[#3d8fb5] text-xs block">{tf('account_number')}</Label>
                            </div>
                            <div>
                                <span className="text-sm underline">{formData.bsb_bic || '-'}</span>
                                <Label className="text-[#3d8fb5] text-xs block">{tf('bic_swift')}</Label>
                            </div>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Edit Form (Hidden by default, toggle to show) */}
            <Card>
                <CardContent className="pt-6">
                    <h3 className="font-medium mb-4">{tf('edit_details')}</h3>
                    <div className="grid grid-cols-2 gap-x-12 gap-y-4">
                        {/* Start column */}
                        <div className="space-y-4">
                            <div>
                                <Label className="text-[#3d8fb5] text-xs">{tf('name')}</Label>
                                <Input
                                    value={formData.name}
                                    onChange={(e) => handleChange('name', e.target.value)}
                                />
                            </div>
                            <div>
                                <Label className="text-[#3d8fb5] text-xs">{tf('phone')}</Label>
                                <Input
                                    value={formData.phone}
                                    onChange={(e) => handleChange('phone', e.target.value)}
                                />
                            </div>
                            <div>
                                <Label className="text-[#3d8fb5] text-xs">{tf('bank')}</Label>
                                <Input
                                    value={formData.bank}
                                    onChange={(e) => handleChange('bank', e.target.value)}
                                />
                            </div>
                            <div>
                                <Label className="text-[#3d8fb5] text-xs">{tf('swift_iban')}</Label>
                                <Input
                                    value={formData.swift_iban}
                                    onChange={(e) => handleChange('swift_iban', e.target.value)}
                                />
                            </div>
                            <div className="flex items-center gap-2 pt-2">
                                <Checkbox
                                    id="rollover"
                                    checked={formData.rollover}
                                    onCheckedChange={(checked) => handleChange('rollover', checked === true)}
                                />
                                <label htmlFor="rollover" className="text-sm cursor-pointer">
                                    {tf('rollover')}
                                </label>
                            </div>
                        </div>

                        {/* End column */}
                        <div className="space-y-4">
                            <div>
                                <Label className="text-[#3d8fb5] text-xs">{tf('email')}</Label>
                                <Input
                                    type="email"
                                    value={formData.email}
                                    onChange={(e) => handleChange('email', e.target.value)}
                                />
                            </div>
                            <div>
                                <Label className="text-[#3d8fb5] text-xs">{tf('address')}</Label>
                                <Input
                                    value={formData.address}
                                    onChange={(e) => handleChange('address', e.target.value)}
                                />
                            </div>
                            <div>
                                <Label className="text-[#3d8fb5] text-xs">{tf('account_number')}</Label>
                                <Input
                                    value={formData.account_number}
                                    onChange={(e) => handleChange('account_number', e.target.value)}
                                />
                            </div>
                            <div>
                                <Label className="text-[#3d8fb5] text-xs">{tf('bic_swift')}</Label>
                                <Input
                                    value={formData.bsb_bic}
                                    onChange={(e) => handleChange('bsb_bic', e.target.value)}
                                />
                            </div>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Save Button */}
            <div className="flex justify-center">
                <Button 
                    onClick={handleSave}
                    disabled={saving}
                    className="bg-[#3d8fb5] hover:bg-[#357ea0] px-8"
                >
                    {saving ? tf('saving') : tf('save')}
                </Button>
            </div>

            {/* Payments Section */}
            <div className="flex justify-end">
                <Link 
                    href="#payments"
                    className="text-[#3d8fb5] hover:underline"
                >
                    {tf('payments')}
                </Link>
            </div>

            <Card id="payments">
                <CardContent className="pt-6">
                    <h3 className="font-medium mb-4">{tf('payments_history')}</h3>
                    
                    {loadingPayments ? (
                        <div className="flex items-center justify-center py-4">
                            <IconLoader className="h-5 w-5 animate-spin text-muted-foreground" />
                        </div>
                    ) : payments.length === 0 ? (
                        <p className="text-muted-foreground text-center py-4">{tf('no_payments')}</p>
                    ) : (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="text-[#3d8fb5]">{tf('date')}</TableHead>
                                    <TableHead className="text-[#3d8fb5]">{tf('description')}</TableHead>
                                    <TableHead className="text-[#3d8fb5]">{tf('reference')}</TableHead>
                                    <TableHead className="text-[#3d8fb5] text-end">{tf('amount')}</TableHead>
                                    <TableHead></TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {payments.map(payment => (
                                    <TableRow key={payment.id}>
                                        <TableCell>{formatDate(payment.payment_date)}</TableCell>
                                        <TableCell>{payment.description || '-'}</TableCell>
                                        <TableCell>{payment.reference_number || '-'}</TableCell>
                                        <TableCell className="text-end">{formatCurrency(payment.amount)}</TableCell>
                                        <TableCell>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => handleDeletePayment(payment.id)}
                                            >
                                                <IconTrash className="h-4 w-4 text-red-500" />
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                                <TableRow className="font-semibold bg-muted/50">
                                    <TableCell colSpan={3}>{tf('total')}</TableCell>
                                    <TableCell className="text-end">{formatCurrency(totalPayments)}</TableCell>
                                    <TableCell></TableCell>
                                </TableRow>
                            </TableBody>
                        </Table>
                    )}

                    {/* Add Payment Form */}
                    {showPaymentForm ? (
                        <div className="mt-4 p-4 border rounded-lg space-y-4">
                            <h4 className="font-medium">{tf('add_payment')}</h4>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <Label>{tf('amount')}</Label>
                                    <Input
                                        type="number"
                                        step={amountStep}
                                        min="0"
                                        value={paymentData.amount}
                                        onChange={(e) => setPaymentData(prev => ({ ...prev, amount: e.target.value }))}
                                        placeholder="0.00"
                                    />
                                </div>
                                <div>
                                    <Label>{tf('date')}</Label>
                                    <Input
                                        type="date"
                                        value={paymentData.payment_date}
                                        onChange={(e) => setPaymentData(prev => ({ ...prev, payment_date: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <Label>{tf('description')}</Label>
                                    <Input
                                        value={paymentData.description}
                                        onChange={(e) => setPaymentData(prev => ({ ...prev, description: e.target.value }))}
                                        placeholder={tf('description_placeholder')}
                                    />
                                </div>
                                <div>
                                    <Label>{tf('reference_number')}</Label>
                                    <Input
                                        value={paymentData.reference_number}
                                        onChange={(e) => setPaymentData(prev => ({ ...prev, reference_number: e.target.value }))}
                                        placeholder={tf('reference_placeholder')}
                                    />
                                </div>
                            </div>
                            <div className="flex gap-2">
                                <Button 
                                    onClick={handleAddPayment}
                                    disabled={savingPayment}
                                    className="bg-[#3d8fb5] hover:bg-[#357ea0]"
                                >
                                    {savingPayment ? tf('saving') : tf('add_payment')}
                                </Button>
                                <Button 
                                    variant="outline"
                                    onClick={() => setShowPaymentForm(false)}
                                >
                                    {tf('cancel')}
                                </Button>
                            </div>
                        </div>
                    ) : (
                        <Button
                            variant="ghost"
                            onClick={() => setShowPaymentForm(true)}
                            className="mt-4 text-[#3d8fb5]"
                        >
                            <IconPlus className="h-4 w-4 me-2" />
                            {tf('add_payment')}
                        </Button>
                    )}
                </CardContent>
            </Card>
        </div>
    )
}
