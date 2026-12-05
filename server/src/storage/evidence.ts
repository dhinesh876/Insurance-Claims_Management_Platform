import multer from 'multer'

/** Limit upload memory and validate the file signature before storing private evidence. */
export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 2, parts: 4 } })

export function fileType(buffer: Buffer) {
  if (buffer.subarray(0,5).toString() === '%PDF-') return 'application/pdf'
  if (buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png'
  if (buffer.subarray(0,3).equals(Buffer.from([255,216,255]))) return 'image/jpeg'
  return undefined
}
