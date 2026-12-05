import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { createHash, randomUUID } from 'node:crypto'
import { Types } from 'mongoose'
import type { Request, Response } from 'express'
import type { Role } from '../shared/engines'
import { Session, User, type Account } from './models'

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
const accessSeconds = 15 * 60
const refreshSeconds = 7 * 24 * 60 * 60
const issuer = 'claimflow'
const cookiePath = { access: '/', refresh: '/api/session' }
const objectId = /^[a-f0-9]{24}$/
type TokenKind = keyof typeof cookiePath
const cookieName = (kind: TokenKind) => 'claimflow_' + kind
const digest = (token: string) => createHash('sha256').update(token).digest('hex')
const cookieOptions = (kind: TokenKind) => ({
  httpOnly: true,
  sameSite: process.env.COOKIE_SECURE === 'true' && process.env.COOKIE_SAME_SITE === 'none' ? 'none' as const : 'strict' as const,
  secure: process.env.COOKIE_SECURE === 'true',
  path: cookiePath[kind],
})
function readToken(req: Request, secret: string, kind: TokenKind, ignoreExpiration = false) {
  const prefix = cookieName(kind) + '='
  const raw = req.headers.cookie?.split(';').map(item => item.trim()).find(item => item.startsWith(prefix))?.slice(prefix.length)
  if (!raw) return
  try {
    const payload = jwt.verify(raw, secret, { algorithms: ['HS256'], issuer, audience: kind, ignoreExpiration })
    if (typeof payload !== 'string' && typeof payload.sub === 'string' && objectId.test(payload.sub) && typeof payload.sid === 'string' && objectId.test(payload.sid)) {
      return { userId: payload.sub, id: payload.sid, raw }
    }
  } catch {
    return
  }
}
function signToken(secret: string, kind: TokenKind, userId: string, id: string, seconds: number) {
  return jwt.sign({ sid: id }, secret, { algorithm: 'HS256', issuer, audience: kind, subject: userId, jwtid: randomUUID(), expiresIn: seconds })
}
function writeTokens(res: Response, secret: string, userId: string, id: string, refresh: string, remaining: number) {
  const lifetime = Math.min(accessSeconds, remaining)
  res.cookie(cookieName('access'), signToken(secret, 'access', userId, id, lifetime), { ...cookieOptions('access'), maxAge: lifetime * 1000 })
  res.cookie(cookieName('refresh'), refresh, { ...cookieOptions('refresh'), maxAge: remaining * 1000 })
}
const expired = () => new HttpError(401, 'Your session has expired. Sign in again.')

export async function setSession(res: Response, user: Account, secret: string) {
  const id = new Types.ObjectId()
  const userId = String(user._id)
  const refresh = signToken(secret, 'refresh', userId, String(id), refreshSeconds)
  await Session.create({ _id: id, userId, refreshDigest: digest(refresh), expiresAt: new Date(Date.now() + refreshSeconds * 1000) })
  writeTokens(res, secret, userId, String(id), refresh, refreshSeconds)
}
export async function refreshSession(req: Request, res: Response, secret: string) {
  const token = readToken(req, secret, 'refresh')
  if (!token) throw expired()
  const filter = { _id: token.id, userId: token.userId, refreshDigest: digest(token.raw), expiresAt: { $gt: new Date() } }
  const session = await Session.findOne(filter).lean()
  if (!session || !await User.exists({ _id: token.userId, active: true })) throw expired()
  const remaining = Math.floor((session.expiresAt.getTime() - Date.now()) / 1000)
  if (remaining < 1) throw expired()
  const refresh = signToken(secret, 'refresh', token.userId, token.id, remaining)
  const rotated = await Session.updateOne(filter, { $set: { refreshDigest: digest(refresh) } })
  if (!rotated.modifiedCount) throw expired()
  writeTokens(res, secret, token.userId, token.id, refresh, remaining)
}
export async function endSession(req: Request, res: Response, secret: string) {
  const token = readToken(req, secret, 'refresh', true) ?? readToken(req, secret, 'access', true)
  if (token) await Session.deleteOne({ _id: token.id, userId: token.userId })
  for (const kind of ['access', 'refresh'] as const) res.clearCookie(cookieName(kind), cookieOptions(kind))
}
export async function authenticate(req: Request, secret: string) {
  const token = readToken(req, secret, 'access')
  if (!token) throw expired()
  const [session, user] = await Promise.all([
    Session.exists({ _id: token.id, userId: token.userId, expiresAt: { $gt: new Date() } }),
    User.findOne({ _id: token.userId, active: true }).lean(),
  ])
  if (!session || !user) throw expired()
  return user
}

