import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import type { Request, Response } from 'express'
import type { Role } from '../shared/engines'
import { User, type Account } from './models'

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: Record<string, string>) { super(message) }
}
export const requireRole = (user: Account, ...roles: Role[]) => {
  if (!roles.includes(user.role)) throw new HttpError(403, 'You do not have permission for this action.')
}
export function organization(user: Account) {
  if (!user.orgId || user.role === 'Super Admin') throw new HttpError(403, 'This action requires an organization account.')
  return user.orgId
}
export function passwordHash(password: string) { return bcrypt.hash(password, 12) }
export function verifyPassword(password: string, hash: string) { return bcrypt.compare(password, hash) }
export function profile(user: Account) {
  return { id: String(user._id), orgId: user.orgId && String(user.orgId), name: user.name, email: user.email, role: user.role }
}
export function setSession(res: Response, user: Account, secret: string) {
  const token = jwt.sign({}, secret, { algorithm: 'HS256', subject: String(user._id), expiresIn: '8h' })
  res.cookie('claimflow_session', token, { httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === 'true', maxAge: 28_800_000, path: '/' })
}
export async function authenticate(req: Request, secret: string) {
  const token = req.headers.cookie?.split(';').map(item => item.trim()).find(item => item.startsWith('claimflow_session='))?.slice(18)
  if (!token) throw new HttpError(401, 'Sign in to continue.')
  let subject: string | undefined
  try {
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'] })
    if (typeof payload !== 'string') subject = payload.sub
  } catch {
    throw new HttpError(401, 'Your session has expired.')
  }
  const user = subject && /^[a-f0-9]{24}$/.test(subject) ? await User.findOne({ _id: subject, active: true }).lean() : null
  if (!user) throw new HttpError(401, 'Your account is unavailable.')
  return user
}

