/**
 * Simple fetch wrapper with timeout
 * NO AbortController - requests complete naturally
 * Silent error handling - never throws
 */

interface FetchOptions extends RequestInit {
  timeout?: number
}

export function getImpersonationHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {}
  const id = sessionStorage.getItem('impersonatedSchoolId')
  return id ? { 'X-School-Id': id } : {}
}

/**
 * Production-ready fetch with timeout (no AbortController)
 * Uses Promise.race() for timeout instead of abort signals
 */
export async function simpleFetch(
  url: string,
  options: FetchOptions = {}
): Promise<Response> {
  const { timeout = 30000, ...fetchOptions } = options

  const impersonationHeaders = getImpersonationHeaders()

  // Create a timeout promise that rejects after the specified time (cleared once the fetch settles,
  // so finished requests no longer leave a pending timer behind).
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('TIMEOUT'))
    }, timeout)
  })

  // Race between fetch and timeout
  try {
    return await Promise.race([
      fetch(url, {
        ...fetchOptions,
        headers: {
          ...impersonationHeaders,
          ...(fetchOptions.headers as Record<string, string> | undefined),
        },
      }),
      timeoutPromise
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/**
 * @deprecated Use simpleFetch instead - this is kept for backward compatibility
 * Will be removed in future versions
 */
export async function abortableFetch(
  url: string,
  options: FetchOptions = {}
): Promise<Response> {
  return simpleFetch(url, options)
}

/**
 * @deprecated No longer needed - kept for backward compatibility
 */
export function abortAllRequests(_reason?: string) {
  // No-op - requests complete naturally now
}
