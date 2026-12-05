import type { Express } from 'express'
import { user } from '../../middleware/authorization'
import { Claim } from '../../common/database/models'
import { claimFilter, filters } from '../reports/claim-filter'

/** Build tenant-scoped dashboard counts, product totals, and upcoming deadlines. */
export function registerDashboardRoutes(app: Express) {
  app.get('/api/dashboard', async (req, res) => {
    const match = claimFilter(user(res), filters.parse(req.query), false)
    const now = new Date()
    const outcome = { $cond: [{ $and: [{ $ne: [{ $ifNull: ['$submittedAt', null] }, null] }, { $ne: [{ $ifNull: ['$decidedAt', null] }, null] }] }, { $divide: [{ $subtract: ['$decidedAt', '$submittedAt'] }, 3600000] }, null] }
    const [report] = await Claim.aggregate([
      { $match: match },
      { $facet: {
        metrics: [{ $group: {
          _id: null, total: { $sum: 1 }, pending: { $sum: { $cond: [{ $in: ['$status', ['Pending','Needs information']] }, 1, 0] } },
          approved: { $sum: { $cond: [{ $eq: ['$status','Approved'] }, 1, 0] } }, rejected: { $sum: { $cond: [{ $eq: ['$status','Rejected'] }, 1, 0] } },
          requested: { $sum: '$amount' }, approvedAmount: { $sum: '$approvedAmount' }, averageHours: { $avg: outcome },
        } }],
        products: [{ $group: {
          _id: '$productId', name: { $first: '$productName' }, count: { $sum: 1 },
          approved: { $sum: { $cond: [{ $eq: ['$status','Approved'] }, 1, 0] } },
          rejected: { $sum: { $cond: [{ $eq: ['$status','Rejected'] }, 1, 0] } },
          requested: { $sum: '$amount' }, approvedAmount: { $sum: '$approvedAmount' }, averageHours: { $avg: outcome },
        } }, { $sort: { count: -1, name: 1 } }],
        approaching: [{ $match: { status: { $in: ['Pending','Needs information'] }, dueAt: { $lte: new Date(now.getTime() + 86_400_000) } } },
          { $sort: { dueAt: 1 } }, { $limit: 10 }, { $project: { number: 1, productName: 1, status: 1, dueAt: 1 } }],
      } },
    ])
    res.json({ metrics: report.metrics[0] ?? {}, products: report.products, approaching: report.approaching })
  })
}
