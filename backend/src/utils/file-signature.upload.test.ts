jest.mock('../config/supabase', () => ({
  supabase: { storage: { from: jest.fn(() => ({ upload: jest.fn(async () => ({ error: null })), getPublicUrl: jest.fn(() => ({ data: { publicUrl: 'http://x/y' } })) })) } },
}))
jest.mock('./campus-validation', () => ({ getEffectiveSchoolId: jest.fn(async (s: string) => s), resolveSchoolId: jest.fn(async () => ({ schoolId: 's1' })) }))
jest.mock('../services/school-data-import.service', () => ({
  generateTemplateWorkbook: jest.fn(), validateImport: jest.fn(async () => ({ token: 't', report: {} })), startImportJob: jest.fn(),
  getImportJob: jest.fn(), listImportJobs: jest.fn(), rollbackImportJob: jest.fn(), ImportTokenExpiredError: class extends Error {},
}))

import { looksLikeText, looksLikeZip, matchesUploadSignature } from './file-signature'
import { uploadLibraryFile, uploadMediaRecording, uploadMessageAttachment } from '../controllers/media-upload.controller'
import { validate } from '../controllers/school-data-import.controller'

const PDF = Buffer.from('%PDF-1.7\n...')
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0])
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])
const EXE = Buffer.from('MZ\x90\x00\x03\x00\x00\x00', 'binary')
const WEBM = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0])

describe('matchesUploadSignature', () => {
  it('accepts matching bytes and rejects mismatches', () => {
    expect(matchesUploadSignature(PDF, 'application/pdf')).toBe(true)
    expect(matchesUploadSignature(EXE, 'application/pdf')).toBe(false)
    expect(matchesUploadSignature(ZIP, 'application/vnd.openxmlformats-officedocument.presentationml.presentation')).toBe(true)
    expect(matchesUploadSignature(EXE, 'application/zip')).toBe(false)
    expect(matchesUploadSignature(PNG, 'image/png')).toBe(true)
    expect(matchesUploadSignature(PDF, 'image/png')).toBe(false)
    expect(matchesUploadSignature(WEBM, 'audio/webm;codecs=opus')).toBe(true)
    expect(matchesUploadSignature(Buffer.from('GIF89a....'), 'image/gif')).toBe(true)
  })
  it('text types must be NUL-free; unknown types are refused', () => {
    expect(matchesUploadSignature(Buffer.from('a,b\n1,2'), 'text/csv')).toBe(true)
    expect(matchesUploadSignature(Buffer.from([0x61, 0x00, 0x62]), 'text/plain')).toBe(false)
    expect(matchesUploadSignature(PDF, 'application/x-msdownload')).toBe(false)
  })
  it('helpers', () => {
    expect(looksLikeZip(ZIP)).toBe(true)
    expect(looksLikeZip(PDF)).toBe(false)
    expect(looksLikeText(Buffer.from('hello'))).toBe(true)
    expect(looksLikeText(EXE.length ? Buffer.from([1, 0, 2]) : EXE)).toBe(false)
  })
})

function res() {
  const r: any = {}
  r.status = jest.fn(() => r)
  r.json = jest.fn(() => r)
  return r
}
const profile = { school_id: 's1', role: 'admin' }
const file = (buffer: Buffer, mimetype: string) => ({ buffer, mimetype, size: buffer.length, originalname: 'f' })

describe('upload controllers check the real bytes', () => {
  it('attachment: an exe renamed to .pdf is refused (415), a real pdf is stored (201)', async () => {
    let r = res()
    await uploadMessageAttachment({ profile, file: file(EXE, 'application/pdf'), body: {} } as any, r)
    expect(r.status).toHaveBeenCalledWith(415)
    r = res()
    await uploadMessageAttachment({ profile, file: file(PDF, 'application/pdf'), body: {} } as any, r)
    expect(r.status).toHaveBeenCalledWith(201)
  })
  it('recording: wrong bytes for audio/webm are refused', async () => {
    let r = res()
    await uploadMediaRecording({ profile, file: file(EXE, 'audio/webm'), body: {} } as any, r)
    expect(r.status).toHaveBeenCalledWith(415)
    r = res()
    await uploadMediaRecording({ profile, file: file(WEBM, 'audio/webm;codecs=opus'), body: {} } as any, r)
    expect(r.status).toHaveBeenCalledWith(201)
  })
  it('library document: office type must be a real container', async () => {
    let r = res()
    await uploadLibraryFile({ profile, file: file(EXE, 'application/pdf'), body: { kind: 'document' } } as any, r)
    expect(r.status).toHaveBeenCalledWith(415)
    r = res()
    await uploadLibraryFile({ profile, file: file(PDF, 'application/pdf'), body: { kind: 'document' } } as any, r)
    expect(r.status).toHaveBeenCalledWith(201)
  })
  it('school data import: a non-xlsx upload is refused before parsing', async () => {
    let r = res()
    await validate({ profile, file: file(PDF, 'application/octet-stream'), body: {} } as any, r)
    expect(r.status).toHaveBeenCalledWith(415)
    r = res()
    await validate({ profile, file: file(ZIP, 'application/octet-stream'), body: {} } as any, r)
    expect(r.json).toHaveBeenCalledWith({ success: true, data: { token: 't', report: {} } })
  })
})
