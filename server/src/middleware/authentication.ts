import type { AuthConfig } from '../config/env'
import type { RequestHandler } from 'express'
import { authenticate } from '../modules/auth/auth.service'

/** Load the active user and session before protected routes run. */
export const requireSession = (auth: AuthConfig): RequestHandler => async (req, res, next) => {
  res.locals.user = await authenticate(req, auth)
  next()
}
