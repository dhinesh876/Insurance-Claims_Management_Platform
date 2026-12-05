import multer from 'multer'
import path from 'node:path'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { uploadConfig } from '../config/env'
import { log } from '../config/logger'

/** Limit upload memory and validate the file signature before storing private evidence. */
export function evidenceUpload() {
  return multer({ storage: multer.memoryStorage(), limits: { fileSize: uploadConfig().maxMb * 1024 * 1024, files: 1, fields: 2, parts: 4 } })
}

const extensions: Record<string, string[]> = {
  'application/pdf': ['.pdf'], 'image/png': ['.png'], 'image/jpeg': ['.jpg', '.jpeg'],
}

export function fileType(file: Pick<Express.Multer.File, 'buffer' | 'mimetype' | 'originalname'>) {
  const buffer = file.buffer
  const type = buffer.subarray(0,5).toString() === '%PDF-' ? 'application/pdf'
    : buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? 'image/png'
    : buffer.subarray(0,3).equals(Buffer.from([255,216,255])) ? 'image/jpeg' : undefined
  const extension = path.extname(file.originalname).toLowerCase()
  if (type && type === file.mimetype && uploadConfig().allowedTypes.has(type) && extensions[type].includes(extension)) return type
}

function privatePath(key: string) {
  const directory = uploadConfig().directory
  if (!directory || !/^[a-f0-9]{24}$/.test(key)) throw new Error('Private evidence storage is unavailable.')
  return path.join(directory, key)
}

/** Store new evidence privately while retaining compatibility with existing embedded bytes. */
export async function storeEvidence(key: string, data: Buffer) {
  if (!uploadConfig().directory) return { data }
  const file = privatePath(key)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, data, { flag: 'wx', mode: 0o600 })
  return { storageKey: key }
}

export async function readEvidence(key: string) {
  try { return await readFile(privatePath(key)) }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
}

export async function removeStoredEvidence(key?: string) {
  if (!key) return
  try { await rm(privatePath(key), { force: true }) }
  catch (error) { log('warn', 'Could not clean up a private evidence file.', error) }
}
