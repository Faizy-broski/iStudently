import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  kv: new Map<string, string>(),
  isDevice: true,
  perm: 'undetermined' as string,
  requested: 'granted' as string,
  os: 'android',
  projectId: 'pid' as string | undefined,
  register: vi.fn(),
  unregister: vi.fn(),
}))

vi.mock('expo-constants', () => ({
  default: { get expoConfig() { return { version: '1.2.3', extra: { eas: { projectId: h.projectId } } } }, easConfig: undefined },
}))
vi.mock('expo-device', () => ({ get isDevice() { return h.isDevice }, modelName: 'Pixel' }))
vi.mock('expo-notifications', () => ({
  setNotificationHandler: () => {},
  setNotificationChannelAsync: async () => {},
  AndroidImportance: { HIGH: 4 },
  getPermissionsAsync: async () => ({ status: h.perm }),
  requestPermissionsAsync: vi.fn(async () => ({ status: h.requested })),
  getExpoPushTokenAsync: async () => ({ data: 'ExponentPushToken[abc]' }),
}))
vi.mock('expo-sqlite/kv-store', () => ({
  default: {
    getItemSync: (k: string) => h.kv.get(k) ?? null,
    setItemSync: (k: string, v: string) => void h.kv.set(k, v),
    removeItemSync: (k: string) => void h.kv.delete(k),
  },
}))
vi.mock('react-native', () => ({ Platform: { get OS() { return h.os } } }))
vi.mock('@/lib/api', () => ({ auth: { registerPushDevice: (...a: unknown[]) => h.register(...a), unregisterPushDevice: (...a: unknown[]) => h.unregister(...a) } }))

import { pushEnabled, registerPush, setPushEnabled, unregisterPush } from './push'

beforeEach(() => {
  h.kv.clear()
  h.isDevice = true
  h.perm = 'undetermined'
  h.requested = 'granted'
  h.os = 'android'
  h.projectId = 'pid'
  h.register.mockReset().mockResolvedValue({ success: true })
  h.unregister.mockReset().mockResolvedValue({ success: true })
})

describe('push registration', () => {
  it('is enabled by default and off only when saved as off', () => {
    expect(pushEnabled()).toBe(true)
    h.kv.set('push.enabled', 'off')
    expect(pushEnabled()).toBe(false)
  })
  it('does nothing on simulators or without an EAS project id', async () => {
    h.isDevice = false
    expect(await registerPush()).toBe(false)
    h.isDevice = true
    h.projectId = undefined
    expect(await registerPush()).toBe(false)
    expect(h.register).not.toHaveBeenCalled()
  })
  it('asks permission and registers when granted; stores the token', async () => {
    expect(await registerPush(true)).toBe(true)
    expect(h.register).toHaveBeenCalledWith({ token: 'ExponentPushToken[abc]', platform: 'android', device_name: 'Pixel', app_version: '1.2.3' })
    expect(h.kv.get('push.token')).toBe('ExponentPushToken[abc]')
  })
  it('sends the ios platform on iOS', async () => {
    h.os = 'ios'
    await registerPush()
    expect(h.register.mock.calls[0][0].platform).toBe('ios')
  })
  it('returns false when permission is denied, and does not prompt when ask=false', async () => {
    h.requested = 'denied'
    expect(await registerPush(true)).toBe(false)
    h.requested = 'granted'
    expect(await registerPush(false)).toBe(false)
    expect(h.register).not.toHaveBeenCalled()
  })
  it('already granted registers without asking', async () => {
    h.perm = 'granted'
    h.requested = 'denied'
    expect(await registerPush(false)).toBe(true)
  })
  it('server refusal or a thrown error returns false and keeps no token', async () => {
    h.register.mockResolvedValueOnce({ success: false })
    expect(await registerPush()).toBe(false)
    expect(h.kv.has('push.token')).toBe(false)
    h.register.mockRejectedValueOnce(new Error('x'))
    expect(await registerPush()).toBe(false)
  })
  it('re-registering with a changed token overwrites the stored one', async () => {
    h.kv.set('push.token', 'old')
    await registerPush()
    expect(h.kv.get('push.token')).toBe('ExponentPushToken[abc]')
  })
})

describe('unregister and toggle', () => {
  it('unregister is a no-op without a token, else calls the server and clears it (even on failure)', async () => {
    await unregisterPush()
    expect(h.unregister).not.toHaveBeenCalled()
    h.kv.set('push.token', 'T')
    h.unregister.mockRejectedValueOnce(new Error('offline'))
    await unregisterPush()
    expect(h.unregister).toHaveBeenCalledWith('T')
    expect(h.kv.has('push.token')).toBe(false)
  })
  it('turning off unregisters; turning on registers', async () => {
    h.kv.set('push.token', 'T')
    expect(await setPushEnabled(false)).toBe(true)
    expect(h.kv.get('push.enabled')).toBe('off')
    expect(h.unregister).toHaveBeenCalled()
    expect(await setPushEnabled(true)).toBe(true)
    expect(h.kv.get('push.enabled')).toBe('on')
  })
  it('turning on with permission refused stays off', async () => {
    h.requested = 'denied'
    expect(await setPushEnabled(true)).toBe(false)
    expect(h.kv.get('push.enabled')).toBe('off')
  })
})
