import { bcryptRounds, type AuthConfig } from '../../config/env'
import type { Express } from 'express'
import type { Request } from 'express'
import { z } from 'zod'
import { HttpError } from '../../common/errors/http-error'
import { Organization, User } from '../../common/database/models'
import { email, name, organizationSlug, password } from '../users/user-input'
import { endSession, passwordHash, profile, refreshSession, setSession, verifyPassword } from './auth.service'

const signupInput = z.object({ name, email, password, organizationCode: organizationSlug }).strict()

/** Register signup, sign-in, refresh, and sign-out before access-token middleware. */
export function registerAuthRoutes(app: Express, auth: AuthConfig) {
  // Match the configured bcrypt work factor for unknown accounts.
  const dummyHash = '$2b$' + String(bcryptRounds()).padStart(2, '0') + '$C6UzMDM.H6dfI/f/IKcEe.9.AO7i0vPzEw5zFqFTAlYbj35ofX1QW'
  const attempts = new Map<string, { count: number; expires: number }>()
  function limitAuthAttempts(req: Request, kind: 'login' | 'signup', limit: number) {
    const now = Date.now()
    for (const [key, value] of attempts) if (value.expires <= now) attempts.delete(key)
    const key = kind + ':' + (req.ip || 'local')
    const attempt = attempts.get(key) ?? { count: 0, expires: now + 15 * 60_000 }
    if (attempt.count >= limit) throw new HttpError(429, 'Too many attempts. Try again later.')
    attempt.count++
    attempts.set(key, attempt)
  }
  app.post('/api/signup', async (req, res) => {
    limitAuthAttempts(req, 'signup', 12)
    const input = signupInput.parse(req.body)
    const org = await Organization.findOne({ slug: input.organizationCode }).select('_id').lean()
    if (!org) throw new HttpError(422, 'Organization code was not found. Check the code from your insurer.')
    const account = await User.create({
      orgId: org._id, name: input.name, email: input.email,
      passwordHash: await passwordHash(input.password), role: 'Customer', active: true,
    })
    await setSession(res, account, auth)
    res.status(201).json(profile(account))
  })
  app.post('/api/session', async (req, res) => {
    limitAuthAttempts(req, 'login', 30)
    const input = z.object({ email, password: z.string().min(1).max(128) }).parse(req.body)
    const user = await User.findOne({ email: input.email, active: true }).select('+passwordHash').lean()
    // A dummy hash keeps unknown-account lookups on the password-verification path.
    const valid = await verifyPassword(input.password, user?.passwordHash ?? dummyHash)
    if (!user || !valid) throw new HttpError(401, 'Email or password is incorrect.')
    await setSession(res, user, auth)
    res.json(profile(user))
  })
  app.post('/api/session/refresh', async (req, res) => { await refreshSession(req, res, auth); res.sendStatus(204) })
  app.delete('/api/session', async (req, res) => { await endSession(req, res, auth); res.sendStatus(204) })
}
