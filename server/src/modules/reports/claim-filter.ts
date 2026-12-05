import { z } from 'zod'
import { statuses } from '../../engines'
import { type Account } from '../../common/database/models'
import { scoped } from '../claims/claims.service'

/** Share filter semantics between the claims list and dashboard totals. */
const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value)
export const filters = z.object({
  q: z.string().max(100).optional(), status: z.enum(statuses).optional(), type: z.string().max(100).optional(),
  from: dateString.optional(), to: dateString.optional(), mine: z.enum(['true','false']).optional(),
  page: z.coerce.number().int().positive().max(1000).default(1), size: z.coerce.number().int().positive().max(100).default(12),
  sort: z.enum(['recent','oldest','amount','deadline']).default('recent'),
})
export function claimFilter(user: Account, query: z.infer<typeof filters>, includeDraft = true) {
  const createdAt = { ...(query.from && { $gte: new Date(query.from) }), ...(query.to && { $lt: new Date(Date.parse(query.to) + 86_400_000) }) }
  const match = { ...scoped(user) } as Record<string, unknown>
  if (user.role !== 'Customer' || !includeDraft) match.status = { $ne: 'Draft' }
  if (query.status && (query.status !== 'Draft' || user.role === 'Customer' && includeDraft)) match.status = query.status
  if (query.status === 'Draft' && (user.role !== 'Customer' || !includeDraft)) match._id = null
  if (query.type) match.insuranceType = query.type
  if (query.mine === 'true') match.assignedTo = user._id
  if (Object.keys(createdAt).length) match.createdAt = createdAt
  if (query.q) {
    const expression = new RegExp(query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
    match.$or = [{ number: expression }, { productName: expression }, { insuranceType: expression }]
  }
  return match
}
