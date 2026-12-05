import { randomBytes } from 'node:crypto'
import { Types, type Document } from 'mongoose'
import { z } from 'zod'
import { formFromSchema, matches, nextStage, requiredDocuments, ruleContext, validateForm, type Answers, type Stage } from '../shared/engines'
import { Claim, Product, Published, User, type Account, type Audit, type ClaimRecord, type Evidence, type Release } from './models'
import { HttpError, organization, requireRole } from './auth'

export const objectId = z.string().regex(/^[a-f0-9]{24}$/)
export const amountSchema = z.number().finite().nonnegative().max(100_000_000).refine(amount => Math.abs(amount * 100 - Math.round(amount * 100)) < 0.00001, 'Use at most two decimal places.')
export const draftInput = z.object({ releaseId: objectId, amount: amountSchema, answers: z.record(z.unknown()), revision: z.number().int().nonnegative() })
export const actionInput = z.object({
  action: z.enum(['submit', 'request', 'advance', 'reject', 'escalate']),
  revision: z.number().int().nonnegative(), comment: z.string().trim().max(1000).optional(), approvedAmount: amountSchema.optional(),
})
export const scoped = (user: Account) => ({
  orgId: organization(user), ...(user.role === 'Customer' && { ownerId: user._id }),
})
export function audit(user: Account, kind: string, detail: string, extra: Partial<Audit> = {}): Audit {
  return { _id: new Types.ObjectId(), at: new Date(), actor: user.name, kind, detail, ...extra }
}
export async function getClaim(user: Account, id: unknown) {
  const claim = await Claim.findOne({ ...scoped(user), _id: objectId.parse(id) })
  if (!claim || (claim.status === 'Draft' && user.role !== 'Customer')) throw new HttpError(404, 'Claim not found.')
  return claim
}
export async function getRelease(user: Account, id: unknown) {
  const release = await Published.findOne({ _id: objectId.parse(id), orgId: organization(user) }).lean()
  if (!release) throw new HttpError(404, 'Published configuration not found.')
  return { ...release, config: { ...release.config, form: formFromSchema(release.jsonSchema) } }
}
export function claimResponse(claim: Omit<ClaimRecord, "documents"> & { documents: Omit<Evidence, "data">[] }) {
  return { ...claim, documents: claim.documents?.map(doc => ({
    _id: doc._id, label: doc.label, filename: doc.filename, contentType: doc.contentType, state: doc.state, comment: doc.comment,
  })) }
}
export async function createDraft(user: Account, productId: string) {
  requireRole(user, 'Customer')
  const product = await Product.findOne({ _id: productId, ...scopedProduct(user), current: { $exists: true } }).lean()
  if (!product?.current) throw new HttpError(404, 'Published insurance product not found.')
  const release = await getRelease(user, String(product.current))
  const claim = await Claim.create({
    orgId: product.orgId, productId, releaseId: release._id, productName: product.name, insuranceType: release.insuranceType,
    number: 'CF-' + randomBytes(5).toString('hex').toUpperCase(), ownerId: user._id, status: 'Draft', amount: 0,
    audit: [audit(user, 'Draft created', 'Started a claim for ' + product.name + '.')],
  })
  return claimResponse(claim.toObject())
}
const scopedProduct = (user: Account) => ({ orgId: organization(user) })

export type ClaimDoc = Document<unknown, {}, ClaimRecord> & ClaimRecord
export async function updateClaim(claim: ClaimDoc, revision: number, changes: Partial<ClaimRecord>, event: Audit, unset: string[] = []) {
  if (claim.revision !== revision) throw new HttpError(409, 'The claim changed. Reload and try again.')
  const updated = await Claim.findOneAndUpdate({ _id: claim._id, orgId: claim.orgId, revision }, {
    $set: changes, $inc: { revision: 1 }, $push: { audit: event },
    ...(unset.length && { $unset: Object.fromEntries(unset.map(key => [key, 1])) }),
  }, { new: true }).lean()
  if (!updated) throw new HttpError(409, 'The claim changed. Reload and try again.')
  return claimResponse(updated)
}
export async function formRelease(user: Account, claim: ClaimRecord) {
  if (claim.status !== 'Draft') return getRelease(user, String(claim.releaseId))
  const product = await Product.findOne({ _id: claim.productId, orgId: claim.orgId }).lean()
  return getRelease(user, String(product?.current ?? claim.releaseId))
}
export async function saveDraft(user: Account, claim: ClaimDoc, input: z.infer<typeof draftInput>) {
  requireRole(user, 'Customer')
  if (!['Draft', 'Needs information'].includes(claim.status)) throw new HttpError(409, 'This claim cannot be edited.')
  const release = await formRelease(user, claim)
  if (String(release._id) !== input.releaseId) throw new HttpError(409, 'A new form was published. Reload to review the changes.')
  const { answers, errors } = validateForm(release.config.form, input.answers)
  const changed = new Set([...Object.keys(claim.answers), ...Object.keys(answers)].filter(key => JSON.stringify(claim.answers[key]) !== JSON.stringify(answers[key])))
  const notes = [changed.size ? [...changed].join(', ') : '', input.amount !== claim.amount ? 'requested amount' : ''].filter(Boolean)
  const compatible = String(claim.releaseId) !== String(release._id)
  if (compatible) notes.push('reviewed configuration v' + release.number)
  const detail = notes.length ? 'Updated ' + notes.join(', ') + '.' : 'Saved existing answers.'
  // Missing fields are allowed in drafts. Malformed values are returned so the client can fix them.
  const invalid = Object.fromEntries(Object.entries(errors).filter(([, message]) => !message.endsWith(' is required.')))
  if (Object.keys(invalid).length) throw new HttpError(422, 'Check the highlighted answers.', invalid)
  return updateClaim(claim, input.revision, { releaseId: release._id, insuranceType: release.insuranceType, answers, amount: input.amount }, audit(user, 'Answers saved', detail))
}

async function assignment(orgId: Types.ObjectId, stage: Stage, ownerId: Types.ObjectId, role = stage.role) {
  const assigned = await User.findOne({ orgId, role, active: true, _id: { $ne: ownerId } }).sort({ _id: 1 }).lean()
  if (!assigned) throw new HttpError(409, 'No active ' + role + ' is available for this stage.')
  return { stageId: stage.id, stageLabel: stage.label, assignedRole: role, assignedTo: assigned._id }
}
function stageDeadline(stage: Stage, now: Date) {
  return stage.escalationHours ? new Date(now.getTime() + stage.escalationHours * 3_600_000) : undefined
}
function assertSubmitted(claim: ClaimRecord, release: Release) {
  const { errors, answers } = validateForm(release.config.form, claim.answers)
  const context = ruleContext(answers, claim.amount, claim.insuranceType)
  if (claim.amount <= 0 || claim.amount > release.config.coverageLimit) errors.amount = 'Enter an amount within the product coverage limit.'
  if (!release.config.eligibility.every(rule => matches(rule, context))) errors.eligibility = 'The claim does not meet the configured eligibility rules.'
  for (const [key, value] of Object.entries(answers)) {
    if (release.config.form.fields.find(field => field.id === key)?.type === 'file' && !claim.documents.some(doc => String(doc._id) === value && doc.state !== 'Rejected')) errors[key] = 'Upload an accepted document for this field.'
  }
  for (const doc of requiredDocuments(release.config, context)) {
    if (!claim.documents.some(file => file.label === doc.label && file.state !== 'Rejected')) errors['evidence.' + doc.label] = 'Upload ' + doc.label + '.'
  }
  if (Object.keys(errors).length) throw new HttpError(422, 'Complete the claim before submitting.', errors)
  return { answers, context }
}
export function canReview(user: Account, claim: ClaimRecord) {
  return claim.status === 'Pending' && claim.assignedRole === user.role && String(claim.assignedTo) === String(user._id)
}

export async function claimAction(user: Account, claim: ClaimDoc, input: z.infer<typeof actionInput>) {
  if (claim.revision !== input.revision) throw new HttpError(409, 'The claim changed. Reload and try again.')
  const now = new Date()
  if (input.action === 'submit') {
    requireRole(user, 'Customer')
    if (!['Draft', 'Needs information'].includes(claim.status)) throw new HttpError(409, 'This claim cannot be submitted.')
    const release = await formRelease(user, claim)
    if (String(release._id) !== String(claim.releaseId)) throw new HttpError(409, 'A new form was published. Review and save the claim before submitting.')
    const { answers } = assertSubmitted(claim, release)
    const first = release.config.workflow.stages[0]
    const resumeStage = release.config.workflow.stages.find(item => item.id === claim.stageId)
    const changes: Partial<ClaimRecord> = { status: 'Pending', answers }
    if (claim.status === 'Draft') {
      Object.assign(changes, await assignment(claim.orgId, first, claim.ownerId), {
        submittedAt: now, dueAt: new Date(now.getTime() + release.config.slaHours * 3_600_000),
      })
    } else if (resumeStage) {
      const currentAssignee = await User.exists({ _id: claim.assignedTo, orgId: claim.orgId, active: true, role: claim.assignedRole })
      if (!currentAssignee) Object.assign(changes, await assignment(claim.orgId, resumeStage, claim.ownerId, claim.assignedRole as Stage['role']))
    }
    const stageDueAt = stageDeadline(resumeStage ?? first, now)
    if (stageDueAt) changes.stageDueAt = stageDueAt
    return updateClaim(claim, input.revision, changes, audit(user, 'Assigned', 'Claim ready for ' + (changes.stageLabel ?? claim.stageLabel) + '.', { role: changes.assignedRole ?? claim.assignedRole, recipientId: changes.assignedTo ?? claim.assignedTo }), stageDueAt ? [] : ['stageDueAt'])
  }

  const release = await getRelease(user, String(claim.releaseId))
  const stage = release.config.workflow.stages.find(item => item.id === claim.stageId)
  if (!stage || claim.status !== 'Pending') throw new HttpError(409, 'This claim has no active review stage.')
  if (input.action === 'escalate') {
    requireRole(user, 'Organization Admin')
    if (!stage.escalationRole || !claim.stageDueAt || claim.stageDueAt > now) throw new HttpError(409, 'This stage is not eligible for escalation.')
    const changes = await assignment(claim.orgId, stage, claim.ownerId, stage.escalationRole)
    return updateClaim(claim, input.revision, changes, audit(user, 'Assigned', 'Escalated to ' + stage.escalationRole + '.', { role: stage.escalationRole, recipientId: changes.assignedTo }), ['stageDueAt'])
  }
  if (!canReview(user, claim)) throw new HttpError(403, 'This stage is assigned to another user.')
  if (input.action === 'request' || input.action === 'reject') {
    if (!input.comment) throw new HttpError(422, 'Enter a reason for this decision.')
    if (input.action === 'request') return updateClaim(claim, input.revision, { status: 'Needs information' }, audit(user, 'Information requested', input.comment, { customer: true }), ['stageDueAt'])
    if (!stage.allowReject) throw new HttpError(403, 'This stage cannot reject claims.')
    return updateClaim(claim, input.revision, { status: 'Rejected', decidedAt: now }, audit(user, 'Rejected', input.comment, { customer: true }), ['assignedTo', 'assignedRole', 'stageDueAt'])
  }
  const { context } = assertSubmitted(claim, release)
  const requiredLabels = new Set(requiredDocuments(release.config, context).map(doc => doc.label))
  const fieldFiles = new Set(release.config.form.fields.filter(field => field.type === 'file').map(field => claim.answers[field.id]).filter(Boolean))
  const outstandingField = [...fieldFiles].some(id => !claim.documents.some(doc => String(doc._id) === id && doc.state === 'Verified'))
  if (outstandingField || [...requiredLabels].some(label => !claim.documents.some(doc => doc.label === label && doc.state === 'Verified'))) {
    throw new HttpError(422, 'Verify required evidence before advancing the claim.')
  }
  const next = nextStage(release.config.workflow, stage, context)
  if (next) {
    const changes: Partial<ClaimRecord> = await assignment(claim.orgId, next, claim.ownerId)
    const deadline = stageDeadline(next, now)
    if (deadline) changes.stageDueAt = deadline
    return updateClaim(claim, input.revision, changes, audit(user, 'Assigned', (input.comment ? input.comment + ' ' : '') + 'Forwarded to ' + next.label + '.', { role: next.role, recipientId: changes.assignedTo }), deadline ? [] : ['stageDueAt'])
  }
  const approvedAmount = input.approvedAmount ?? claim.amount
  if (approvedAmount <= 0 || approvedAmount > claim.amount || approvedAmount > release.config.coverageLimit) throw new HttpError(422, 'Enter an approved amount within the claim and coverage limits.')
  return updateClaim(claim, input.revision, { status: 'Approved', approvedAmount, decidedAt: now }, audit(user, 'Approved', input.comment || 'Claim approved.', { customer: true }), ['assignedTo', 'assignedRole', 'stageDueAt'])
}


