import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { z } from 'zod'

const secretSchema = z.string().min(32).refine(value => !value.startsWith('change_me_'), 'Replace the example secret.')
const availableMimeTypes = ['application/pdf', 'image/jpeg', 'image/png'] as const
const durationUnits = { s: 1, m: 60, h: 3600, d: 86400 } as const

function duration(name: string, fallback: string) {
  const value = process.env[name] ?? fallback
  const parsed = /^(\d+)([smhd])$/.exec(value)
  if (!parsed) throw new Error(name + ' must use a duration such as 15m or 7d.')
  const seconds = Number(parsed[1]) * durationUnits[parsed[2] as keyof typeof durationUnits]
  if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 365 * 86400) throw new Error(name + ' is out of range.')
  return seconds
}
function integer(name: string, fallback: number, min: number, max: number) {
  const result = z.coerce.number().int().min(min).max(max).safeParse(process.env[name] ?? fallback)
  if (!result.success) throw new Error(name + ' must be an integer between ' + min + ' and ' + max + '.')
  return result.data
}

/** Resolve the documented Atlas key and the previous project's key. */
export function mongoUri() { return process.env.MONGO_URI || process.env.MONGODB_URI }
export function serverPort() { return integer('PORT', 5000, 1, 65535) }
export function bcryptRounds() { return integer('BCRYPT_SALT_ROUNDS', 10, 10, 15) }
export function defaultSlaHours() { return integer('DEFAULT_SLA_HOURS', 72, 1, 8760) }
export function seedPassword() { return process.env.SEED_DEFAULT_PASSWORD || process.env.DEMO_PASSWORD }

export interface AuthConfig {
  accessSecret: string
  refreshSecret: string
  accessSeconds: number
  refreshSeconds: number
}

/** Validate both signing keys and keep the old single-key setup usable during migration. */
export function authConfig(): AuthConfig {
  const access = process.env.JWT_ACCESS_SECRET
  const refresh = process.env.JWT_REFRESH_SECRET
  if (Boolean(access) !== Boolean(refresh) || (access && access === refresh)) {
    throw new Error('Set distinct JWT_ACCESS_SECRET and JWT_REFRESH_SECRET values.')
  }
  const accessKey = secretSchema.safeParse(access || process.env.JWT_SECRET)
  const refreshKey = secretSchema.safeParse(refresh || process.env.JWT_SECRET)
  if (!accessKey.success || !refreshKey.success) throw new Error('Set JWT signing secrets of at least 32 characters.')
  const accessSeconds = duration('JWT_ACCESS_EXPIRES_IN', '15m')
  const refreshSeconds = duration('JWT_REFRESH_EXPIRES_IN', '7d')
  if (accessSeconds >= refreshSeconds) throw new Error('The refresh token must outlive the access token.')
  return { accessSecret: accessKey.data, refreshSecret: refreshKey.data, accessSeconds, refreshSeconds }
}

/** Resolve private uploads relative to the server folder, independent of the working directory. */
export function uploadConfig() {
  const directory = process.env.UPLOAD_DIR?.trim()
  const maxMb = integer('MAX_FILE_SIZE_MB', directory ? 5 : 2, 1, 20)
  if (!directory && maxMb > 2) throw new Error('Set UPLOAD_DIR for files over 2 MB.')
  const allowedTypes = (process.env.ALLOWED_FILE_TYPES ?? availableMimeTypes.join(',')).split(',').map(value => value.trim())
  if (!z.array(z.enum(availableMimeTypes)).min(1).safeParse(allowedTypes).success) {
    throw new Error('ALLOWED_FILE_TYPES must list PDF, JPEG, or PNG MIME types.')
  }
  return {
    directory: directory && path.resolve(fileURLToPath(new URL('../../', import.meta.url)), directory),
    maxMb,
    allowedTypes: new Set(allowedTypes),
  }
}
