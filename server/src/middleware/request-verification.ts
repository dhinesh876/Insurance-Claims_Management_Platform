import type { RequestHandler } from 'express'
import { HttpError } from '../common/errors/http-error'

/** Require the custom header for browser mutations using cookie authentication. */
export const verifyMutationRequest: RequestHandler = (req, _res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('X-ClaimFlow') !== '1') return next(new HttpError(403, 'Request verification failed.'))
    next()
}
