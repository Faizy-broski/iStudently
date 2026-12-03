import { describe, expect, it, vi } from 'vitest'

vi.mock('@react-native-community/netinfo', () => ({ default: { addEventListener: () => () => {} } }))
vi.mock('react-native', () => ({ AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } }))

import { ApiError, clearDataCache, unwrap } from './data'

describe('unwrap / ApiError', () => {
  it('returns data on success', () => {
    expect(unwrap({ success: true, data: { a: 1 } })).toEqual({ a: 1 })
  })
  it('throws ApiError with code, status and retryable', () => {
    try {
      unwrap({ success: false, error: 'boom', code: 'X', status: 500, retryable: true })
      expect.unreachable()
    } catch (e) {
      expect(e).toBeInstanceOf(ApiError)
      const err = e as ApiError
      expect(err.message).toBe('boom')
      expect(err.code).toBe('X')
      expect(err.status).toBe(500)
      expect(err.retryable).toBe(true)
      expect(err.offline).toBe(false)
    }
  })
  it('flags network errors and timeouts as offline; defaults the message', () => {
    expect(new ApiError({ success: false, code: 'NETWORK_ERROR' }).offline).toBe(true)
    expect(new ApiError({ success: false, code: 'TIMEOUT' }).offline).toBe(true)
    expect(new ApiError({ success: false }).message).toBe('Request failed')
    expect(new ApiError({ success: false }).retryable).toBe(false)
  })
  it('clearDataCache is callable repeatedly', () => {
    expect(() => {
      clearDataCache()
      clearDataCache()
    }).not.toThrow()
  })
})
