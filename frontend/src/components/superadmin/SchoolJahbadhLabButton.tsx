'use client'

import * as React from 'react'
import { useTranslations } from 'next-intl'
import { FlaskConical, Loader2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { getLabSchoolAccess, setLabSchoolAccess } from '@/lib/jahbadh-lab'

interface Props {
  schoolId: string
  schoolName: string
}

/**
 * Super admin: Jahbadh Lab is in its testing phase. Switching a school on lets its users (admin,
 * teacher, student, parent, and its campuses) open the lab; everyone else only sees a notice.
 */
export function SchoolJahbadhLabButton({ schoolId, schoolName }: Props) {
  const t = useTranslations('jahbadhLabAccess')
  const [open, setOpen] = React.useState(false)
  const [loading, setLoading] = React.useState(false)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [enabled, setEnabled] = React.useState(false)

  const load = React.useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    const res = await getLabSchoolAccess(schoolId)
    setLoading(false)
    if (!res.ok) { setLoadError(res.error || t('loadFailed')); return }
    setEnabled(res.enabled)
  }, [schoolId, t])

  React.useEffect(() => {
    if (open) void load()
  }, [open, load])

  const toggle = async (next: boolean) => {
    setSaving(true)
    const res = await setLabSchoolAccess(schoolId, next)
    setSaving(false)
    if (res.ok) {
      setEnabled(next)
      toast.success(next ? t('enabledToast') : t('disabledToast'))
    } else toast.error(res.code === 'not_migrated' ? t('notMigrated') : res.error || t('saveFailed'))
  }

  return (
    <>
      <Button size="sm" className="w-full gradient-blue text-white hover:shadow-md transition-all border-0 h-8" onClick={() => setOpen(true)}>
        <FlaskConical className="h-3.5 w-3.5 me-1.5" />
        {t('button')}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('dialogTitle', { school: schoolName })}</DialogTitle>
            <DialogDescription>{t('dialogDescription')}</DialogDescription>
          </DialogHeader>
          {loading ? (
            <div className="flex justify-center py-6"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : loadError ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <p className="text-sm text-red-500">{loadError}</p>
              <Button variant="outline" size="sm" onClick={load}><RefreshCw className="h-3.5 w-3.5 me-1.5" /> {t('tryAgain')}</Button>
            </div>
          ) : (
            <label className="flex items-center justify-between gap-4 rounded-lg border p-4">
              <span className="text-sm font-medium">{t('switchLabel')}</span>
              <Switch checked={enabled} disabled={saving} onCheckedChange={toggle} aria-label={t('switchLabel')} />
            </label>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
