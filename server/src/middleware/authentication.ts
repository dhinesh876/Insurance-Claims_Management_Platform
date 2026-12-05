import type { AuthConfig } from '../config/env'
import type { RequestHandler } from 'express'
import { authenticate } from '../modules/auth/auth.service'
import { HttpError } from '../common/errors/http-error'
import { user } from './authorization'

/** Load the active user and session before protected routes run. */
export const requireSession = (auth: AuthConfig): RequestHandler => async (req, res, next) => {
  res.locals.user = await authenticate(req, auth)
  next()
}

/** Allow temporary credentials only for session and password recovery actions. */
export const requirePermanentPassword: RequestHandler = (_req, res, next) => {
  if (user(res).mustChangePassword) {
    next(new HttpError(403, 'Change your temporary password before using ClaimFlow.'))
    return
  }
  next()
}
