import { mkdtemp, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { authConfig, bcryptRounds, defaultSlaHours, mongoUri, serverPort, uploadConfig } from '../../src/config/env'
import { fileType, readEvidence, removeStoredEvidence, storeEvidence } from '../../src/storage/evidence'
import { png } from '../fixtures/claim'

afterEach(() => vi.unstubAllEnvs())

it('validates modern authentication settings and supports the legacy key', () => {
  for (const [key,value] of Object.entries({
    MONGO_URI:'mongodb+srv://new.example/claims', MONGODB_URI:'mongodb://old.example/claims',
    JWT_ACCESS_SECRET:'a'.repeat(32), JWT_REFRESH_SECRET:'r'.repeat(32),
    JWT_ACCESS_EXPIRES_IN:'20m', JWT_REFRESH_EXPIRES_IN:'5d',
    PORT:'5000', BCRYPT_SALT_ROUNDS:'10', DEFAULT_SLA_HOURS:'48',
  })) vi.stubEnv(key,value)
  expect(authConfig()).toEqual({ accessSecret:'a'.repeat(32), refreshSecret:'r'.repeat(32), accessSeconds:1200, refreshSeconds:432000 })
  expect(mongoUri()).toBe('mongodb+srv://new.example/claims')
  expect([serverPort(), bcryptRounds(), defaultSlaHours()]).toEqual([5000, 10, 48])
  vi.stubEnv('JWT_ACCESS_SECRET', '')
  vi.stubEnv('JWT_REFRESH_SECRET', '')
  vi.stubEnv('JWT_SECRET', 'l'.repeat(32))
  expect(authConfig().refreshSecret).toBe('l'.repeat(32))
})

it('uses private disk storage and checks extension and file type', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'claimflow-evidence-'))
  vi.stubEnv('UPLOAD_DIR', directory)
  vi.stubEnv('MAX_FILE_SIZE_MB', '5')
  vi.stubEnv('ALLOWED_FILE_TYPES', 'image/png')
  const key = 'a'.repeat(24)
  try {
    expect(uploadConfig().maxMb).toBe(5)
    expect(fileType({ buffer:png, mimetype:'image/png', originalname:'evidence.png' })).toBe('image/png')
    expect(fileType({ buffer:png, mimetype:'image/png', originalname:'evidence.pdf' })).toBeUndefined()
    expect(await storeEvidence(key, png)).toEqual({ storageKey:key })
    expect(await readEvidence(key)).toEqual(png)
  } finally {
    await removeStoredEvidence(key)
    await rmdir(directory)
  }
})
