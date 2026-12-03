import { beforeEach, describe, expect, it, vi } from 'vitest'

const picker = vi.hoisted(() => ({
  perm: { granted: true },
  result: { canceled: false, assets: [] as any[] },
  docs: { canceled: false, assets: [] as any[] },
}))
const manip = vi.hoisted(() => ({ resize: vi.fn(), saved: [] as any[] }))

vi.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: async () => picker.perm,
  requestCameraPermissionsAsync: async () => picker.perm,
  launchImageLibraryAsync: async () => picker.result,
  launchCameraAsync: async () => picker.result,
}))
vi.mock('expo-document-picker', () => ({ getDocumentAsync: async () => picker.docs }))
vi.mock('expo-image-manipulator', () => ({
  SaveFormat: { PNG: 'png', JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => ({
      resize: manip.resize,
      renderAsync: async () => ({ saveAsync: async (o: any) => { manip.saved.push(o); return { uri: 'file:///out', base64: 'QUJD' } } }),
    }),
  },
}))

import { pickDocuments, pickImage, pickImageDataUri, pickMedia } from './upload'

beforeEach(() => {
  picker.perm = { granted: true }
  picker.result = { canceled: false, assets: [] }
  picker.docs = { canceled: false, assets: [] }
  manip.resize.mockClear()
  manip.saved.length = 0
})

describe('pickImage', () => {
  it('reports permission refused and cancelled', async () => {
    picker.perm = { granted: false }
    expect(await pickImage()).toEqual({ ok: false, reason: 'permission' })
    picker.perm = { granted: true }
    picker.result = { canceled: true, assets: [] }
    expect(await pickImage()).toEqual({ ok: false, reason: 'cancelled' })
  })
  it('keeps PNG transparency and names the file image-<ts>.png', async () => {
    picker.result = { canceled: false, assets: [{ uri: 'file:///a.PNG', width: 500, height: 400, mimeType: 'image/png' }] }
    const r = await pickImage()
    expect(r.ok && r.file.type).toBe('image/png')
    expect(r.ok && (r.file as { name: string }).name).toMatch(/^image-\d+\.png$/)
    expect(manip.resize).not.toHaveBeenCalled()
    expect(manip.saved[0].format).toBe('png')
  })
  it('re-encodes photos to JPEG and scales the longest side', async () => {
    picker.result = { canceled: false, assets: [{ uri: 'file:///a.heic', width: 4000, height: 3000 }] }
    const r = await pickImage({ maxDimension: 1024 })
    expect(r.ok && r.file.type).toBe('image/jpeg')
    expect(manip.resize).toHaveBeenCalledWith({ width: 1024 })
    picker.result = { canceled: false, assets: [{ uri: 'file:///a.jpg', width: 3000, height: 4000 }] }
    await pickImage({ maxDimension: 1024 })
    expect(manip.resize).toHaveBeenLastCalledWith({ height: 1024 })
  })
  it('keepTransparency=false turns PNG into JPEG', async () => {
    picker.result = { canceled: false, assets: [{ uri: 'file:///a.png', width: 10, height: 10, mimeType: 'image/png' }] }
    const r = await pickImage({ keepTransparency: false })
    expect(r.ok && r.file.type).toBe('image/jpeg')
  })
})

describe('pickDocuments', () => {
  it('returns [] when cancelled and defaults the mime type', async () => {
    picker.docs = { canceled: true, assets: [] }
    expect(await pickDocuments()).toEqual([])
    picker.docs = { canceled: false, assets: [{ uri: 'u', name: 'n.bin', size: null }, { uri: 'v', name: 'a.pdf', mimeType: 'application/pdf', size: 5 }] }
    expect(await pickDocuments()).toEqual([
      { uri: 'u', name: 'n.bin', type: 'application/octet-stream', size: undefined },
      { uri: 'v', name: 'a.pdf', type: 'application/pdf', size: 5 },
    ])
  })
})

describe('pickMedia', () => {
  it('returns [] without permission or on cancel', async () => {
    picker.perm = { granted: false }
    expect(await pickMedia()).toEqual([])
    picker.perm = { granted: true }
    picker.result = { canceled: true, assets: [] }
    expect(await pickMedia()).toEqual([])
  })
  it('accepts mp4/webm only, infers type from the extension, re-encodes photos', async () => {
    picker.result = {
      canceled: false,
      assets: [
        { type: 'video', uri: 'file:///v.MP4', fileName: 'v.MP4' },
        { type: 'video', uri: 'file:///w.webm', fileName: 'w.webm', mimeType: 'video/webm' },
        { type: 'video', uri: 'file:///m.mov', fileName: 'm.mov', mimeType: 'video/quicktime' },
        { type: 'video', uri: 'file:///x.avi' },
        { type: 'image', uri: 'file:///p.heic', width: 5000, height: 2000 },
      ],
    }
    const out = await pickMedia({ maxDimension: 2048 })
    expect(out[0]).toEqual({ ok: true, file: { uri: 'file:///v.MP4', name: 'v.MP4', type: 'video/mp4' } })
    expect(out[1]).toMatchObject({ ok: true, file: { type: 'video/webm' } })
    expect(out[2]).toEqual({ ok: false, name: 'm.mov', reason: 'unsupported' })
    expect(out[3]).toEqual({ ok: false, name: 'x.avi', reason: 'unsupported' })
    expect(out[4].ok && (out[4] as any).file.name).toMatch(/^photo-\d+-4\.jpg$/)
    expect(manip.resize).toHaveBeenCalledWith({ width: 2048 })
  })
})

describe('pickImageDataUri', () => {
  it('returns a data URI with the right mime', async () => {
    picker.result = { canceled: false, assets: [{ uri: 'file:///a.png', width: 10, height: 10 }] }
    expect(await pickImageDataUri()).toBe('data:image/png;base64,QUJD')
    picker.result = { canceled: false, assets: [{ uri: 'file:///a.jpg', width: 10, height: 10 }] }
    expect(await pickImageDataUri()).toBe('data:image/jpeg;base64,QUJD')
    picker.perm = { granted: false }
    expect(await pickImageDataUri()).toBeNull()
  })
})
