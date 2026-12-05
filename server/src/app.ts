import express, { type Request, type Response } from 'express'
import cors from 'cors'
import mongoose, { Types } from 'mongoose'
import multer from 'multer'
import path from 'node:path'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ZodError, z } from 'zod'
import { checkConfiguration, configurationSchema, roles, statuses } from '../shared/engines'
import { authenticate, endSession, HttpError, organization, passwordHash, profile, refreshSession, requireRole, setSession, verifyPassword } from './auth'
import { actionInput, audit, canReview, claimAction, claimResponse, createDraft, draftInput, formRelease, objectId, saveDraft, scoped, getClaim } from './claims'
import { Claim, Organization, Product, Published, User, type Account } from './models'

const name = z.string().trim().min(2).max(100)
const email = z.string().trim().email().max(254).transform(value => value.toLowerCase())
const password = z.string().min(10).refine(value => Buffer.byteLength(value) <= 72, 'Password exceeds 72 bytes.')
const organizationSlug = z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9-]{1,49}$/, 'Enter a valid organization code.')
const userInput = z.object({ name, email, password, role: z.enum(roles).exclude(['Super Admin']) })
const signupInput = z.object({ name, email, password, organizationCode: organizationSlug }).strict()
const productInput = z.object({ name, type: name, description: z.string().trim().max(500), draft: configurationSchema })
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 2, parts: 4 } })
const publishedProjection = { jsonSchema: 1, config: 1, insuranceType: 1, number: 1, productId: 1 }
const defaultOrigins = [
  'https://dhinesh876.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://10.26.53.182:5173',
  'capacitor://localhost',
  'https://localhost',
  'http://localhost',
  'http://localhost:5000',
  'http://localhost:8000',
  'http://localhost:500',
]
const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value)
const filters = z.object({
  q: z.string().max(100).optional(), status: z.enum(statuses).optional(), type: z.string().max(100).optional(),
  from: dateString.optional(), to: dateString.optional(), mine: z.enum(['true','false']).optional(),
  page: z.coerce.number().int().positive().max(1000).default(1), size: z.coerce.number().int().positive().max(100).default(12),
  sort: z.enum(['recent','oldest','amount','deadline']).default('recent'),
})
function claimFilter(user: Account, query: z.infer<typeof filters>, includeDraft = true) {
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

function fileType(buffer: Buffer) {
  if (buffer.subarray(0,5).toString() === '%PDF-') return 'application/pdf'
  if (buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png'
  if (buffer.subarray(0,3).equals(Buffer.from([255,216,255]))) return 'image/jpeg'
  return undefined
}

export function createApp(secret: string) {
  const app = express()
  const configuredOrigins = process.env.CORS_ORIGINS?.split(',').map(origin => origin.trim()).filter(Boolean)
  const allowedOrigins = new Set(configuredOrigins?.length ? configuredOrigins : defaultOrigins)
  app.disable('x-powered-by')
  app.use('/api', cors<Request>((req, callback) => {
    const origin = req.get('Origin')
    const host = req.get('Host')
    const sameOrigin = host && (origin === `${req.protocol}://${host}` ||
      (process.env.COOKIE_SECURE === 'true' && origin === `https://${host}`))
    if (origin && !sameOrigin && !allowedOrigins.has(origin)) {
      callback(new HttpError(403, 'Origin is not allowed by CORS.'))
      return
    }
    callback(null, {
      origin: origin ?? false,
      credentials: true,
      allowedHeaders: ['Content-Type', 'X-ClaimFlow'],
    })
  }))
  app.use(express.json({ limit: '256kb' }))
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }))
  app.use('/api', (req, _res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('X-ClaimFlow') !== '1') return next(new HttpError(403, 'Request verification failed.'))
    next()
  })

  const attempts = new Map<string, { count: number; expires: number }>()
  function limitAuthAttempts(req: Request, kind: 'login' | 'signup', limit: number) {
    const now = Date.now()
    for (const [key, value] of attempts) if (value.expires <= now) attempts.delete(key)
    const key = kind + ':' + (req.ip || 'local')
    const attempt = attempts.get(key) ?? { count: 0, expires: now + 15 * 60_000 }
    if (attempt.count >= limit) throw new HttpError(429, 'Too many attempts. Try again later.')
    attempt.count++
    attempts.set(key, attempt)
  }
  app.post('/api/signup', async (req, res) => {
    limitAuthAttempts(req, 'signup', 12)
    const input = signupInput.parse(req.body)
    const org = await Organization.findOne({ slug: input.organizationCode }).select('_id').lean()
    if (!org) throw new HttpError(422, 'Organization code was not found. Check the code from your insurer.')
    const account = await User.create({
      orgId: org._id, name: input.name, email: input.email,
      passwordHash: await passwordHash(input.password), role: 'Customer', active: true,
    })
    await setSession(res, account, secret)
    res.status(201).json(profile(account))
  })
  app.post('/api/session', async (req, res) => {
    limitAuthAttempts(req, 'login', 30)
    const input = z.object({ email, password: z.string().min(1).max(128) }).parse(req.body)
    const user = await User.findOne({ email: input.email, active: true }).select('+passwordHash').lean()
    // A dummy hash keeps unknown-account lookups on the password-verification path.
    const valid = await verifyPassword(input.password, user?.passwordHash ?? '$2b$12$C6UzMDM.H6dfI/f/IKcEe.9.AO7i0vPzEw5zFqFTAlYbj35ofX1QW')
    if (!user || !valid) throw new HttpError(401, 'Email or password is incorrect.')
    await setSession(res, user, secret)
    res.json(profile(user))
  })
  app.post('/api/session/refresh', async (req, res) => { await refreshSession(req, res, secret); res.sendStatus(204) })
  app.delete('/api/session', async (req, res) => { await endSession(req, res, secret); res.sendStatus(204) })
  app.use('/api', async (req, res, next) => { res.locals.user = await authenticate(req, secret); next() })
  const user = (res: Response) => res.locals.user as Account
  app.get('/api/me', (_req, res) => res.json(profile(user(res))))

  app.get('/api/organizations', async (_req, res) => {
    requireRole(user(res), 'Super Admin')
    res.json(await Organization.find().sort('name').lean())
  })
  app.post('/api/organizations', async (req, res) => {
    requireRole(user(res), 'Super Admin')
    const input = z.object({ name, slug: organizationSlug, admin: userInput.omit({ role: true }) }).parse(req.body)
    const hash = await passwordHash(input.admin.password)
    const result = await mongoose.connection.transaction(async session => {
      const [org] = await Organization.create([{ name: input.name, slug: input.slug }], { session })
      await User.create([{ orgId: org._id, name: input.admin.name, email: input.admin.email, passwordHash: hash, role: 'Organization Admin' }], { session })
      return org
    })
    res.status(201).json(result)
  })
  app.get('/api/users', async (_req, res) => {
    requireRole(user(res), 'Organization Admin')
    res.json((await User.find({ orgId: organization(user(res)), active: true }).sort('name').lean()).map(profile))
  })
  app.post('/api/users', async (req, res) => {
    requireRole(user(res), 'Organization Admin')
    const input = userInput.parse(req.body)
    const account = await User.create({ orgId: organization(user(res)), name: input.name, email: input.email, role: input.role, passwordHash: await passwordHash(input.password) })
    res.status(201).json(profile(account))
  })
  app.get('/api/products', async (_req, res) => {
    const actor = user(res)
    const filter = { orgId: organization(actor), ...(actor.role !== 'Organization Admin' && { current: { $exists: true } }) }
    const query = Product.find(filter).sort('name')
    if (actor.role !== 'Organization Admin') query.select('-draft')
    res.json(await query.lean())
  })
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

  app.post('/api/claims/:id/documents', async (req, res, next) => {
    requireRole(user(res), 'Customer')
    res.locals.claim = await getClaim(user(res), req.params.id)
    if (!['Draft', 'Needs information'].includes(res.locals.claim.status)) throw new HttpError(409, 'Documents cannot be added at this stage.')
    next()
  }, upload.single('file'), async (req, res) => {
    const claim = res.locals.claim
    const { label, revision } = z.object({ label: name, revision: z.coerce.number().int().nonnegative() }).parse(req.body)
    if (claim.revision !== revision) throw new HttpError(409, 'The claim changed. Reload and try again.')
    const type = req.file && fileType(req.file.buffer)
    if (!type || !req.file) throw new HttpError(422, 'Upload a PDF, PNG or JPEG file no larger than 2 MB.')
    if (claim.documents.length >= 6) throw new HttpError(422, 'A claim can contain up to six evidence files.')
    const file = { _id: new Types.ObjectId(), label, filename: path.basename(req.file.originalname).slice(0,160), contentType: type, state: 'Pending', data: req.file.buffer }
    const updated = await Claim.findOneAndUpdate({ _id: claim._id, orgId: claim.orgId, revision }, {
      $push: { documents: file, audit: audit(user(res), 'Evidence uploaded', label) }, $inc: { revision: 1 },
    }, { new: true }).lean()
    if (!updated) throw new HttpError(409, 'The claim changed. Reload and try again.')
    res.status(201).json({ claim: claimResponse(updated), documentId: file._id })
  })
  app.get('/api/claims/:id/documents/:doc', async (req, res) => {
    const claim = await getClaim(user(res), req.params.id)
    const id = new Types.ObjectId(objectId.parse(req.params.doc))
    const result = await Claim.collection.findOne({ _id: claim._id, orgId: claim.orgId, 'documents._id': id }, { projection: { documents: { $elemMatch: { _id: id } } } })
    const doc = result?.documents[0]
    if (!doc?.data) throw new HttpError(404, 'Document not found.')
    const data = Buffer.isBuffer(doc.data) ? doc.data : Buffer.from((doc.data as unknown as { buffer: Uint8Array }).buffer)
    res.set('X-Content-Type-Options', 'nosniff')
    res.attachment(doc.filename).type(doc.contentType).send(data)
  })
  app.delete('/api/claims/:id/documents/:doc', async (req, res) => {
    const actor = user(res)
    requireRole(actor, 'Customer')
    const claim = await getClaim(actor, req.params.id)
    if (!['Draft', 'Needs information'].includes(claim.status)) throw new HttpError(409, 'Documents cannot be removed at this stage.')
    const id = objectId.parse(req.params.doc)
    const revision = z.number().int().nonnegative().parse(req.body?.revision)
    if (claim.revision !== revision) throw new HttpError(409, 'The claim changed. Reload and try again.')
    const file = claim.documents.find(doc => String(doc._id) === id)
    if (!file) throw new HttpError(404, 'Document not found.')
    if (file.state === 'Verified') throw new HttpError(409, 'Verified evidence cannot be removed.')
    const answers = Object.fromEntries(Object.entries(claim.answers).filter(([, value]) => value !== id))
    const result = await Claim.findOneAndUpdate({ _id: claim._id, orgId: claim.orgId, revision }, {
      $set: { answers }, $pull: { documents: { _id: file._id } }, $inc: { revision: 1 },
      $push: { audit: audit(actor, 'Evidence removed', file.label) },
    }, { new: true }).lean()
    if (!result) throw new HttpError(409, 'The claim changed. Reload and try again.')
    res.json(claimResponse(result))
  })
  app.patch('/api/claims/:id/documents/:doc', async (req, res) => {
    const actor = user(res)
    const claim = await getClaim(actor, req.params.id)
    if (!canReview(actor, claim)) throw new HttpError(403, 'Only the assigned reviewer can verify evidence.')
    const id = objectId.parse(req.params.doc)
    const input = z.object({ state: z.enum(['Verified','Rejected']), comment: z.string().trim().max(800), revision: z.number().int().nonnegative() }).parse(req.body)
    if (claim.revision !== input.revision) throw new HttpError(409, 'The claim changed. Reload and try again.')
    if (input.state === 'Rejected' && !input.comment) throw new HttpError(422, 'Add a reason for rejecting evidence.')
    const file = claim.documents.find(doc => String(doc._id) === id)
    if (!file) throw new HttpError(404, 'Document not found.')
    const result = await Claim.findOneAndUpdate({ _id: claim._id, orgId: claim.orgId, revision: input.revision, 'documents._id': id }, {
      $set: { 'documents.$.state': input.state, 'documents.$.comment': input.comment }, $inc: { revision: 1 },
      $push: { audit: audit(actor, 'Evidence reviewed', file.label + ': ' + input.state + (input.comment ? '. ' + input.comment : '')) },
    }, { new: true }).lean()
    if (!result) throw new HttpError(409, 'The claim changed. Reload and try again.')
    res.json(claimResponse(result))
  })
  app.get('/api/notifications', async (_req, res) => {
    const actor = user(res)
    const audience = actor.role === 'Customer' ? { 'audit.customer': true } : { 'audit.recipientId': actor._id }
    res.json(await Claim.aggregate([
      { $match: scoped(actor) }, { $unwind: '$audit' }, { $match: audience }, { $sort: { 'audit.at': -1 } }, { $limit: 25 },
      { $project: { _id: 0, claimId: '$_id', number: 1, event: '$audit' } },
    ]))
  })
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
  app.use('/api', (_req, res) => { res.status(404).json({ error: 'API route not found.' }) })
  const dist = fileURLToPath(new URL('../../client/dist/', import.meta.url))
  if (existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist))
    app.get('/{*route}', (_req, res) => res.sendFile(path.join(dist, 'index.html')))
  }
  app.use((error: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
    if (error instanceof HttpError) { res.status(error.status).json({ error: error.message, details: error.details }); return }
    if (error instanceof ZodError) { res.status(422).json({ error: error.issues[0]?.message ?? 'Invalid input.' }); return }
    if (error instanceof multer.MulterError) { res.status(422).json({ error: 'Upload a single file no larger than 2 MB.' }); return }
    const code = (error as { code?: number; status?: number })?.code
    if (code === 11000) { res.status(409).json({ error: 'This name or email is already in use.' }); return }
    const status = (error as { status?: number })?.status
    if (status === 400 || status === 413) { res.status(status).json({ error: status === 413 ? 'The request is too large.' : 'Invalid request body.' }); return }
    console.error(error)
    res.status(500).json({ error: 'ClaimFlow could not complete this request.' })
  })
  return app
}


