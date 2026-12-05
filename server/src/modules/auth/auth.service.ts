import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { createHash, randomUUID } from 'node:crypto'
import { Types } from 'mongoose'
import type { Request, Response } from 'express'
import { Session, User, type Account } from '../../common/database/models'
import { bcryptRounds, type AuthConfig } from '../../config/env'
import { HttpError } from '../../common/errors/http-error'

export function passwordHash(password: string) { return bcrypt.hash(password, bcryptRounds()) }
export function verifyPassword(password: string, hash: string) { return bcrypt.compare(password, hash) }
export function profile(user: Account) {
  return {
    id: String(user._id), orgId: user.orgId && String(user.orgId), name: user.name, email: user.email,
    role: user.role, mustChangePassword: Boolean(user.mustChangePassword),
  }
}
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
function writeTokens(res: Response, auth: AuthConfig, userId: string, id: string, refresh: string, remaining: number) {
  const lifetime = Math.min(auth.accessSeconds, remaining)
  res.cookie(cookieName('access'), signToken(auth.accessSecret, 'access', userId, id, lifetime), { ...cookieOptions('access'), maxAge: lifetime * 1000 })
  res.cookie(cookieName('refresh'), refresh, { ...cookieOptions('refresh'), maxAge: remaining * 1000 })
}
const expired = () => new HttpError(401, 'Your session has expired. Sign in again.')

/** Store the refresh token digest and return both JWTs as HTTP-only cookies. */
export async function setSession(res: Response, user: Account, auth: AuthConfig) {
  const id = new Types.ObjectId()
  const userId = String(user._id)
  const refresh = signToken(auth.refreshSecret, 'refresh', userId, String(id), auth.refreshSeconds)
  await Session.create({
    _id: id, userId, refreshDigest: digest(refresh), expiresAt: new Date(Date.now() + auth.refreshSeconds * 1000),
    credentialVersion: user.credentialVersion ?? 0,
  })
  writeTokens(res, auth, userId, String(id), refresh, auth.refreshSeconds)
}
/** Rotate a refresh token once by matching its current digest before replacing it. */
export async function refreshSession(req: Request, res: Response, auth: AuthConfig) {
  const token = readToken(req, auth.refreshSecret, 'refresh')
  if (!token) throw expired()
  const filter = { _id: token.id, userId: token.userId, refreshDigest: digest(token.raw), expiresAt: { $gt: new Date() } }
  const [session, user] = await Promise.all([
    Session.findOne(filter).lean(),
    User.findOne({ _id: token.userId, active: true }, { credentialVersion: 1 }).lean(),
  ])
  if (!session || !user || (session.credentialVersion ?? 0) !== (user.credentialVersion ?? 0)) throw expired()
  const remaining = Math.floor((session.expiresAt.getTime() - Date.now()) / 1000)
  if (remaining < 1) throw expired()
  const refresh = signToken(auth.refreshSecret, 'refresh', token.userId, token.id, remaining)
  const rotated = await Session.updateOne(filter, { $set: { refreshDigest: digest(refresh) } })
  if (!rotated.modifiedCount) throw expired()
  writeTokens(res, auth, token.userId, token.id, refresh, remaining)
}
/** Revoke the server-side session and clear both cookies on logout. */
export async function endSession(req: Request, res: Response, auth: AuthConfig) {
  const token = readToken(req, auth.refreshSecret, 'refresh', true) ?? readToken(req, auth.accessSecret, 'access', true)
  if (token) await Session.deleteOne({ _id: token.id, userId: token.userId })
  for (const kind of ['access', 'refresh'] as const) res.clearCookie(cookieName(kind), cookieOptions(kind))
}
/** Resolve an access JWT to an active account and an unrevoked session. */
export async function authenticate(req: Request, auth: AuthConfig) {
  const token = readToken(req, auth.accessSecret, 'access')
  if (!token) throw expired()
  const [session, user] = await Promise.all([
    Session.findOne({ _id: token.id, userId: token.userId, expiresAt: { $gt: new Date() } }, { credentialVersion: 1 }).lean(),
    User.findOne({ _id: token.userId, active: true }).lean(),
  ])
  if (!session || !user || (session.credentialVersion ?? 0) !== (user.credentialVersion ?? 0)) throw expired()
  return user
}

/** Verify the current password and invalidate every session issued before this change. */
export async function changePassword(actor: Account, currentPassword: string, newPassword: string) {
  const account = await User.findOne({ _id: actor._id, active: true }).select('+passwordHash').lean()
  if (!account || (account.credentialVersion ?? 0) !== (actor.credentialVersion ?? 0)) throw expired()
  if (!await verifyPassword(currentPassword, account.passwordHash)) throw new HttpError(422, 'The current password is incorrect.')
  const updated = await User.findOneAndUpdate(
    { _id: actor._id, active: true, passwordHash: account.passwordHash },
    { $set: { passwordHash: await passwordHash(newPassword), mustChangePassword: false }, $inc: { credentialVersion: 1 } },
    { new: true },
  ).lean()
  if (!updated) throw new HttpError(409, 'Your password changed in another request. Sign in again.')
  return updated
}
