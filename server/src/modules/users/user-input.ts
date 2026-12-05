import { z } from 'zod'
import { organizationAccountRoles } from '../../engines'

/** Normalize account and tenant input consistently across admin routes. */
export const name = z.string().trim().min(2).max(100)
export const email = z.string().trim().email().max(254).transform(value => value.toLowerCase())
export const password = z.string().min(10).refine(value => Buffer.byteLength(value) <= 72, 'Password exceeds 72 bytes.')
export const organizationSlug = z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9-]{1,49}$/, 'Enter a valid organization code.')
export const accountInput = z.object({ name, email, password })
export const userInput = accountInput.extend({ role: z.enum(organizationAccountRoles) })
