'use client'

import * as React from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { FlaskConical, Loader2, RefreshCw, Save, Trash2, UserX } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  getLabDeviceLimit, getLabSchoolAccess, getLabSchoolDevices, removeLabSchoolDevice, resetLabUserDevices,
  setLabDeviceLimit, setLabSchoolAccess, type LabSchoolDevice,
} from '@/lib/jahbadh-lab'

interface Props {
  schoolId: string
  schoolName: string
}

interface UserGroup {
  profileId: string
  name: string
  role: string | null
  devices: LabSchoolDevice[]
}

const MAX_LIMIT = 20

/**
 * Super admin: Jahbadh Lab for one school.
 *  - testing access: switch the school on (its admins, teachers, students, parents and campuses may
 *    open the lab; other schools only see a notice)
 *  - device limit: how many devices one user may open experiments on (blank = unlimited), with the
 *    registered devices and remove / reset actions
 */
export function SchoolJahbadhLabButton({ schoolId, schoolName }: Props) {
  const t = useTranslations('jahbadhLabAccess')
  const locale = useLocale()
  const [open, setOpen] = React.useState(false)
  const [loading, setLoading] = React.useState(false)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [savingAccess, setSavingAccess] = React.useState(false)
  const [savingLimit, setSavingLimit] = React.useState(false)
  const [busyId, setBusyId] = React.useState<string | null>(null)
  const [enabled, setEnabled] = React.useState(false)
  const [limitText, setLimitText] = React.useState('')
  const [devices, setDevices] = React.useState<LabSchoolDevice[]>([])
  const [devicesReady, setDevicesReady] = React.useState(true)

  const load = React.useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    const [access, limit, list] = await Promise.all([getLabSchoolAccess(schoolId), getLabDeviceLimit(schoolId), getLabSchoolDevices(schoolId)])
    setLoading(false)
    if (!access.ok) { setLoadError(access.error || t('loadFailed')); return }
    setEnabled(access.enabled)
    // 503 not_migrated: the device SQL has not been run yet; the access switch still works
    setDevicesReady(limit.ok && list.ok)
    setLimitText(limit.ok && limit.data?.limit ? String(limit.data.limit) : '')
    setDevices(list.ok ? list.data ?? [] : [])
  }, [schoolId, t])

  React.useEffect(() => {
    if (open) void load()
  }, [open, load])

  const toggleAccess = async (next: boolean) => {
    setSavingAccess(true)
    const res = await setLabSchoolAccess(schoolId, next)
    setSavingAccess(false)
    if (res.ok) {
      setEnabled(next)
      toast.success(next ? t('enabledToast') : t('disabledToast'))
    } else toast.error(res.code === 'not_migrated' ? t('notMigrated') : res.error || t('saveFailed'))
  }

  const parsed = limitText.trim() === '' ? null : Number(limitText)
  const valid = parsed === null || (Number.isInteger(parsed) && parsed >= 1 && parsed <= MAX_LIMIT)

  const saveLimit = async () => {
    if (!valid) return
    setSavingLimit(true)
    const res = await setLabDeviceLimit(schoolId, parsed)
    setSavingLimit(false)
    if (res.ok) toast.success(t('limitSaved'))
    else toast.error(res.code === 'not_migrated' ? t('devicesNotMigrated') : res.error || t('saveFailed'))
  }

  const removeDevice = async (d: LabSchoolDevice) => {
    setBusyId(d.id)
    const res = await removeLabSchoolDevice(d.id)
    setBusyId(null)
    if (res.ok) {
      setDevices((prev) => prev.filter((x) => x.id !== d.id))
      toast.success(t('deviceRemoved'))
    } else toast.error(res.error || t('removeFailed'))
  }

  const resetUser = async (g: UserGroup) => {
    if (!window.confirm(t('resetConfirm', { name: g.name }))) return
    setBusyId(g.profileId)
    const res = await resetLabUserDevices(g.profileId, schoolId)
    setBusyId(null)
    if (res.ok) {
      setDevices((prev) => prev.filter((x) => x.profile_id !== g.profileId))
      toast.success(t('userReset'))
    } else toast.error(res.error || t('removeFailed'))
  }

  const groups = React.useMemo<UserGroup[]>(() => {
    const map = new Map<string, UserGroup>()
    for (const d of devices) {
      const g = map.get(d.profile_id) ?? { profileId: d.profile_id, name: d.user_name || d.profile_id, role: d.role, devices: [] }
      g.devices.push(d)
      map.set(d.profile_id, g)
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, locale))
  }, [devices, locale])

  const fmt = (iso: string) => {
    try { return new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) } catch { return iso }
  }

  return (
    <>
      <Button size="sm" className="w-full gradient-blue text-white hover:shadow-md transition-all border-0 h-8" onClick={() => setOpen(true)}>
        <FlaskConical className="h-3.5 w-3.5 me-1.5" />
        {t('button')}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('dialogTitle', { school: schoolName })}</DialogTitle>
            <DialogDescription>{t('dialogDescription')}</DialogDescription>
          </DialogHeader>

          {loading ? (
            <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : loadError ? (
            <div className="flex flex-col items-center gap-3 py-8 text-center">
              <p className="text-sm text-red-500">{loadError}</p>
              <Button variant="outline" size="sm" onClick={load}><RefreshCw className="h-3.5 w-3.5 me-1.5" /> {t('tryAgain')}</Button>
            </div>
          ) : (
            <div className="space-y-6">
              <label className="flex items-center justify-between gap-4 rounded-lg border p-4">
                <span className="text-sm font-medium">{t('switchLabel')}</span>
                <Switch checked={enabled} disabled={savingAccess} onCheckedChange={toggleAccess} aria-label={t('switchLabel')} />
              </label>

              {!devicesReady ? (
                <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">{t('devicesNotMigrated')}</p>
              ) : (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="lab-device-limit">{t('limitLabel')}</Label>
                    <div className="flex items-center gap-2">
                      <Input
                        id="lab-device-limit"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={MAX_LIMIT}
                        value={limitText}
                        onChange={(e) => setLimitText(e.target.value)}
                        placeholder={t('unlimited')}
                        className="max-w-[10rem]"
                      />
                      <Button onClick={saveLimit} disabled={savingLimit || !valid}>
                        {savingLimit ? <Loader2 className="h-4 w-4 me-1.5 animate-spin" /> : <Save className="h-4 w-4 me-1.5" />}
                        {t('save')}
                      </Button>
                    </div>
                    <p className={`text-xs ${valid ? 'text-muted-foreground' : 'text-red-500'}`}>
                      {valid ? t('limitHint', { max: MAX_LIMIT }) : t('limitInvalid', { max: MAX_LIMIT })}
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold">{t('registeredDevices', { count: devices.length })}</h3>
                      <Button variant="ghost" size="sm" onClick={load}><RefreshCw className="h-3.5 w-3.5 me-1.5" /> {t('refresh')}</Button>
                    </div>
                    {groups.length === 0 ? (
                      <p className="py-4 text-center text-sm text-muted-foreground">{t('noDevicesSchool')}</p>
                    ) : (
                      groups.map((g) => (
                        <div key={g.profileId} className="space-y-2 rounded-xl border p-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">{g.name}</p>
                              <p className="text-xs text-muted-foreground">{[g.role, t('deviceCount', { count: g.devices.length })].filter(Boolean).join(' · ')}</p>
                            </div>
                            <Button variant="outline" size="sm" disabled={busyId !== null} onClick={() => resetUser(g)}>
                              {busyId === g.profileId ? <Loader2 className="h-3.5 w-3.5 me-1.5 animate-spin" /> : <UserX className="h-3.5 w-3.5 me-1.5" />}
                              {t('resetUser')}
                            </Button>
                          </div>
                          <ul className="space-y-1.5">
                            {g.devices.map((d) => (
                              <li key={d.id} className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-2.5 py-1.5">
                                <div className="min-w-0">
                                  <p className="truncate text-sm">{d.label || d.platform || t('unknownDevice')}</p>
                                  <p className="text-xs text-muted-foreground">{t('lastUsed', { date: fmt(d.last_seen_at) })}</p>
                                </div>
                                <Button variant="ghost" size="sm" disabled={busyId !== null} onClick={() => removeDevice(d)} aria-label={t('removeDevice')}>
                                  {busyId === d.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                                </Button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
