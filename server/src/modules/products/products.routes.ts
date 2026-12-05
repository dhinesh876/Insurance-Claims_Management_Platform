import type { Express } from 'express'
import { z } from 'zod'
import { organization, requireRole, user } from '../../middleware/authorization'
import { Product } from '../../common/database/models'
import { HttpError } from '../../common/errors/http-error'
import { objectId } from '../../common/database/object-id'
import { configurationSchema } from '../../engines'
import { name } from '../users/user-input'
import { defaultSlaHours } from '../../config/env'

/** List products and edit draft configuration within the current tenant. */
export function registerProductsRoutes(app: Express) {
  const productInput = z.object({
    name, type: name, description: z.string().trim().max(500),
    draft: configurationSchema.extend({ slaHours: configurationSchema.shape.slaHours.default(defaultSlaHours()) }),
  })
  app.get('/api/products/defaults', (_req, res) => {
    requireRole(user(res), 'Organization Admin')
    res.json({ slaHours: defaultSlaHours() })
  })
  app.get('/api/products', async (_req, res) => {
    const actor = user(res)
    const filter = { orgId: organization(actor), ...(actor.role !== 'Organization Admin' && { current: { $exists: true } }) }
    const query = Product.find(filter).sort('name')
    if (actor.role !== 'Organization Admin') query.select('-draft')
    res.json(await query.lean())
  })
  app.post('/api/products', async (req, res) => {
    requireRole(user(res), 'Organization Admin')
    res.status(201).json(await Product.create({ ...productInput.parse(req.body), orgId: organization(user(res)) }))
  })
  app.put('/api/products/:id', async (req, res) => {
    requireRole(user(res), 'Organization Admin')
    const result = await Product.findOneAndUpdate(
      { _id: objectId.parse(req.params.id), orgId: organization(user(res)) }, { $set: productInput.parse(req.body) }, { new: true },
    )
    if (!result) throw new HttpError(404, 'Product not found.')
    res.json(result)
  })
}
