// In-memory copy of the Supabase access token (speed pass, 2026-12-15).
//
// Every API call used to run `supabase.auth.getSession()`, which takes a browser-wide lock shared by
// all tabs: 20–30 parallel requests on a page queued behind it, and all of them stalled while a
// token refreshed. Supabase access tokens stay valid until their own `exp` even after a refresh in
// another tab, so reusing the current one until shortly before it expires never ends a session early.
// Refreshing stays with supabase-js (autoRefreshToken); this file never refreshes.
//
// The copy is replaced on SIGNED_IN / TOKEN_REFRESHED / USER_UPDATED, dropped on SIGNED_OUT, after any
// 401 (`forgetAuthToken`) and when less than 60 s are left; then the caller reads the session again.
// Kill switch: NEXT_PUBLIC_TOKEN_CACHE=off (every call reads the session, as before).

export interface SessionLike {
  access_token?: string | null
  expires_at?: number | null
}

const MARGIN_MS = 60_000
let cached: { token: string; exp: number } | null = null

export const tokenCacheOn = () => process.env.NEXT_PUBLIC_TOKEN_CACHE !== "off"

/** The cached token when it has more than a minute left, else null. */
export function cachedAuthToken(now = Date.now()): string | null {
  if (!tokenCacheOn() || !cached) return null
  if (cached.exp - now <= MARGIN_MS) {
    cached = null
    return null
  }
  return cached.token
}

/** Remember the session's token (or forget it when there is no session). */
export function rememberSession(session: SessionLike | null | undefined): void {
  const token = session?.access_token
  const exp = session?.expires_at ? session.expires_at * 1000 : null
  cached = token && exp ? { token, exp } : null
}

/** Drop the copy: after a 401, a sign-out or a session check that failed. */
export function forgetAuthToken(): void {
  cached = null
}

/** Supabase auth events that change the token. */
export function onAuthEvent(event: string, session: SessionLike | null | undefined): void {
  if (event === "SIGNED_OUT") forgetAuthToken()
  else if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED" || event === "INITIAL_SESSION") rememberSession(session)
}
