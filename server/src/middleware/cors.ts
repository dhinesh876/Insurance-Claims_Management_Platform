import cors from 'cors'
import type { Request } from 'express'
import { HttpError } from '../common/errors/http-error'

const defaultOrigins = [
  'https://dhinesh876.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5174',
  'http://10.26.53.182:5173',
  'capacitor://localhost',
  'https://localhost',
  'http://localhost',
  'http://localhost:5000',
  'http://localhost:8000',
  'http://localhost:500',
]

/** Use an exact origin allowlist and permit the application’s own origin. */
export function apiCors() {
  const configuredOrigins = process.env.CORS_ORIGINS?.split(',').map(origin => origin.trim()).filter(Boolean)
  const allowedOrigins = new Set(configuredOrigins?.length ? configuredOrigins : defaultOrigins)
  if (process.env.CLIENT_URL) allowedOrigins.add(new URL(process.env.CLIENT_URL).origin)
  return cors<Request>((req, callback) => {
    const origin = req.get('Origin')
    const host = req.get('Host')
    const sameOrigin = host && (origin === `${req.protocol}://${host}` ||
      (process.env.COOKIE_SECURE === 'true' && origin === `https://${host}`))
    if (origin && !sameOrigin && !allowedOrigins.has(origin)) {
      callback(new HttpError(403, 'Origin is not allowed by CORS.'))
      return
    }
    callback(null, {
      origin: origin ?? false,
      credentials: true,
      allowedHeaders: ['Content-Type', 'X-ClaimFlow'],
    })
  })
}
