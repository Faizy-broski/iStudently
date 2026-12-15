'use client'

import * as React from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/context/AuthContext'
import { useSchoolSettings } from '@/context/SchoolSettingsContext'
import { grievancesApi } from '@/lib/api/grievances'

const UNREAD_POLL_INTERVAL_MS = 30000

interface GrievanceNotificationContextType {
  unreadCount: number
  refresh: () => void
}

const GrievanceNotificationContext = React.createContext<GrievanceNotificationContextType | undefined>(undefined)

export function GrievanceNotificationProvider({ children }: { children: React.ReactNode }) {
  const { profile } = useAuth()
  // Polling restarts only when the signed-in user changes (not on every profile object refresh).
  const profileId = profile?.id ?? null
  // Only schools with the complaints portal poll (the bell is shown on the same condition).
  const { isPluginActive } = useSchoolSettings()
  const portalOn = isPluginActive('grievance_portal')
  const [unreadCount, setUnreadCount] = React.useState(0)
  const lastUnreadCountRef = React.useRef<number | null>(null)

  const poll = React.useCallback(async () => {
    if (!profileId) return

    const res = await grievancesApi.getUnreadCount()
    if (!res.success || !res.data) return

    const count = res.data.count
    setUnreadCount(count)

    if (lastUnreadCountRef.current !== null && count > lastUnreadCountRef.current) {
      toast.info(count - lastUnreadCountRef.current === 1 ? 'A complaint was updated' : 'Complaints were updated')
    }
    lastUnreadCountRef.current = count
  }, [profileId])

  React.useEffect(() => {
    if (!profileId || !portalOn) {
      setUnreadCount(0)
      lastUnreadCountRef.current = null
      return
    }

    // Background tabs do not poll (several open tabs multiplied the requests); the tab polls
    // again as soon as it becomes visible.
    const tick = () => { if (document.visibilityState === 'visible') poll() }
    tick()
    const interval = setInterval(tick, UNREAD_POLL_INTERVAL_MS)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [profileId, portalOn, poll])

  const value = React.useMemo(() => ({ unreadCount, refresh: poll }), [unreadCount, poll])

  return (
    <GrievanceNotificationContext.Provider value={value}>
      {children}
    </GrievanceNotificationContext.Provider>
  )
}

export function useGrievanceNotifications(): GrievanceNotificationContextType {
  const context = React.useContext(GrievanceNotificationContext)
  if (context === undefined) {
    throw new Error('useGrievanceNotifications must be used within a GrievanceNotificationProvider')
  }
  return context
}
