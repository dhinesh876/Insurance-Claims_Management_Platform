import type { Express } from 'express'
import { user } from '../../middleware/authorization'
import { Claim } from '../../common/database/models'
import { scoped } from '../claims/claims.service'

/** Build the notification feed from audit events addressed to this user. */
export function registerNotificationsRoutes(app: Express) {
  app.get('/api/notifications', async (_req, res) => {
    const actor = user(res)
    const audience = actor.role === 'Customer' ? { 'audit.customer': true } : { 'audit.recipientId': actor._id }
    res.json(await Claim.aggregate([
      { $match: scoped(actor) }, { $unwind: '$audit' }, { $match: audience }, { $sort: { 'audit.at': -1 } }, { $limit: 25 },
      { $project: { _id: 0, claimId: '$_id', number: 1, event: '$audit' } },
    ]))
  })
}
