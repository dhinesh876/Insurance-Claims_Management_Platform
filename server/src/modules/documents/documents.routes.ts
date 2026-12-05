import type { Express } from 'express'
import { Types } from 'mongoose'
import path from 'node:path'
import { z } from 'zod'
import { requireRole, user } from '../../middleware/authorization'
import { Claim } from '../../common/database/models'
import { HttpError } from '../../common/errors/http-error'
import { objectId } from '../../common/database/object-id'
import { canReview, claimResponse, getClaim } from '../claims/claims.service'
import { audit } from '../audit/audit-event'
import { evidenceUpload, fileType, readEvidence, removeStoredEvidence, storeEvidence } from '../../storage/evidence'
import { uploadConfig } from '../../config/env'
import { name } from '../users/user-input'

/** Apply claim access and revision checks before modifying or serving private evidence. */
export function registerDocumentsRoutes(app: Express) {
  const upload = evidenceUpload()
  app.post('/api/claims/:id/documents', async (req, res, next) => {
    requireRole(user(res), 'Customer')
    res.locals.claim = await getClaim(user(res), req.params.id)
    if (!['Draft', 'Needs information'].includes(res.locals.claim.status)) throw new HttpError(409, 'Documents cannot be added at this stage.')
    next()
  }, upload.single('file'), async (req, res) => {
    const claim = res.locals.claim
    const { label, revision } = z.object({ label: name, revision: z.coerce.number().int().nonnegative() }).parse(req.body)
    if (claim.revision !== revision) throw new HttpError(409, 'The claim changed. Reload and try again.')
    const type = req.file && fileType(req.file)
    if (!type || !req.file) throw new HttpError(422, 'Upload an allowed file no larger than ' + uploadConfig().maxMb + ' MB.')
    if (claim.documents.length >= 6) throw new HttpError(422, 'A claim can contain up to six evidence files.')
    const fileId = new Types.ObjectId()
    const storage = await storeEvidence(String(fileId), req.file.buffer)
    const file = { _id: fileId, label, filename: path.basename(req.file.originalname).slice(0,160), contentType: type, state: 'Pending', ...storage }
    const updated = await Claim.findOneAndUpdate({ _id: claim._id, orgId: claim.orgId, revision }, {
      $push: { documents: file, audit: audit(user(res), 'Evidence uploaded', label) }, $inc: { revision: 1 },
    }, { new: true }).lean()
    if (!updated) {
      await removeStoredEvidence(file.storageKey)
      throw new HttpError(409, 'The claim changed. Reload and try again.')
    }
    res.status(201).json({ claim: claimResponse(updated), documentId: file._id })
  })
  app.get('/api/claims/:id/documents/:doc', async (req, res) => {
    const claim = await getClaim(user(res), req.params.id)
    const id = new Types.ObjectId(objectId.parse(req.params.doc))
    const result = await Claim.collection.findOne({ _id: claim._id, orgId: claim.orgId, 'documents._id': id }, { projection: { documents: { $elemMatch: { _id: id } } } })
    const doc = result?.documents[0]
    if (!doc) throw new HttpError(404, 'Document not found.')
    const embedded = doc.data && (Buffer.isBuffer(doc.data) ? doc.data : Buffer.from((doc.data as unknown as { buffer: Uint8Array }).buffer))
    const data = doc.storageKey ? await readEvidence(doc.storageKey) : embedded
    if (!data) throw new HttpError(404, 'Document not found.')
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
    await removeStoredEvidence(file.storageKey)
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
}
