import { z } from 'zod'
import { optStr, reqStr, scopeIds } from './common.schemas'

// Multipart text fields next to the workbook upload (multer parses them into req.body as strings).
export const importValidateFieldsSchema = z.object({ ...scopeIds })

export const importCommitSchema = z.object({
  ...scopeIds,
  token: reqStr(512),
  original_filename: optStr(255),
})

