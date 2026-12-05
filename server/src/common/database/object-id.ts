import { z } from 'zod'

/** Validate request IDs before passing them into MongoDB queries. */
export const objectId = z.string().regex(/^[a-f0-9]{24}$/)
