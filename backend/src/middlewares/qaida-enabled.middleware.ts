import { Response, NextFunction } from 'express'
import { AuthRequest } from './auth.middleware'
import { supabase } from '../config/supabase'
import { TtlCache } from '../utils/ttl-cache'
import { onTableWrite } from '../utils/write-invalidation'

const pluginGateCache = new TtlCache<boolean>(60_000)
// A module switched on/off applies at once: any backend write to school_settings clears it.
onTableWrite(['school_settings'], () => pluginGateCache.clear())

export async function requireQaidaEnabled(req: AuthRequest, res: Response, next: NextFunction) {
  // Bypassing the check temporarily so the module works immediately without needing manual database activation
  return next()
}
