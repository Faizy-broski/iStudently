'use client'

// Finance test report (Dec 2026): fee statuses and payment methods were shown raw ("PAID", "cash"),
// and print windows were English/LTR in the Arabic UI. One place for the translated labels and the
// print-window options (direction, language, toolbar texts) of the fee screens.

import { useCallback, useMemo } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import type { PrintLabels } from '@/lib/utils/printLayout'

const STATUS_KEYS: Record<string, string> = {
  paid: 'statusPaid',
  unpaid: 'statusUnpaid',
  pending: 'statusPending',
  overdue: 'statusOverdue',
  partial: 'statusPartial',
  partially_paid: 'statusPartial',
  waived: 'statusWaived',
  collected: 'statusCollected',
}

const METHOD_KEYS: Record<string, string> = {
  cash: 'cash',
  online: 'online',
  cheque: 'cheque',
  check: 'cheque',
  bank: 'bank',
  bank_deposit: 'bankDeposit',
  bank_transfer: 'bankDeposit',
}

export function useFeeLabels() {
  const t = useTranslations('fees')
  const tc = useTranslations('common')
  const locale = useLocale()

  const statusLabel = useCallback((status: string | null | undefined): string => {
    if (!status) return ''
    const key = STATUS_KEYS[status.toLowerCase()]
    return key ? t(key) : status
  }, [t])

  const methodLabel = useCallback((method: string | null | undefined): string => {
    if (!method) return ''
    const key = METHOD_KEYS[method.toLowerCase()]
    return key ? t(`payments.${key}`) : method
  }, [t])

  const isRtl = locale === 'ar'
  const printOptions = useMemo(() => {
    const labels: PrintLabels = {
      print: t('printWindow.print'),
      close: tc('close'),
      generating: t('printWindow.generating'),
      allowPopups: t('printWindow.allowPopups'),
      pleaseWait: t('printWindow.pleaseWait'),
      failed: t('printWindow.failed'),
      downloaded: t('printWindow.downloaded'),
    }
    return { dir: (isRtl ? 'rtl' : 'ltr') as 'rtl' | 'ltr', lang: isRtl ? 'ar' : 'en', labels }
  }, [t, tc, isRtl])

  return { statusLabel, methodLabel, printOptions, isRtl, locale }
}
