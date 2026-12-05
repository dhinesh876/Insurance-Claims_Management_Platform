import type { Express } from 'express'
import { user } from '../../middleware/authorization'
import { Claim } from '../../common/database/models'
import { objectId } from '../../common/database/object-id'
import { actionInput, canReview, claimAction, claimResponse, createDraft, draftInput, getClaim, saveDraft } from './claims.service'
import { formRelease } from '../versions/release'
import { claimFilter, filters } from '../reports/claim-filter'

/** Handle the claim list, drafts, detail, and workflow actions. */
export function registerClaimsRoutes(app: Express) {
  app.get('/api/claims', async (req, res) => {
    const query = filters.parse(req.query)
    const match = claimFilter(user(res), query)
    const sorts = { recent: { updatedAt: -1 }, oldest: { createdAt: 1 }, amount: { amount: -1 }, deadline: { dueAt: 1 } } as const
    const [items, total] = await Promise.all([
      Claim.find(match).select('-answers -audit -documents').sort({ ...sorts[query.sort], _id: 1 }).skip((query.page - 1) * query.size).limit(query.size).lean(),
      Claim.countDocuments(match),
    ])
    res.json({ items, total, page: query.page, size: query.size })
  })
  app.post('/api/claims', async (req, res) => res.status(201).json(await createDraft(user(res), objectId.parse(req.body?.productId))))
  app.get('/api/claims/:id', async (req, res) => {
    const actor = user(res)
    const claim = await getClaim(actor, req.params.id)
    const release = await formRelease(actor, claim)
    res.json({ claim: claimResponse(claim.toObject()), release, canReview: canReview(actor, claim) })
  })
  app.put('/api/claims/:id', async (req, res) => res.json(await saveDraft(user(res), await getClaim(user(res), req.params.id), draftInput.parse(req.body))))
  app.post('/api/claims/:id/action', async (req, res) => res.json(await claimAction(user(res), await getClaim(user(res), req.params.id), actionInput.parse(req.body))))
}
