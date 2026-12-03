import { z } from 'zod'
import { uuid } from './common.schemas'

/** POST /api/credentials/bulk-get-or-create (an empty list stays a valid no-op). */
export const bulkGetCredentialsSchema = z.object({
  profile_ids: z.array(uuid).max(5000, 'at most 5000 profiles per request').optional(),
})
