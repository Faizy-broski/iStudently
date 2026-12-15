import { getAuthToken } from "./schools";
import { simpleFetch } from "./abortable-fetch";
import { handleSessionExpiry } from "@/context/AuthContext";
import { API_URL } from "@/config/api";

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

/**
 * Identical GETs already in flight share one request (several components on a page asked for the
 * same endpoint at once: marking periods, settings…). Only while in flight: no response is cached,
 * so data is never stale. Each caller gets its own copy of the result.
 */
const inFlightGets = new Map<string, Promise<ApiResponse<unknown>>>();

export async function apiRequest<T = unknown>(
  endpoint: string,
  options: RequestInit & { timeout?: number } = {}
): Promise<ApiResponse<T>> {
  const method = (options.method ?? "GET").toUpperCase();
  if (method !== "GET" || options.body !== undefined || options.signal) return sendRequest<T>(endpoint, options);
  const impersonated = typeof window !== "undefined" ? sessionStorage.getItem("impersonatedSchoolId") ?? "" : "";
  const key = `${impersonated}|${endpoint}|${JSON.stringify(options.headers ?? {})}`;
  let pending = inFlightGets.get(key);
  if (!pending) {
    pending = sendRequest<unknown>(endpoint, options).finally(() => inFlightGets.delete(key));
    inFlightGets.set(key, pending);
  }
  const result = await pending;
  return (typeof structuredClone === "function" ? structuredClone(result) : result) as ApiResponse<T>;
}

async function sendRequest<T = unknown>(
  endpoint: string,
  options: RequestInit & { timeout?: number } = {}
): Promise<ApiResponse<T>> {
  const token = await getAuthToken();
  if (!token) return { success: false, error: "Authentication required" };

  const impersonatedSchoolId =
    typeof window !== 'undefined'
      ? sessionStorage.getItem('impersonatedSchoolId')
      : null

  try {
    const { timeout = 30000, ...fetchOptions } = options;
    const response = await simpleFetch(`${API_URL}${endpoint}`, {
      ...fetchOptions,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...(impersonatedSchoolId ? { "X-School-Id": impersonatedSchoolId } : {}),
        ...(options.headers as Record<string, string> | undefined),
      },
      timeout,
    });

    if (response.status === 401) {
      await handleSessionExpiry();
      return { success: false, error: "Session expired" };
    }

    // Handle 403 — dispatch 2FA events so AuthContext can redirect immediately
    if (response.status === 403) {
      const data = await response.json().catch(() => ({}));
      if (data.code === 'TWO_FA_SETUP_REQUIRED') {
        window.dispatchEvent(new CustomEvent('studently:two_fa_setup_required'));
        return { success: false, error: '__2FA_SETUP_REQUIRED__', code: 'TWO_FA_SETUP_REQUIRED' } as any;
      }
      if (data.code === 'TWO_FA_REQUIRED') {
        window.dispatchEvent(new CustomEvent('studently:two_fa_required'));
        return { success: false, error: '__2FA_REQUIRED__', code: 'TWO_FA_REQUIRED' } as any;
      }
      return { success: false, error: data?.error || 'Permission denied' };
    }

    // A 204 (or any other empty body) has nothing for response.json() to parse —
    // calling it would throw and get swallowed as a false "Network error" below.
    if (response.status === 204) {
      return { success: true } as ApiResponse<T>;
    }

    const text = await response.text();
    const data = text ? JSON.parse(text) : {};
    if (!response.ok) {
      return { success: false, error: data?.error || "Request failed" };
    }

    return data;
  } catch {
    return { success: false, error: "Network error" };
  }
}
