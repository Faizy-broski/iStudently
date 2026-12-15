'use client'

import { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react'
import { User } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { Profile, AuthContextType } from '@/types'
import { API_URL } from '@/config/api'
import { forgetAuthToken } from '@/lib/auth/token-cache'

const AuthContext = createContext<AuthContextType | undefined>(undefined)

// Create supabase client once
const supabase = createClient()

// Refresh lock to prevent race conditions
let isRefreshing = false
let refreshPromise: Promise<boolean> | null = null

// Visibility change coordination - allows other modules to wait for session validation
let visibilityValidationPromise: Promise<boolean> | null = null
let visibilityValidationResolve: ((value: boolean) => void) | null = null
let visibilityValidationTimeout: NodeJS.Timeout | null = null

// Track the last time we validated the session (to avoid unnecessary waits)
let lastValidationTime = 0
const VALIDATION_COOLDOWN = 1000 // Don't re-validate within 1 second

/**
 * Wait for any ongoing session validation to complete
 * Called by data fetching before making requests after tab becomes visible
 * Has a timeout to prevent infinite hangs
 * Returns true if session is valid (or timeout occurred), false if invalid
 */
export async function waitForSessionValidation(): Promise<boolean> {
  // If validation just completed recently, don't wait
  if (Date.now() - lastValidationTime < VALIDATION_COOLDOWN) {
    return true
  }

  // If a visibility validation is in progress, wait for it (with timeout)
  if (visibilityValidationPromise) {
    // Add a 5 second timeout to prevent infinite hangs
    const timeoutPromise = new Promise<boolean>((resolve) => {
      setTimeout(() => {
        console.warn('⚠️ Session validation wait timed out after 5s')
        resolve(true) // Assume valid and proceed
      }, 5000)
    })

    return Promise.race([visibilityValidationPromise, timeoutPromise])
  }

  // If a refresh is in progress, wait for it (with timeout)
  if (isRefreshing && refreshPromise) {
    const timeoutPromise = new Promise<boolean>((resolve) => {
      setTimeout(() => {
        console.warn('⚠️ Token refresh wait timed out after 5s')
        resolve(true) // Assume valid and proceed
      }, 5000)
    })

    return Promise.race([refreshPromise, timeoutPromise])
  }

  // No validation in progress - session should be ready
  return true
}

/**
 * Start a visibility validation cycle
 * Called when tab becomes visible to signal that validation is starting
 */
function startVisibilityValidation(): void {
  // Clear any existing timeout that might resolve an old promise
  if (visibilityValidationTimeout) {
    clearTimeout(visibilityValidationTimeout)
    visibilityValidationTimeout = null
  }

  if (!visibilityValidationPromise) {
    visibilityValidationPromise = new Promise((resolve) => {
      visibilityValidationResolve = resolve
    })

    // Safety: Auto-resolve after 10 seconds to prevent infinite hangs
    visibilityValidationTimeout = setTimeout(() => {
      console.warn('⚠️ Visibility validation auto-resolved after 10s timeout')
      completeVisibilityValidation(true)
    }, 10000)
  }
}

/**
 * Complete a visibility validation cycle
 * Called when session validation is done
 */
function completeVisibilityValidation(isValid: boolean): void {
  // Clear the safety timeout
  if (visibilityValidationTimeout) {
    clearTimeout(visibilityValidationTimeout)
    visibilityValidationTimeout = null
  }

  if (visibilityValidationResolve) {
    visibilityValidationResolve(isValid)
    visibilityValidationResolve = null
    visibilityValidationPromise = null
    lastValidationTime = Date.now()
  }
}

// Session expiry lock to prevent multiple simultaneous redirects
let isHandlingExpiry = false
let expiryHandledAt = 0
const EXPIRY_LOCK_DURATION = 5000 // Prevent multiple expiry handlers within 5s

// Profile cache to avoid redundant fetches across pages
let profileCache: { profile: Profile | null, userId: string, timestamp: number } | null = null
const PROFILE_CACHE_TTL = 10 * 1000 // 10 seconds - short TTL to prevent stale role data causing loops
const SESSION_CHECK_INTERVAL = 2 * 60 * 1000 // Check every 2 minutes (balanced between responsiveness and efficiency)
const REFRESH_THRESHOLD = 10 * 60 * 1000 // Refresh 10 min before expiry

/**
 * Check if user is on an authentication page
 * Used to prevent redirect loops and unnecessary session validation
 */
function isOnAuthPage(): boolean {
  if (typeof window === 'undefined') return false
  const { pathname } = window.location
  // /auth/* — login/register pages
  // /p/*    — public school portal pages
  // /signup/* — public invite signup pages (no session required)
  return (
    pathname.startsWith('/auth/') ||
    pathname.startsWith('/p/') ||
    pathname.startsWith('/signup/')
  )
}

/**
 * Centralized session expiry handler
 * Prevents multiple API calls from triggering simultaneous redirects
 */
export async function handleSessionExpiry() {
  // A 401 means the copied token must not be reused: the next call reads the session again.
  forgetAuthToken()
  // Skip if already on auth pages (prevents redirect loop)
  if (isOnAuthPage()) return

  const now = Date.now()

  // If we already handled expiry in the last 5 seconds, skip
  if (isHandlingExpiry || (now - expiryHandledAt < EXPIRY_LOCK_DURATION)) {
    return
  }

  isHandlingExpiry = true
  expiryHandledAt = now

  try {
    // A single 401 can be caused by a transient backend hiccup or a request
    // racing the auth bootstrap right after a page load/refresh — verify the
    // session is actually gone before signing the user out.
    try {
      const { data: { session: currentSession } } = await supabase.auth.getSession()
      if (currentSession) {
        const { data, error: refreshError } = await supabase.auth.refreshSession()
        if (!refreshError && data.session) {
          // Session is still valid — the 401 was transient, don't log out
          isHandlingExpiry = false
          return
        }
      }
    } catch {
      // Fall through to sign-out below if the verification itself fails
    }

    // Clear all caches and reset ALL module-level state
    profileCache = null
    isRefreshing = false
    refreshPromise = null
    lastValidationTime = 0

    // Clear any pending visibility validation to prevent hangs
    if (visibilityValidationTimeout) {
      clearTimeout(visibilityValidationTimeout)
      visibilityValidationTimeout = null
    }
    if (visibilityValidationResolve) {
      visibilityValidationResolve(false) // Signal invalid session
      visibilityValidationResolve = null
      visibilityValidationPromise = null
    }

    // Sign out from Supabase (local only — does not revoke other devices' sessions)
    await supabase.auth.signOut({ scope: 'local' })

    // Redirect to login with session expired message
    if (typeof window !== 'undefined') {
      window.location.href = '/auth/login?error=session_expired'
    }
  } finally {
    // Reset lock after 5 seconds
    setTimeout(() => {
      isHandlingExpiry = false
    }, EXPIRY_LOCK_DURATION)
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  // Track when profile fetch failed due to network/server issues (not because profile doesn't exist)
  // When true, RoleGuard should NOT redirect - we're retrying
  const [profileFetchPending, setProfileFetchPending] = useState(false)
  // True when the user's profile has force_password_change = true
  const [mustChangePassword, setMustChangePassword] = useState(false)
  // 2FA interstitial states
  const [mustCompleteTwoFA, setMustCompleteTwoFA] = useState(false)
  const [twoFASetupRequired, setTwoFASetupRequired] = useState(false)
  // Store raw access token to use for API calls
  const [accessToken, setAccessToken] = useState<string | null>(null)

  // Use ref for interval to avoid state updates and allow cleanup
  const sessionIntervalRef = useRef<NodeJS.Timeout | null>(null)
  const visibilityHandlerRef = useRef<(() => void) | null>(null)
  const loadingCircuitBreakerRef = useRef<NodeJS.Timeout | null>(null)
  const visibilityDebounceRef = useRef<NodeJS.Timeout | null>(null)
  const userSetAtRef = useRef<number>(0) // Track when user was set for circuit breaker

  // Loading timeout configuration - reduced for faster recovery
  const AUTH_INIT_TIMEOUT = 10000 // 10 seconds - faster failure detection
  const PROFILE_FETCH_TIMEOUT = 8000 // 8 seconds to fetch profile
  const MAX_RETRIES = 2 // Reduced retries for faster recovery
  const LOADING_CIRCUIT_BREAKER_MS = 12000 // Force loading=false if user exists but loading stuck for 12s

  /**
   * Silent retry for auth initialization
   * Instead of showing error UI, retry silently or redirect if truly failed
   */
  const handleAuthTimeout = async (retryCount: number) => {
    if (retryCount < MAX_RETRIES) {
      // Silent retry - don't show any error to user
      return false // Signal to retry
    }

    // After max retries, silently redirect to login without showing error
    profileCache = null

    // Only redirect if not already on login page
    if (typeof window !== 'undefined' && !window.location.pathname.includes('/auth/')) {
      window.location.href = '/auth/login?error=connection_timeout'
    }
    return true // Signal to stop
  }

  /**
   * Recovery function to clear stuck loading states
   * Called when user manually wants to retry
   */
  const recoverFromError = async () => {
    setLoading(false)
    setUser(null)
    setProfile(null)
    setAccessToken(null)
    profileCache = null

    // Clear SWR cache
    try {
      const { clearAllSWRCache } = await import('@/lib/swr-config')
      await clearAllSWRCache()
    } catch {
      // Ignore if not available
    }

    // Sign out and redirect to login
    await supabase.auth.signOut({ scope: 'local' })
    if (typeof window !== 'undefined') {
      window.location.href = '/auth/login?error=session_recovery'
    }
  }

  // Validate and refresh session periodically with race condition prevention
  const validateSession = useCallback(async (): Promise<boolean> => {
    // Skip validation if on auth pages or no user (prevents redirect loop and wasted calls)
    if (isOnAuthPage()) return false

    // If already refreshing, wait for that operation to complete
    if (isRefreshing && refreshPromise) {
      return refreshPromise
    }

    try {
      const { data: { session }, error } = await supabase.auth.getSession()

      if (error || !session) {
        // Session is invalid - only handle if we were previously authenticated
        setUser(null)
        setProfile(null)
        setAccessToken(null)
        // Don't redirect if on auth pages
        if (!isOnAuthPage()) {
          await handleSessionExpiry()
        }
        return false
      }

      // CRITICAL: Use server-provided expires_at (already in seconds since epoch)
      // This prevents clock drift issues between client and server
      const expiresAt = session.expires_at ? session.expires_at * 1000 : 0
      const now = Date.now()

      // OPTIMIZED: Refresh 10 minutes before expiry instead of 5
      if (expiresAt - now < REFRESH_THRESHOLD && expiresAt > now) {
        // Prevent multiple simultaneous refresh attempts
        if (isRefreshing) {
          return refreshPromise || Promise.resolve(true)
        }

        isRefreshing = true

        // Store the refresh promise so other calls can wait for it
        refreshPromise = (async () => {
          try {
            const { data, error: refreshError } = await supabase.auth.refreshSession()

            if (refreshError) {
              console.error('❌ Failed to refresh session:', refreshError)
              setUser(null)
              setProfile(null)
              setAccessToken(null)
              await handleSessionExpiry()
              return false
            }

            if (data.session) {
              setUser(data.session.user)
              setAccessToken(data.session.access_token)
              if (data.session.user) {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                (data.session.user as any).access_token = data.session.access_token
              }
              return true
            }
            return false
          } finally {
            isRefreshing = false
            refreshPromise = null
          }
        })()

        return refreshPromise
      }

      // Check if token has already expired
      if (expiresAt <= now) {
        isRefreshing = true

        refreshPromise = (async () => {
          try {
            const { data, error: refreshError } = await supabase.auth.refreshSession()

            if (refreshError || !data.session) {
              console.error('❌ Cannot refresh expired session, logging out')
              await supabase.auth.signOut({ scope: 'local' })
              setUser(null)
              setProfile(null)
              setAccessToken(null)
              profileCache = null

              // Only redirect if not on auth pages
              if (!isOnAuthPage()) {
                window.location.href = '/auth/login?error=session_expired'
              }
              return false
            }

            setUser(data.session.user)
            setAccessToken(data.session.access_token)
            if (data.session.user) {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              (data.session.user as any).access_token = data.session.access_token
            }
            return true
          } finally {
            isRefreshing = false
            refreshPromise = null
          }
        })()

        return refreshPromise
      }

      return true
    } catch (error) {
      console.error('❌ Session validation error:', error)
      isRefreshing = false
      refreshPromise = null
      return false
    }
  }, [])

  useEffect(() => {
    // Track retry count for timeout handling
    let retryCount = 0
    let loadingTimeoutId: NodeJS.Timeout | null = null
    let isInitialized = false
    let isMounted = true

    const setLoadingWithTimeout = () => {
      loadingTimeoutId = setTimeout(async () => {
        if (!isInitialized && loading && isMounted) {
          const shouldStop = await handleAuthTimeout(retryCount)
          if (!shouldStop && isMounted) {
            retryCount++
            // Retry with exponential backoff
            const backoffDelay = Math.min(1000 * Math.pow(2, retryCount), 5000)
            setTimeout(() => {
              if (isMounted && !isInitialized) {
                getUser()
                setLoadingWithTimeout()
              }
            }, backoffDelay)
          }
        }
      }, AUTH_INIT_TIMEOUT)
    }

    const clearLoadingTimeout = () => {
      if (loadingTimeoutId) {
        clearTimeout(loadingTimeoutId)
        loadingTimeoutId = null
      }
      isInitialized = true
    }

    // Proactively check 2FA status before unlocking the UI (before setLoading(false)).
    // This prevents any dashboard from rendering when 2FA is required.
    const checkTwoFABeforeUnlock = async (token: string): Promise<void> => {
      if (!token || isOnAuthPage()) return
      try {
        const res = await fetch(`${API_URL}/two-fa/status`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (!res.ok) return
        const body = await res.json()
        if (!body.success || !body.data) return
        const { required, enabled, skip_until, session_verified } = body.data
        if (!required) return
        const inGrace = skip_until && new Date(skip_until) > new Date()
        if (inGrace) return
        if (!enabled) {
          setTwoFASetupRequired(true)
        } else if (!session_verified) {
          setMustCompleteTwoFA(true)
        }
      } catch {
        // fail open — never block login on 2FA check errors
      }
    }

    // Campus-fixed accounts (staff/teacher/librarian): resolve campus/staff ids from the backend
    // when the direct `staff` table read above returned nothing (blocked by RLS or missing row).
    const fillCampusFromApi = async (p: any, token: string | undefined) => {
      if (!token || (p.campus_id && p.school)) return
      try {
        const res = await fetch(`${API_URL}/auth/me/context`, { headers: { Authorization: `Bearer ${token}` } })
        if (!res.ok) return
        const json = await res.json()
        if (json?.success && json.data) {
          if (json.data.campus_id && !p.campus_id) p.campus_id = json.data.campus_id
          if (json.data.staff_id && !p.staff_id) p.staff_id = json.data.staff_id
          // Sidebar name/logo: used only if the direct `schools` read below fails
          if (json.data.school && !p.school) p.school = json.data.school
        }
      } catch {
        // best effort — the account's own school_id remains the fallback
      }
    }

    const fetchSchoolBranding = async (schoolId: string) => {
      try {
        // The school row and its appearance settings are independent: read them together.
        const [{ data: schoolData }, { data: appearance }] = await Promise.all([
          supabase
            .from('schools')
            .select('id, name, parent_school_id, logo_url')
            .eq('id', schoolId)
            .single(),
          supabase
            .from('school_settings')
            .select('logo_shape, logo_border_width, logo_border_color')
            .eq('school_id', schoolId)
            .is('campus_id', null)
            .maybeSingle(),
        ])

        if (!schoolData) return null

        if (appearance) {
          (schoolData as any).logo_shape = appearance.logo_shape
          (schoolData as any).logo_border_width = appearance.logo_border_width
          (schoolData as any).logo_border_color = appearance.logo_border_color
        }

        // If campus has no logo, inherit from parent network school (logo and appearance together)
        if (!schoolData.logo_url && schoolData.parent_school_id) {
          const [{ data: parentSchool }, parentAppearanceRes] = await Promise.all([
            supabase
              .from('schools')
              .select('logo_url')
              .eq('id', schoolData.parent_school_id)
              .single(),
            appearance
              ? Promise.resolve({ data: null as { logo_shape: unknown; logo_border_width: unknown; logo_border_color: unknown } | null })
              : supabase
                  .from('school_settings')
                  .select('logo_shape, logo_border_width, logo_border_color')
                  .eq('school_id', schoolData.parent_school_id)
                  .is('campus_id', null)
                  .maybeSingle(),
          ])

          if (parentSchool?.logo_url) {
            schoolData.logo_url = parentSchool.logo_url
          }
          const parentAppearance = parentAppearanceRes.data
          if (!appearance && parentAppearance) {
            (schoolData as any).logo_shape = parentAppearance.logo_shape
            (schoolData as any).logo_border_width = parentAppearance.logo_border_width
            (schoolData as any).logo_border_color = parentAppearance.logo_border_color
          }
        }

        return schoolData
      } catch (err) {
        console.error('Error fetching school branding:', err)
        return null
      }
    }

    const getUser = async () => {
      try {
        // First try to get the session
        const { data: { session }, error: sessionError } = await supabase.auth.getSession()

        // Store access token if present
        setAccessToken(session?.access_token ?? null)
        // Attach to user object if available for backward compatibility
        if (session?.access_token && session?.user) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (session.user as any).access_token = session.access_token
        }

        // If there's a session error related to refresh token, handle gracefully
        if (sessionError) {
          const isRefreshTokenError =
            sessionError.message.includes('refresh_token_not_found') ||
            sessionError.message.includes('Invalid Refresh Token')

          if (isRefreshTokenError) {
            await supabase.auth.signOut({ scope: 'local' })
            if (isMounted) {
              setUser(null)
              setProfile(null)
              setLoading(false)
              clearLoadingTimeout()
            }
            return
          }
        }

        // Get user from session
        const { data: { user }, error } = await supabase.auth.getUser()

        // If there's an auth error (like invalid refresh token), clear the session
        if (error) {
          console.warn('⚠️ Auth error during initialization:', error.message)
          await supabase.auth.signOut({ scope: 'local' })
          if (isMounted) {
            setUser(null)
            setProfile(null)
            setLoading(false)
            clearLoadingTimeout()
          }
          return
        }

        // If no user, set loading to false immediately
        if (!user) {
          if (isMounted) {
            setUser(null)
            setProfile(null)
            setLoading(false)
            clearLoadingTimeout()
          }
          return
        }

        // Attach access token to the user object for components using user.access_token
        if (session?.access_token) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (user as any).access_token = session.access_token
        }

        // CRITICAL: Set user but keep loading=true until profile is ready
        // This prevents RoleGuard from seeing null profile and redirecting
        if (isMounted) {
          setUser(user)
        }

        // The 2FA status only needs the token: start it now, alongside the profile reads, and still
        // wait for it before the UI unlocks (it was the last step of the chain, one after another).
        const twoFACheck = checkTwoFABeforeUnlock(session?.access_token ?? '')

        // User is authenticated, fetch profile

        // Check profile cache first to avoid redundant fetches
        const now = Date.now()
        if (profileCache &&
          profileCache.userId === user.id &&
          profileCache.profile?.school?.logo_url &&
          now - profileCache.timestamp < PROFILE_CACHE_TTL) {

          if (isMounted) {
            setProfile(profileCache.profile)
            setProfileFetchPending(false) // Profile loaded from cache, clear pending flag
            await twoFACheck
            setLoading(false) // Profile from cache, loading complete
            clearLoadingTimeout()
          }
        } else {
          // Fetch profile from database
          // NOTE: intentionally NOT embedding `school:schools(...)` here — that embed
          // depends on PostgREST's FK relationship cache and can 400 independently of
          // whether the session/profile is actually valid. A 400 here must never be
          // treated as "no profile" (which used to sign the user out on every refresh).
          // School info is fetched separately below instead.
          const { data: profile, error: profileError } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .single()

          // Only "no row found" means the profile genuinely doesn't exist.
          // Any other error (network hiccup, schema/relationship error, etc.) is
          // transient and must not destroy an otherwise valid session.
          const isMissingRow = profileError?.code === 'PGRST116' || (!profileError && !profile)

          if (profileError && !isMissingRow) {
            console.warn('⚠️ Profile fetch failed with a transient error, will retry on next auth event:', profileError)
            if (isMounted) {
              setProfileFetchPending(true)
              setLoading(false)
              clearLoadingTimeout()
            }
            return
          }

          if (isMissingRow) {
            console.warn('⚠️ Profile fetch failed, retrying once...')

            // Retry once after a short delay (could be temporary network issue)
            await new Promise(resolve => setTimeout(resolve, 500))
            const { data: retryProfile, error: retryError } = await supabase
              .from('profiles')
              .select('*')
              .eq('id', user.id)
              .single()

            const retryIsMissingRow = retryError?.code === 'PGRST116' || (!retryError && !retryProfile)

            if (retryError && !retryIsMissingRow) {
              // Transient error on retry too — don't sign out, just mark pending
              console.warn('⚠️ Profile fetch retry failed with a transient error, will retry on next auth event:', retryError)
              if (isMounted) {
                setProfileFetchPending(true)
                setLoading(false)
                clearLoadingTimeout()
              }
              return
            }

            if (retryIsMissingRow) {
              // Still no profile - sign out silently and redirect to login
              // Don't show scary error - just let user log in again
              console.warn('⚠️ Profile not found after retry - signing out silently')
              await supabase.auth.signOut({ scope: 'local' })
              if (isMounted) {
                setUser(null)
                setProfile(null)
                profileCache = null
                setLoading(false)
                clearLoadingTimeout()
              }

              // Redirect to login without scary error message
              if (typeof window !== 'undefined') {
                window.location.replace('/auth/login')
              }
              return
            }

            // Retry succeeded - use the profile
            if (isMounted && retryProfile) {
              // Continue with the retry profile
              // For teachers, staff, and librarians, fetch their staff_id and campus_id (school_id in staff table IS the campus)
              if (retryProfile.role === 'teacher' || retryProfile.role === 'staff' || retryProfile.role === 'librarian') {
                const { data: staffData } = await supabase
                  .from('staff')
                  .select('id, school_id')
                  .eq('profile_id', retryProfile.id)
                  .single()

                if (staffData) {
                  retryProfile.staff_id = staffData.id
                  retryProfile.campus_id = staffData.school_id || null
                }
                await fillCampusFromApi(retryProfile, session?.access_token)
              }

              if (retryProfile.school_id) {
                const schoolData = await fetchSchoolBranding(retryProfile.school_id)
                if (schoolData) retryProfile.school = schoolData
              }

              // Cache and set the profile
              profileCache = {
                profile: retryProfile,
                timestamp: Date.now(),
                userId: user.id
              }
              setProfile(retryProfile)
              await twoFACheck
              setLoading(false)
              clearLoadingTimeout()
            }
            return
          } else if (profile) {
            // The school branding only needs profile.school_id: start it with the role lookups below
            // (it ran after them). A student with no school_id on the profile still waits for it.
            const brandingEarly = profile.school_id ? fetchSchoolBranding(profile.school_id) : null
            // For teachers, staff, and librarians, fetch their staff_id and campus_id (school_id in staff table IS the campus)
            if (profile.role === 'teacher' || profile.role === 'staff' || profile.role === 'librarian') {
              const { data: staffData } = await supabase
                .from('staff')
                .select('id, school_id')
                .eq('profile_id', profile.id)
                .single()

              if (staffData) {
                profile.staff_id = staffData.id
                // In staff table, school_id references the campus (which is stored in schools table)
                profile.campus_id = staffData.school_id || null
              }
              await fillCampusFromApi(profile, session?.access_token)
            }

            // For students, fetch their student_id, school_id, and campus_id from section
            if (profile.role === 'student') {
              const { data: studentData } = await supabase
                .from('students')
                .select('id, school_id, section_id, section:sections(campus_id)')
                .eq('profile_id', profile.id)
                .single()

              if (studentData) {
                profile.student_id = studentData.id
                profile.section_id = studentData.section_id
                // Ensure school_id is set even if missing from base profile
                if (!profile.school_id && studentData.school_id) {
                  profile.school_id = studentData.school_id
                }
                // @ts-expect-error - section data structure from Supabase query
                profile.campus_id = studentData.section?.campus_id || null
              }
            }

            // For parents, they belong to the main school, not a specific campus
            // They can access content from multiple campuses via student selection
            if (profile.role === 'parent') {
              // Parents use their main school_id as campus_id for basic access
              // The actual campus filtering happens via selected student in ParentDashboardContext
              profile.campus_id = profile.school_id

                // Adding custom property for parents
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                ; (profile as any).campus_ids = [profile.school_id] // Main school only
            }

            if (profile.school_id) {
              const schoolData = await (brandingEarly ?? fetchSchoolBranding(profile.school_id))
              if (schoolData) profile.school = schoolData
            }

            if (isMounted) {
              setProfile(profile)
              setProfileFetchPending(false) // Clear pending state on success
              // Cache the profile with timestamp
              profileCache = { profile, userId: user.id, timestamp: now }

              // CRITICAL: Only set loading false after profile is loaded (and 2FA checked)
              await twoFACheck
              setLoading(false)
              clearLoadingTimeout()
            }
          }
        }
      } catch (error) {
        console.error('❌ Error fetching user:', error)
        // Clear any invalid session
        await supabase.auth.signOut({ scope: 'local' })
        if (isMounted) {
          setUser(null)
          setProfile(null)
          profileCache = null
          setLoading(false)
          clearLoadingTimeout()
        }
      }
    }

    // Start loading with timeout and fetch user
    setLoadingWithTimeout()
    getUser().then(async () => {
      // After initial user check, start session interval if we have a session
      const { data: { session } } = await supabase.auth.getSession()
      if (session && !sessionIntervalRef.current && !isOnAuthPage()) {
        sessionIntervalRef.current = setInterval(() => {
          if (!isOnAuthPage()) {
            validateSession()
          }
        }, SESSION_CHECK_INTERVAL)
      }
    }).finally(() => {
      clearLoadingTimeout()
    })

    // Multi-tab synchronization: Listen for storage events
    // When another tab signs out or updates the session, sync this tab
    const handleStorageChange = (event: StorageEvent) => {
      // Supabase stores auth data in localStorage with a specific key pattern
      if (event.key?.includes('auth-token') || event.key?.includes('supabase.auth.token')) {
        // Trigger a session check to sync with the new state
        supabase.auth.getSession().then(({ data: { session } }) => {
          if (!session) {
            setUser(null)
            setProfile(null)
            // Clear interval when session is gone
            if (sessionIntervalRef.current) {
              clearInterval(sessionIntervalRef.current)
              sessionIntervalRef.current = null
            }
          }
        })
      }
    }

    window.addEventListener('storage', handleStorageChange)

    // Check session when user returns to the tab after being away
    // Debounced to prevent rapid-fire validation on quick tab switches
    // Coordinates with SWR provider to ensure session is valid before data fetching
    visibilityHandlerRef.current = () => {
      if (!document.hidden && !isOnAuthPage()) {
        // Clear any pending debounce
        if (visibilityDebounceRef.current) {
          clearTimeout(visibilityDebounceRef.current)
        }
        // Signal that validation is starting - other modules can wait for this
        startVisibilityValidation()

        // Debounce validation by 300ms (reduced from 500ms for faster response)
        visibilityDebounceRef.current = setTimeout(async () => {
          try {
            const isValid = await validateSession()
            // Signal that validation is complete
            completeVisibilityValidation(isValid)
          } catch (error) {
            console.error('❌ Visibility validation error:', error)
            // Always complete the validation to unblock waiting fetches
            completeVisibilityValidation(true) // Assume valid to let app try
          }
        }, 300)
      }
    }
    document.addEventListener('visibilitychange', visibilityHandlerRef.current)

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, session) => {
        // Handle different auth events
        if (_event === 'TOKEN_REFRESHED') {
          // Reset the refresh lock since Supabase handled it
          isRefreshing = false
          refreshPromise = null
        } else if (_event === 'SIGNED_OUT') {
          setUser(null)
          setProfile(null)
          profileCache = null // Clear cache on sign out

          // CRITICAL: Reset ALL module-level state to prevent stale state on re-login
          isRefreshing = false
          refreshPromise = null
          isHandlingExpiry = false
          expiryHandledAt = 0
          lastValidationTime = 0

          // Clear any pending visibility validation
          if (visibilityValidationTimeout) {
            clearTimeout(visibilityValidationTimeout)
            visibilityValidationTimeout = null
          }
          if (visibilityValidationResolve) {
            visibilityValidationResolve(true) // Resolve to unblock any waiting fetches
            visibilityValidationResolve = null
            visibilityValidationPromise = null
          }

          // Clear session check interval on sign out
          if (sessionIntervalRef.current) {
            clearInterval(sessionIntervalRef.current)
            sessionIntervalRef.current = null
          }
          return
        }

        // CRITICAL: On SIGNED_IN, reset all module-level state to ensure clean state
        // This fixes issues where user logs out (session expired) and logs back in
        if (_event === 'SIGNED_IN' && session) {
          // Reset all locks and pending operations
          isRefreshing = false
          refreshPromise = null
          isHandlingExpiry = false
          expiryHandledAt = 0
          lastValidationTime = 0

          // Clear any stale visibility validation state
          if (visibilityValidationTimeout) {
            clearTimeout(visibilityValidationTimeout)
            visibilityValidationTimeout = null
          }
          if (visibilityValidationResolve) {
            visibilityValidationResolve(true)
            visibilityValidationResolve = null
            visibilityValidationPromise = null
          }

          // Start session validation interval
          if (!sessionIntervalRef.current) {
            sessionIntervalRef.current = setInterval(() => {
              // Only validate if not on auth pages
              if (!isOnAuthPage()) {
                validateSession()
              }
            }, SESSION_CHECK_INTERVAL)
          }
        }

        // Set access token and user when session changes
        setAccessToken(session?.access_token ?? null)
        if (session?.user && session?.access_token) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (session.user as any).access_token = session.access_token
        }
        setUser(session?.user ?? null)

        if (session?.user) {
          // Check cache first - if we already have this user's profile, USE IT.
          // Don't refetch on every token refresh or tab focus, which causes spinners and unwanted signouts if network is flaky.
          if (profileCache && profileCache.userId === session.user.id) {
            setProfile(profileCache.profile)
            // Update timestamp to keep it alive
            profileCache.timestamp = Date.now()
            setProfileFetchPending(false)
            setLoading(false)
          } else {
            // Wrap profile fetch in a timeout to handle cold database scenarios
            const PROFILE_FETCH_TIMEOUT_MS = 8000 // 8 seconds max for profile fetch

            const profileFetchPromise = (async () => {
              const { data: profile, error: profileError } = await supabase
                .from('profiles')
                .select('*')
                .eq('id', session.user.id)
                .single()

              // Check for error OR missing profile
              if (profileError || !profile) {

                // Retry once after a short delay
                await new Promise(resolve => setTimeout(resolve, 500))
                const { data: retryProfile, error: retryError } = await supabase
                  .from('profiles')
                  .select('*')
                  .eq('id', session.user.id)
                  .single()

                if (retryError || !retryProfile) {
                  return { profile: null, shouldSignOut: true }
                }

                return { profile: retryProfile, shouldSignOut: false }
              }

              return { profile, shouldSignOut: false }
            })()

            const timeoutPromise = new Promise<{ profile: null; shouldSignOut: false; timedOut: true }>((resolve) => {
              setTimeout(() => {
                resolve({ profile: null, shouldSignOut: false, timedOut: true })
              }, PROFILE_FETCH_TIMEOUT_MS)
            })

            const result = await Promise.race([profileFetchPromise, timeoutPromise])

            // Handle timeout - server likely unavailable, mark pending and retry
            if ('timedOut' in result && result.timedOut) {
              // CRITICAL: Signal that profile fetch is pending (server issue, not missing profile)
              // RoleGuard should NOT redirect when this is true
              setProfileFetchPending(true)
              setLoading(false)

              // Schedule a retry after 3 seconds
              setTimeout(async () => {
                if (!isMounted) return
                try {
                  const { data: retryProfile, error: retryError } = await supabase
                    .from('profiles')
                    .select('*')
                    .eq('id', session.user.id)
                    .single()

                  if (!retryError && retryProfile && isMounted) {
                    // CRITICAL: Enrich with staff_id/campus_id just like the main path
                    // Without this, teachers lose staff_id and see "Not authorized"
                    if (retryProfile.role === 'teacher' || retryProfile.role === 'staff' || retryProfile.role === 'librarian') {
                      const { data: staffData } = await supabase
                        .from('staff')
                        .select('id, school_id')
                        .eq('profile_id', retryProfile.id)
                        .single()

                      if (staffData) {
                        retryProfile.staff_id = staffData.id
                        retryProfile.campus_id = staffData.school_id || null
                      }
                    }

                    if (retryProfile.role === 'student') {
                      const { data: studentData } = await supabase
                        .from('students')
                        .select('id, section_id, section:sections(campus_id)')
                        .eq('profile_id', retryProfile.id)
                        .single()

                      if (studentData) {
                        retryProfile.student_id = studentData.id
                        retryProfile.section_id = studentData.section_id
                        // @ts-expect-error - section data structure from Supabase query
                        retryProfile.campus_id = studentData.section?.campus_id || null
                      }
                    }

                    if (retryProfile.role === 'parent') {
                      retryProfile.campus_id = retryProfile.school_id

                      const { data: parentData } = await supabase
                        .from('parents')
                        .select('id')
                        .eq('profile_id', retryProfile.id)
                        .single()

                      if (parentData) {
                        retryProfile.parent_id = parentData.id
                      }
                    }

                    console.log('✅ Profile fetch retry succeeded!')
                    setProfile(retryProfile)
                    profileCache = { profile: retryProfile, userId: session.user.id, timestamp: Date.now() }
                    setProfileFetchPending(false)
                  } else if (isMounted) {
                    console.warn('⚠️ Profile fetch retry failed, will try again on next auth event')
                    // Keep profileFetchPending=true so RoleGuard doesn't redirect
                    // The next auth state change or visibility change will trigger another fetch
                  }
                } catch (err) {
                  console.warn('⚠️ Profile fetch retry error:', err)
                }
              }, 3000)
              return
            }

            if (result.shouldSignOut) {
              // Still no profile after retry
              // CRITICAL: If user just signed in on auth page, DON'T sign out
              // This prevents the double-login issue when returning from idle
              if (isOnAuthPage()) {
                console.warn('⚠️ Profile not found after retry, but on auth page - letting login page handle retry')
                setLoading(false)
                // User state is set, login page's useEffect will wait for profile
                // If profile doesn't load, login page has its own timeout handling
                return
              }

              // Not on auth page - sign out silently
              console.warn('⚠️ Profile not found after retry - signing out silently')
              await supabase.auth.signOut({ scope: 'local' })
              setUser(null)
              setProfile(null)
              profileCache = null

              // Redirect to login without error message
              if (typeof window !== 'undefined') {
                window.location.replace('/auth/login')
              }
              return
            }

            if (!result.profile) {
              setLoading(false)
              return
            }

            const profile = result.profile

            // For teachers, staff, and librarians, fetch their staff_id and campus_id (school_id in staff table IS the campus)
            if (profile.role === 'teacher' || profile.role === 'staff' || profile.role === 'librarian') {
              const { data: staffData } = await supabase
                .from('staff')
                .select('id, school_id')
                .eq('profile_id', profile.id)
                .single()

              if (staffData) {
                profile.staff_id = staffData.id
                // In staff table, school_id references the campus (which is stored in schools table)
                profile.campus_id = staffData.school_id || null
              } else if (profileCache?.profile?.staff_id && profileCache.profile.id === profile.id) {
                // Staff query failed silently — preserve enriched fields from cached profile
                // This prevents "Not authorized as teacher" during background token refreshes
                profile.staff_id = profileCache.profile.staff_id
                profile.campus_id = profileCache.profile.campus_id
              }
            }

            // For students, fetch their student_id and campus_id from section
            if (profile.role === 'student') {
              const { data: studentData } = await supabase
                .from('students')
                .select('id, section_id, section:sections(campus_id)')
                .eq('profile_id', profile.id)
                .single()

              if (studentData) {
                profile.student_id = studentData.id
                profile.section_id = studentData.section_id
                // @ts-expect-error - section data structure from Supabase query
                profile.campus_id = studentData.section?.campus_id || null
              } else if (profileCache?.profile?.student_id && profileCache.profile.id === profile.id) {
                // Query failed silently — preserve enriched fields from cached profile
                profile.student_id = profileCache.profile.student_id
                profile.section_id = profileCache.profile.section_id
                profile.campus_id = profileCache.profile.campus_id
              }
            }

            // For parents, fetch their parent_id and campus_id from linked students
            if (profile.role === 'parent') {
              const { data: parentData } = await supabase
                .from('parents')
                .select('id')
                .eq('profile_id', profile.id)
                .single()

              if (parentData) {
                profile.parent_id = parentData.id

                // Get campus_id from linked student (first child)
                const { data: linkedStudent, error: linkError } = await supabase
                  .from('parent_student_links')
                  .select('student:students(section:sections(campus_id))')
                  .eq('parent_id', parentData.id)
                  .limit(1)
                  .single()

                console.log('🔗 [Auth Listener] Parent linked student data:', linkedStudent, linkError)

                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const studentData = linkedStudent as any
                if (studentData?.student?.section?.campus_id) {
                  profile.campus_id = studentData.student.section.campus_id
                  console.log('✅ [Auth Listener] Parent campus_id set to:', profile.campus_id)
                } else {
                  console.warn('⚠️ [Auth Listener] No campus_id found for parent')
                }
              }
            }

            setProfile(profile)
            setProfileFetchPending(false) // Clear pending state on success
            // Update cache
            profileCache = { profile, userId: session.user.id, timestamp: Date.now() }
          }
        } else {
          setProfile(null)
          profileCache = null
        }
        setLoading(false)
      }
    )

    return () => {
      isMounted = false
      clearLoadingTimeout()
      subscription.unsubscribe()
      // Clear session check interval
      if (sessionIntervalRef.current) {
        clearInterval(sessionIntervalRef.current)
        sessionIntervalRef.current = null
      }
      // Clear visibility debounce and resolve any pending validation promise
      if (visibilityDebounceRef.current) {
        clearTimeout(visibilityDebounceRef.current)
        visibilityDebounceRef.current = null
      }
      // Ensure any pending visibility validation is resolved to prevent hangs
      completeVisibilityValidation(true)

      window.removeEventListener('storage', handleStorageChange)
      if (visibilityHandlerRef.current) {
        document.removeEventListener('visibilitychange', visibilityHandlerRef.current)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Loading circuit breaker: Force loading=false if user exists but profile fetch is stuck
  // This prevents SWR keys from staying null indefinitely
  useEffect(() => {
    if (user && loading) {
      // User exists but we're still loading - start circuit breaker timer
      userSetAtRef.current = Date.now()

      loadingCircuitBreakerRef.current = setTimeout(() => {
        // If we still have a user and loading is still true after timeout, force it false
        if (user && loading) {
          console.warn('⚠️ Loading circuit breaker triggered - forcing loading=false')
          setLoading(false)
        }
      }, LOADING_CIRCUIT_BREAKER_MS)

      return () => {
        if (loadingCircuitBreakerRef.current) {
          clearTimeout(loadingCircuitBreakerRef.current)
          loadingCircuitBreakerRef.current = null
        }
      }
    } else if (!loading && loadingCircuitBreakerRef.current) {
      // Loading finished normally - clear the circuit breaker
      clearTimeout(loadingCircuitBreakerRef.current)
      loadingCircuitBreakerRef.current = null
    }
  }, [user, loading, LOADING_CIRCUIT_BREAKER_MS])

  // Sync mustChangePassword whenever profile changes
  useEffect(() => {
    setMustChangePassword(profile?.force_password_change === true)
  }, [profile])

  // Listen for 2FA events dispatched by apiRequest() in schools.ts
  useEffect(() => {
    const onRequired = () => { if (!isOnAuthPage()) setMustCompleteTwoFA(true) }
    const onSetupRequired = () => { if (!isOnAuthPage()) setTwoFASetupRequired(true) }
    window.addEventListener('studently:two_fa_required', onRequired)
    window.addEventListener('studently:two_fa_setup_required', onSetupRequired)
    return () => {
      window.removeEventListener('studently:two_fa_required', onRequired)
      window.removeEventListener('studently:two_fa_setup_required', onSetupRequired)
    }
  }, [])

  const signIn = async (emailOrUsername: string, password: string) => {
    let email = emailOrUsername.trim()

    // If input has no '@', treat as username and resolve to email first
    if (!email.includes('@')) {
      const res = await fetch(`${API_URL}/public/resolve-username`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: email }),
      })
      const data = await res.json()
      if (!res.ok || !data.email) {
        throw new Error('Invalid username or password')
      }
      email = data.email
    }

    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  }

  const signOut = async () => {
    // Immediately clear local state to prevent UI issues
    setUser(null)
    setProfile(null)
    setAccessToken(null)
    profileCache = null

    // Clear session check interval
    if (sessionIntervalRef.current) {
      clearInterval(sessionIntervalRef.current)
      sessionIntervalRef.current = null
    }

    // Abort any pending API requests
    try {
      const { abortAllRequests } = await import('@/lib/api/abortable-fetch')
      abortAllRequests('User logged out')
    } catch {
      // Ignore if module not found
    }

    // Clear SWR cache to prevent stale data on re-login
    try {
      const { clearAllSWRCache } = await import('@/lib/swr-config')
      await clearAllSWRCache()
    } catch {
      // Ignore if module not found
    }

    // Clear context caches from sessionStorage
    try {
      sessionStorage.removeItem('studently_campus_cache')
      sessionStorage.removeItem('studently_academic_cache')
    } catch {
      // Ignore if sessionStorage not available
    }

    // Remember Me credentials are intentionally left in localStorage on
    // logout — that's the entire point of "remember me": survive a logout
    // (or session-expiry-triggered signOut) so the login form is still
    // pre-filled next time. They're only cleared when the user explicitly
    // logs in with the checkbox unchecked (see login/page.tsx handleSubmit).

    // Sign out from Supabase (local only — does not revoke other devices' sessions)
    await supabase.auth.signOut({ scope: 'local' })

    // Force redirect to login page
    if (typeof window !== 'undefined') {
      window.location.href = '/auth/login'
    }
  }

  const completeTwoFA = () => {
    setMustCompleteTwoFA(false)
    setTwoFASetupRequired(false)
  }

  const updateProfileState = useCallback((updates: Partial<Profile>) => {
    setProfile((prev) => (prev ? { ...prev, ...updates } : prev))
    if (profileCache?.profile) {
      profileCache.profile = { ...profileCache.profile, ...updates }
    }
  }, [])

  return (
    <AuthContext.Provider value={{
      user,
      profile,
      loading,
      profileFetchPending,
      mustChangePassword,
      mustCompleteTwoFA,
      twoFASetupRequired,
      completeTwoFA,
      access_token: accessToken,
      signIn,
      signOut,
      recoverFromError,
      updateProfileState
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
