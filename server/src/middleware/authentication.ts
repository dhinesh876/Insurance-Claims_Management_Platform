import type { RequestHandler } from 'express'
import { authenticate } from '../modules/auth/auth.service'

/** Load the active user and session before protected routes run. */
export const requireSession = (secret: string): RequestHandler => async (req, res, next) => {
  res.locals.user = await authenticate(req, secret)
  next()
}
