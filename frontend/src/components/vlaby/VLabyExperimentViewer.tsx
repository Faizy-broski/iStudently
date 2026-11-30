'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { ArrowLeft, FlaskConical, Loader2, AlertCircle, Maximize2, Minimize2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  getVLabyExperiment,
  VLABY_DEVICE_ID_REQUIRED,
  VLABY_DEVICE_LIMIT,
  type VLabyDeviceLimitData,
  type VLabyExperimentDetail,
} from '@/lib/api/vlaby'
import VLabyDeviceLimit from './VLabyDeviceLimit'

interface VLabyExperimentViewerProps {
  experimentId: string | number
  backPath: string
}

export default function VLabyExperimentViewer({
  experimentId,
  backPath,
}: VLabyExperimentViewerProps) {
  const t = useTranslations('teacherPages.virtualLabsDetail')
  const router = useRouter()
  const [experiment, setExperiment] = useState<VLabyExperimentDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [noAccount, setNoAccount] = useState(false)
  const [tokenExpired, setTokenExpired] = useState(false)
  const [deviceLimit, setDeviceLimit] = useState<{ data: VLabyDeviceLimitData | null; message: string | null } | null>(null)
  const [deviceIdMissing, setDeviceIdMissing] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const res = await getVLabyExperiment(experimentId)
      if (cancelled) return
      setLoading(false)
      setDeviceLimit(null)
      setDeviceIdMissing(false)
      if (!res.success) {
        const code = (res as any).code
        if (code === VLABY_DEVICE_LIMIT) {
          setDeviceLimit({ data: (res.data as VLabyDeviceLimitData | undefined) ?? null, message: res.error ?? null })
        } else if (code === VLABY_DEVICE_ID_REQUIRED) setDeviceIdMissing(true)
        else if (code === 'VLABY_TOKEN_REQUIRED') setNoAccount(true)
        else if (code === 'VLABY_TOKEN_EXPIRED') setTokenExpired(true)
        else setError(res.error || t('failedToLoadExperiment'))
        return
      }
      setExperiment(res.data?.experiment ?? null)
    }
    load()
    return () => { cancelled = true }
  }, [experimentId, attempt])

  const retry = useCallback(() => {
    setLoading(true)
    setError(null)
    setAttempt((n) => n + 1)
  }, [])

  // Track fullscreen state changes (e.g. user presses Esc)
  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  const toggleFullscreen = useCallback(async () => {
    if (!containerRef.current) return
    if (!document.fullscreenElement) {
      await containerRef.current.requestFullscreen()
    } else {
      await document.exitFullscreen()
    }
  }, [])

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[30vh] gap-2 text-gray-500">
        <Loader2 size={20} className="animate-spin" />
        {t('loadingExperiment')}
      </div>
    )
  }

  if (deviceLimit) {
    return (
      <VLabyDeviceLimit
        data={deviceLimit.data}
        message={deviceLimit.message}
        onRetry={retry}
        onBack={() => router.push(backPath)}
      />
    )
  }

  if (deviceIdMissing) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[30vh] gap-4 text-center px-4">
        <AlertCircle size={40} className="text-amber-400" />
        <div>
          <p className="font-semibold text-gray-800 dark:text-gray-100 mb-1">{t('deviceIdRequired')}</p>
          <p className="text-sm text-gray-500 dark:text-gray-400 max-w-sm">{t('deviceIdRequiredHint')}</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => window.location.reload()}>{t('reloadPage')}</Button>
          <Button variant="outline" onClick={() => router.push(backPath)}>
            <ArrowLeft size={14} className="mr-1 rtl:rotate-180 rtl:ml-1 rtl:mr-0" /> {t('backToExperiments')}
          </Button>
        </div>
      </div>
    )
  }

  if (noAccount) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[30vh] gap-4 text-center px-4">
        <AlertCircle size={40} className="text-amber-400" />
        <div>
          <p className="font-semibold text-gray-800 dark:text-gray-100 mb-1">{t('noAccountConnected')}</p>
          <p className="text-sm text-gray-500 dark:text-gray-400 max-w-sm">
            {t('askAdminToConnect')}
          </p>
        </div>
        <Button variant="outline" onClick={() => router.push(backPath)}>
          <ArrowLeft size={14} className="mr-1 rtl:rotate-180 rtl:ml-1 rtl:mr-0" /> {t('backToExperiments')}
        </Button>
      </div>
    )
  }

  if (tokenExpired) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[30vh] gap-4 text-center px-4">
        <AlertCircle size={40} className="text-orange-400" />
        <div>
          <p className="font-semibold text-gray-800 dark:text-gray-100 mb-1">{t('sessionExpired')}</p>
          <p className="text-sm text-gray-500 dark:text-gray-400 max-w-sm">
            {t('askAdminToReconnect')}
          </p>
        </div>
        <Button variant="outline" onClick={() => router.push(backPath)}>
          <ArrowLeft size={14} className="mr-1 rtl:rotate-180 rtl:ml-1 rtl:mr-0" /> {t('backToExperiments')}
        </Button>
      </div>
    )
  }

  if (error || !experiment) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[30vh] gap-4">
        <p className="text-red-500">{error || t('experimentNotFound')}</p>
        <Button variant="outline" onClick={() => router.push(backPath)}>
          <ArrowLeft size={14} className="mr-1 rtl:rotate-180 rtl:ml-1 rtl:mr-0" /> {t('backToExperiments')}
        </Button>
      </div>
    )
  }

  const hasIframe = Boolean(experiment.file)

  return (
    <div className="flex flex-col gap-4">
      {/* Top bar */}
      <div className="flex items-center gap-3 flex-wrap">
        <Button variant="ghost" size="sm" onClick={() => router.push(backPath)} className="gap-1 text-gray-500 dark:text-gray-400">
          <ArrowLeft size={14} className="rtl:rotate-180" /> {t('back')}
        </Button>
        <div className="flex items-center gap-2 font-semibold text-gray-800 dark:text-gray-100 text-base">
          <FlaskConical size={18} className="text-indigo-600 dark:text-indigo-400" />
          {experiment.title}
        </div>
      </div>

      {/* Meta row */}
      <div className="flex items-center gap-2 flex-wrap text-sm text-gray-500 dark:text-gray-400">
        <Badge variant="secondary">{experiment.subject_name}</Badge>
        {experiment.points > 0 && <Badge variant="outline">{t('pointsAbbrev', { points: experiment.points })}</Badge>}
        <span>·</span>
        <span>{experiment.level_name} — {experiment.level_class_name} — {experiment.semester_name}</span>
        {hasIframe && (
          <button
            onClick={toggleFullscreen}
            className="ml-auto flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline text-xs"
            title={isFullscreen ? t('exitFullscreen') : t('fullscreen')}
          >
            {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            {isFullscreen ? t('exitFullscreen') : t('fullscreen')}
          </button>
        )}
      </div>

      {/* Iframe */}
      {hasIframe ? (
        <div
          ref={containerRef}
          className="rounded-xl overflow-hidden border dark:border-gray-800 shadow-sm bg-white dark:bg-gray-900"
          style={{ height: isFullscreen ? '100vh' : 'calc(100vh - 260px)', minHeight: 480 }}
        >
          <iframe
            src={experiment.file}
            title={experiment.title}
            className="w-full h-full"
            sandbox="allow-scripts allow-same-origin allow-forms allow-modals"
            allow="fullscreen"
            loading="lazy"
          />
        </div>
      ) : (
        <div className="flex items-center justify-center h-64 border dark:border-gray-800 rounded-xl bg-gray-50 dark:bg-gray-900 text-gray-400">
          {t('noInteractiveFile')}
        </div>
      )}

      {/* Description */}
      {experiment.description && (
        <div
          className="prose prose-sm max-w-none text-gray-600 dark:text-gray-300 border dark:border-gray-800 rounded-xl p-4 bg-white dark:bg-gray-900"
          dangerouslySetInnerHTML={{ __html: experiment.description }}
        />
      )}
    </div>
  )
}
