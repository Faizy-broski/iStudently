// Minimal, dependency-free magic-byte verification for the fixed, small
// allowlist of file types the GrievancePortal accepts. A client can lie about
// a file's declared MIME type (e.g. rename a script to "report.pdf"), so the
// server checks the actual leading bytes rather than trusting `file.mimetype`.

type SignatureCheck = (buf: Buffer) => boolean

const SIGNATURES: Record<string, SignatureCheck> = {
  'image/jpeg': (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) =>
    b.length >= 8 &&
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a,
  'application/pdf': (b) =>
    b.length >= 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46, // %PDF
  // Legacy .doc/.xls (OLE Compound File)
  'application/msword': (b) => isOle(b),
  'application/vnd.ms-excel': (b) => isOle(b),
  // .docx/.xlsx are ZIP containers
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': (b) => isZip(b),
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': (b) => isZip(b),
  // WebM (EBML header) — covers both audio/webm and video/webm; browsers'
  // MediaRecorder output for mic/camera capture is almost always this.
  'audio/webm': (b) => isWebm(b),
  'video/webm': (b) => isWebm(b),
  // Ogg container (used for audio/ogg recordings)
  'audio/ogg': (b) => b.length >= 4 && b[0] === 0x4f && b[1] === 0x67 && b[2] === 0x67 && b[3] === 0x53, // "OggS"
  // WebP: RIFF....WEBP (bytes 0-3 "RIFF", bytes 8-11 "WEBP")
  'image/webp': (b) =>
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50,
  // MP4/ISO-BMFF: bytes 4-7 are always "ftyp" (the box type), regardless of
  // the specific brand (isom/mp42/mp4v/qt../etc. at bytes 8-11) — checking
  // just "ftyp" covers every real-world MP4 variant a phone/browser produces.
  // ISO base media ("ftyp" at offset 4): phone voice recordings (.m4a).
  'audio/mp4': (b) => b.length >= 8 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70,
  'audio/x-m4a': (b) => b.length >= 8 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70,
  // RIFF....WAVE
  'audio/wav': (b) => b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WAVE',
  'video/mp4': (b) => b.length >= 8 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70,
}

function isOle(b: Buffer): boolean {
  return (
    b.length >= 8 &&
    b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0 &&
    b[4] === 0xa1 && b[5] === 0xb1 && b[6] === 0x1a && b[7] === 0xe1
  )
}

function isZip(b: Buffer): boolean {
  return b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 0x03 || b[2] === 0x05 || b[2] === 0x07)
}

function isWebm(b: Buffer): boolean {
  return b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3
}

/**
 * Returns true only if `declaredMimeType` is a known type in this module's
 * allowlist AND the file's actual bytes match that type's signature. Unknown
 * MIME types are rejected outright (callers should already be filtering
 * against grievance_settings.allowed_file_types before calling this).
 */
export function matchesFileSignature(buffer: Buffer, declaredMimeType: string): boolean {
  const check = SIGNATURES[declaredMimeType]
  if (!check) return false
  return check(buffer)
}

/** True when the bytes look like text (no NUL bytes in the first 8 KB); used for txt/csv/html. */
export function looksLikeText(buffer: Buffer): boolean {
  const head = buffer.subarray(0, 8192)
  for (let i = 0; i < head.length; i++) if (head[i] === 0) return false
  return true
}

/** True for a ZIP container (xlsx/docx/pptx/zip). */
export function looksLikeZip(buffer: Buffer): boolean {
  return isZip(buffer)
}

const TEXT_TYPES = new Set(['text/plain', 'text/csv', 'text/html', 'application/xhtml+xml'])
const ZIP_TYPES = new Set([
  'application/zip',
  'application/x-zip-compressed',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
])
const EXTRA_SIGNATURES: Record<string, SignatureCheck> = {
  'image/jpg': SIGNATURES['image/jpeg'],
  'image/gif': (b) => b.length >= 6 && (b.toString('ascii', 0, 6) === 'GIF87a' || b.toString('ascii', 0, 6) === 'GIF89a'),
  'application/vnd.ms-powerpoint': (b) => isOle(b),
  'audio/x-wav': SIGNATURES['audio/wav'],
  'audio/wave': SIGNATURES['audio/wav'],
}

/**
 * Magic-byte check for general upload endpoints (wider type list than the grievance allowlist):
 * the declared MIME type must be one we know and the leading bytes must match it. Parameters
 * after `;` (codecs) are ignored.
 */
export function matchesUploadSignature(buffer: Buffer, declaredMimeType: string): boolean {
  const mime = (declaredMimeType || '').split(';')[0].trim().toLowerCase()
  if (TEXT_TYPES.has(mime)) return looksLikeText(buffer)
  if (ZIP_TYPES.has(mime)) return isZip(buffer)
  const extra = EXTRA_SIGNATURES[mime]
  if (extra) return extra(buffer)
  return matchesFileSignature(buffer, mime)
}
