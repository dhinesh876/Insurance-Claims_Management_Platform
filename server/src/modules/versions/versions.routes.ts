import type { Express } from 'express'
import mongoose from 'mongoose'
import { organization, requireRole, user } from '../../middleware/authorization'
import { Product, Published } from '../../common/database/models'
import { HttpError } from '../../common/errors/http-error'
import { objectId } from '../../common/database/object-id'
import { checkConfiguration, configurationSchema } from '../../engines'

const publishedProjection = { jsonSchema: 1, config: 1, insuranceType: 1, number: 1, productId: 1 }

/** Expose release history and publish an immutable form, rule, and workflow bundle. */
export function registerVersionsRoutes(app: Express) {
  app.get('/api/products/:id/release', async (req, res) => {
    const orgId = organization(user(res))
    const product = await Product.findOne({ _id: objectId.parse(req.params.id), orgId }).lean()
    const release = product?.current && await Published.findOne({ _id: product.current, orgId }, publishedProjection).lean()
    if (!release) throw new HttpError(404, 'Published product not found.')
    res.json(release)
  })
  app.get('/api/products/:id/versions', async (req, res) => {
    requireRole(user(res), 'Organization Admin')
    res.json(await Published.find({ productId: objectId.parse(req.params.id), orgId: organization(user(res)) }, { number: 1, createdAt: 1 }).sort({ number: -1 }).lean())
  })
  // The transaction advances the product pointer only after storing its release.
  app.post('/api/products/:id/publish', async (req, res) => {
    requireRole(user(res), 'Organization Admin')
    const filter = { _id: objectId.parse(req.params.id), orgId: organization(user(res)) }
    const release = await mongoose.connection.transaction(async session => {
      const product = await Product.findOne(filter).session(session)
      if (!product?.draft) throw new HttpError(404, 'Product draft not found.')
      const config = configurationSchema.parse(product.draft)
      let jsonSchema: ReturnType<typeof checkConfiguration>
      try { jsonSchema = checkConfiguration(config) } catch (error) { throw new HttpError(422, (error as Error).message) }
      const [version] = await Published.create([{
        orgId: product.orgId, productId: product._id, number: product.sequence + 1, insuranceType: product.type, config, jsonSchema,
      }], { session })
      product.current = version._id
      product.sequence = version.number
      await product.save({ session })
      return version
    })
    res.status(201).json(release)
  })
}
