import type { Response } from 'express'
import type { Role } from '../engines'
import type { Account } from '../common/database/models'
import { HttpError } from '../common/errors/http-error'

/** Read the account inserted by the authentication middleware for this request. */
export const user = (res: Response) => res.locals.user as Account

/** Enforce a route-specific role allowlist after authentication. */
export const requireRole = (user: Account, ...roles: Role[]) => {
  if (!roles.includes(user.role)) throw new HttpError(403, 'You do not have permission for this action.')
}

/** Derive the tenant from the signed-in account for every organization-scoped query. */
export function organization(user: Account) {
  if (!user.orgId || user.role === 'Super Admin') throw new HttpError(403, 'This action requires an organization account.')
  return user.orgId
}
