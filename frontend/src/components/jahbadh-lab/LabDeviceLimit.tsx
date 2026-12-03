'use client'

import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Loader2, Monitor, MonitorSmartphone, RefreshCw, Smartphone, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { releaseMyLabDevice, type LabDevice, type LabDeviceLimitData } from '@/lib/jahbadh-lab'

function PlatformIcon({ platform }: { platform: string | null }) {
  const p = (platform || '').toLowerCase()
  const Icon = p === 'android' || p === 'ios' || p === 'mobile' ? Smartphone : Monitor
  return <Icon size={18} className="text-indigo-600 dark:text-indigo-400" aria-hidden />
}

/**
 * Shown when the school's Jahbadh Lab device limit is reached: the user releases one of their
 * devices and tries again.
 */
export default function LabDeviceLimit({ data, onRetry }: { data: LabDeviceLimitData; onRetry: () => void }) {
  const t = useTranslations('jahbadhLabDevices')
  const locale = useLocale()
  const [devices, setDevices] = useState<LabDevice[]>(data.devices)
  const [releasingId, setReleasingId] = useState<string | null>(null)

  const release = async (d: LabDevice) => {
    setReleasingId(d.id)
    const res = await releaseMyLabDevice(d.id)
    setReleasingId(null)
    if (!res.ok) { toast.error(res.error || t('releaseFailed')); return }
    setDevices((prev) => prev.filter((x) => x.id !== d.id))
    toast.success(t('released'))
    onRetry()
  }

  const fmt = (iso: string) => {
    try { return new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) } catch { return iso }
  }

  return (
    <div className="flex min-h-[30vh] flex-col items-center justify-center gap-4 px-4 text-center">
      <MonitorSmartphone size={40} className="text-amber-400" aria-hidden />
      <div>
        <p className="mb-1 font-semibold text-gray-800 dark:text-gray-100">{t('title')}</p>
        <p className="max-w-md text-sm text-gray-500 dark:text-gray-400">
          {data.limit ? t('description', { limit: data.limit }) : t('descriptionNoLimit')}
        </p>
      </div>

      {devices.length > 0 ? (
        <ul className="flex w-full max-w-md flex-col gap-2 text-start">
          {devices.map((d) => (
            <li key={d.id} className="flex items-center gap-3 rounded-xl border bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
              <PlatformIcon platform={d.platform} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-medium text-gray-800 dark:text-gray-100">{d.label || d.platform || t('unknownDevice')}</span>
                  {d.is_current && <Badge variant="secondary">{t('thisDevice')}</Badge>}
                </div>
                <span className="text-xs text-gray-500 dark:text-gray-400">{t('lastUsed', { date: fmt(d.last_seen_at) })}</span>
              </div>
              <Button variant="outline" size="sm" disabled={releasingId !== null} onClick={() => release(d)} aria-label={t('release')}>
                {releasingId === d.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                <span className="ms-1">{t('release')}</span>
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-gray-500 dark:text-gray-400">{t('noDevices')}</p>
      )}

      <Button onClick={onRetry} className="gap-1"><RefreshCw size={14} /> {t('tryAgain')}</Button>
    </div>
  )
}
