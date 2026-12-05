import { bcryptRounds, type AuthConfig } from '../../config/env'
import type { Express } from 'express'
import { z } from 'zod'
import { HttpError } from '../../common/errors/http-error'
import { User } from '../../common/database/models'
import { email, password } from '../users/user-input'
import { requireSession } from '../../middleware/authentication'
import { user } from '../../middleware/authorization'
import { authenticate, changePassword, endSession, profile, refreshSession, setSession, verifyPassword } from './auth.service'

const passwordChangeInput = z.object({
  currentPassword: z.string().min(1).refine(value => Buffer.byteLength(value) <= 72, 'Password exceeds 72 bytes.'),
  newPassword: password,
}).refine(input => input.currentPassword !== input.newPassword, 'Choose a password different from the current one.')

/** Register session and password actions before regular workspace access checks. */
export function registerAuthRoutes(app: Express, auth: AuthConfig) {
  // Match the configured bcrypt work factor for unknown accounts.
  const dummyHash = '$2b$' + String(bcryptRounds()).padStart(2, '0') + '$C6UzMDM.H6dfI/f/IKcEe.9.AO7i0vPzEw5zFqFTAlYbj35ofX1QW'
  const attempts = new Map<string, { count: number; expires: number }>()
  function limitAuthAttempts(key: string, limit: number) {
    const now = Date.now()
    for (const [key, value] of attempts) if (value.expires <= now) attempts.delete(key)
    const attempt = attempts.get(key) ?? { count: 0, expires: now + 15 * 60_000 }
    if (attempt.count >= limit) throw new HttpError(429, 'Too many attempts. Try again later.')
    attempt.count++
    attempts.set(key, attempt)
  }
  app.post('/api/session', async (req, res) => {
    limitAuthAttempts('login:' + (req.ip || 'local'), 30)
    const input = z.object({ email, password: z.string().min(1).max(128) }).parse(req.body)
    const user = await User.findOne({ email: input.email, active: true }).select('+passwordHash').lean()
    // A dummy hash keeps unknown-account lookups on the password-verification path.
    const valid = await verifyPassword(input.password, user?.passwordHash ?? dummyHash)
    if (!user || !valid) throw new HttpError(401, 'Email or password is incorrect.')
    await setSession(res, user, auth)
    res.json(profile(user))
  })
  // A browser opening the app may be signed in, eligible to refresh, or simply signed out.
  app.post('/api/session/restore', async (req, res) => {
    try {
      res.json(profile(await authenticate(req, auth)))
    } catch (error) {
      if (!(error instanceof HttpError && error.status === 401)) throw error
      try {
        res.json(profile(await refreshSession(req, res, auth)))
      } catch (refreshError) {
        if (!(refreshError instanceof HttpError && refreshError.status === 401)) throw refreshError
        res.json(null)
      }
    }
  })
  app.patch('/api/session/password', requireSession(auth), async (req, res) => {
    const actor = user(res)
    limitAuthAttempts('password:' + actor._id, 10)
    const input = passwordChangeInput.parse(req.body)
    const updated = await changePassword(actor, input.currentPassword, input.newPassword)
    await setSession(res, updated, auth)
    res.json(profile(updated))
  })
  app.post('/api/session/refresh', async (req, res) => { await refreshSession(req, res, auth); res.sendStatus(204) })
  app.delete('/api/session', async (req, res) => { await endSession(req, res, auth); res.sendStatus(204) })
}
