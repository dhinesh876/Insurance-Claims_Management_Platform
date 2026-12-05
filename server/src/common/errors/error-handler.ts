import type { ErrorRequestHandler } from 'express'
import multer from 'multer'
import { ZodError } from 'zod'
import { log } from '../../config/logger'
import { uploadConfig } from '../../config/env'
import { HttpError } from './http-error'

/** Translate known validation, upload, and database errors into the API response format. */
export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    if (error instanceof HttpError) { res.status(error.status).json({ error: error.message, details: error.details }); return }
    if (error instanceof ZodError) { res.status(422).json({ error: error.issues[0]?.message ?? 'Invalid input.' }); return }
    if (error instanceof multer.MulterError) { res.status(422).json({ error: 'Upload a single file no larger than ' + uploadConfig().maxMb + ' MB.' }); return }
    const code = (error as { code?: number; status?: number })?.code
    if (code === 11000) { res.status(409).json({ error: 'This name or email is already in use.' }); return }
    const status = (error as { status?: number })?.status
    if (status === 400 || status === 413) { res.status(status).json({ error: status === 413 ? 'The request is too large.' : 'Invalid request body.' }); return }
    log('error', 'API request failed.', error)
    res.status(500).json({ error: 'ClaimFlow could not complete this request.' })
}
