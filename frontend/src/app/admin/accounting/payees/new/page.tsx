'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useCampus } from '@/context/CampusContext'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { IconLoader, IconUsers } from '@tabler/icons-react'
import { toast } from 'sonner'
import Link from 'next/link'
import * as accountingApi from '@/lib/api/accounting'
import { useTranslations } from 'next-intl'

// Empty is allowed; anything else must look like an address (the server answers 400 otherwise).
const isValidPayeeEmail = (email: string) => !email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())

export default function NewPayeePage() {
    const router = useRouter()
    const t = useTranslations('admin.accounting.payees')
    const tf = useTranslations('admin.accounting.payees.form')
    const { selectedCampus, loading: campusLoading } = useCampus() || {}
    const campusId = selectedCampus?.id

    const [saving, setSaving] = useState(false)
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

    const handleChange = (field: string, value: string | boolean) => {
        setFormData(prev => ({ ...prev, [field]: value }))
    }

    const handleSave = async () => {
        if (!campusId) return
        if (!formData.name.trim()) {
            toast.error(tf('name_required'))
            return
        }
        // The server rejects an invalid email with 400: say so before sending.
        if (!isValidPayeeEmail(formData.email)) {
            toast.error(tf('invalid_email'))
            return
        }

        setSaving(true)
        try {
            await accountingApi.createPayee({
                campus_id: campusId,
                ...formData,
                email: formData.email.trim()
            })
            toast.success(tf('created'))
            router.push('/admin/accounting/payees')
        } catch (error: unknown) {
            const errorMessage = error instanceof Error ? error.message : tf('create_failed')
            toast.error(errorMessage)
        } finally {
            setSaving(false)
        }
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
                        <p className="text-muted-foreground text-center">{t('select_campus')}</p>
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
                <Button 
                    onClick={handleSave}
                    disabled={saving}
                    className="bg-[#3d8fb5] hover:bg-[#357ea0]"
                >
                    {saving ? tf('saving') : tf('save')}
                </Button>
            </div>

            {/* Back Link */}
            <div className="flex items-center gap-2">
                <Link href="/admin/accounting/payees" className="text-[#3d8fb5] hover:underline">
                    « {tf('back')}
                </Link>
                <span className="text-muted-foreground">{t('add_payee')}</span>
            </div>

            {/* Form */}
            <Card>
                <CardContent className="pt-6">
                    <div className="grid grid-cols-2 gap-x-12 gap-y-4">
                        {/* Start column */}
                        <div className="space-y-4">
                            <div>
                                <Input
                                    value={formData.name}
                                    onChange={(e) => handleChange('name', e.target.value)}
                                    placeholder=""
                                    className="border-0 border-b rounded-none focus-visible:ring-0 px-0"
                                />
                                <Label className="text-[#3d8fb5] text-xs">{tf('name')}</Label>
                            </div>
                            <div>
                                <Input
                                    value={formData.phone}
                                    onChange={(e) => handleChange('phone', e.target.value)}
                                    placeholder=""
                                    className="border-0 border-b rounded-none focus-visible:ring-0 px-0"
                                />
                                <Label className="text-[#3d8fb5] text-xs">{tf('phone')}</Label>
                            </div>
                            <div>
                                <Input
                                    value={formData.bank}
                                    onChange={(e) => handleChange('bank', e.target.value)}
                                    placeholder=""
                                    className="border-0 border-b rounded-none focus-visible:ring-0 px-0"
                                />
                                <Label className="text-[#3d8fb5] text-xs">{tf('bank')}</Label>
                            </div>
                            <div>
                                <Input
                                    value={formData.swift_iban}
                                    onChange={(e) => handleChange('swift_iban', e.target.value)}
                                    placeholder=""
                                    className="border-0 border-b rounded-none focus-visible:ring-0 px-0"
                                />
                                <Label className="text-[#3d8fb5] text-xs">{tf('swift_iban')}</Label>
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
                                <Input
                                    type="email"
                                    value={formData.email}
                                    onChange={(e) => handleChange('email', e.target.value)}
                                    placeholder={tf('email')}
                                    className="border-0 border-b rounded-none focus-visible:ring-0 px-0"
                                />
                                <Label className="text-[#3d8fb5] text-xs">{tf('email')}</Label>
                            </div>
                            <div>
                                <Input
                                    value={formData.address}
                                    onChange={(e) => handleChange('address', e.target.value)}
                                    placeholder=""
                                    className="border-0 border-b rounded-none focus-visible:ring-0 px-0"
                                />
                                <Label className="text-[#3d8fb5] text-xs">{tf('address')}</Label>
                            </div>
                            <div>
                                <Input
                                    value={formData.account_number}
                                    onChange={(e) => handleChange('account_number', e.target.value)}
                                    placeholder=""
                                    className="border-0 border-b rounded-none focus-visible:ring-0 px-0"
                                />
                                <Label className="text-[#3d8fb5] text-xs">{tf('account_number')}</Label>
                            </div>
                            <div>
                                <Input
                                    value={formData.bsb_bic}
                                    onChange={(e) => handleChange('bsb_bic', e.target.value)}
                                    placeholder=""
                                    className="border-0 border-b rounded-none focus-visible:ring-0 px-0"
                                />
                                <Label className="text-[#3d8fb5] text-xs">{tf('bic_swift')}</Label>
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
        </div>
    )
}
