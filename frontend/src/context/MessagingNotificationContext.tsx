'use client'

import * as React from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/context/AuthContext'
import { messagingApi } from '@/lib/api/messaging'
import { playMessageReceivedSound } from '@/lib/utils/notification-sound'

const UNREAD_POLL_INTERVAL_MS = 20000

interface MessagingNotificationContextType {
  unreadCount: number
  refresh: () => void
}

const MessagingNotificationContext = React.createContext<MessagingNotificationContextType | undefined>(undefined)

export function MessagingNotificationProvider({ children }: { children: React.ReactNode }) {
  const { profile } = useAuth()
  // Polling restarts only when the signed-in user changes (not on every profile object refresh).
  const profileId = profile?.id ?? null
  const [unreadCount, setUnreadCount] = React.useState(0)
  const lastUnreadCountRef = React.useRef<number | null>(null)

  const poll = React.useCallback(async () => {
    if (!profileId) return

    const res = await messagingApi.getUnreadCount()
    if (!res.success || !res.data) return

    const count = res.data.count
    setUnreadCount(count)

    if (lastUnreadCountRef.current !== null && count > lastUnreadCountRef.current) {
      playMessageReceivedSound()
      toast.info(count - lastUnreadCountRef.current === 1 ? 'New message received' : 'New messages received')
    }
    lastUnreadCountRef.current = count
  }, [profileId])

  React.useEffect(() => {
    if (!profileId) {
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
  }, [profileId, poll])

  const value = React.useMemo(() => ({ unreadCount, refresh: poll }), [unreadCount, poll])

  return (
    <MessagingNotificationContext.Provider value={value}>
      {children}
    </MessagingNotificationContext.Provider>
  )
}

export function useMessagingNotifications(): MessagingNotificationContextType {
  const context = React.useContext(MessagingNotificationContext)
  if (context === undefined) {
    throw new Error('useMessagingNotifications must be used within a MessagingNotificationProvider')
  }
  return context
}
