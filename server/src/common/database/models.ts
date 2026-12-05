import mongoose, { Schema, Types } from 'mongoose'
import type { Answers, Configuration, PublishedForm, Role, Status } from '../../engines'

// Centralize MongoDB mappings so feature routes use the same documents and indexes.
const id = { type: Schema.Types.ObjectId, required: true }
const mixed = Schema.Types.Mixed
export interface Account { _id: Types.ObjectId; orgId?: Types.ObjectId; name: string; email: string; passwordHash: string; role: Role; active: boolean; mustChangePassword?: boolean; credentialVersion?: number }
export interface Org { _id: Types.ObjectId; name: string; slug: string }
export interface InsuranceProduct { _id: Types.ObjectId; orgId: Types.ObjectId; name: string; type: string; description: string; draft?: Configuration; current?: Types.ObjectId; sequence: number }
export interface Release { _id: Types.ObjectId; orgId: Types.ObjectId; productId: Types.ObjectId; number: number; insuranceType: string; config: Configuration; jsonSchema: PublishedForm }
export interface Evidence { _id: Types.ObjectId; label: string; filename: string; contentType: string; data?: Buffer; storageKey?: string; state: 'Pending'|'Verified'|'Rejected'; comment?: string }
export interface Audit { _id: Types.ObjectId; at: Date; actor: string; kind: string; detail: string; customer?: boolean; role?: Role; recipientId?: Types.ObjectId }
export interface ClaimRecord {
  _id: Types.ObjectId; orgId: Types.ObjectId; ownerId: Types.ObjectId; productId: Types.ObjectId; releaseId: Types.ObjectId;
  number: string; productName: string; insuranceType: string; answers: Answers; amount: number; approvedAmount?: number;
  status: Status; stageId?: string; stageLabel?: string; assignedRole?: Role; assignedTo?: Types.ObjectId;
  stageDueAt?: Date; submittedAt?: Date; dueAt?: Date; decidedAt?: Date;
  documents: Evidence[]; audit: Audit[]; revision: number; createdAt: Date; updatedAt: Date;
}

export const Organization = mongoose.model<Org>('Organization', new Schema<Org>({
  name: { type: String, required: true }, slug: { type: String, required: true, unique: true },
}, { timestamps: true }))

const accountSchema = new Schema<Account>({
  orgId: Schema.Types.ObjectId, name: String, email: { type: String, unique: true, required: true },
  passwordHash: { type: String, required: true, select: false }, role: { type: String, required: true },
  active: { type: Boolean, default: true }, mustChangePassword: { type: Boolean, default: false },
  credentialVersion: { type: Number, default: 0 },
}, { timestamps: true })
accountSchema.index({ orgId: 1, role: 1, active: 1 })
export const User = mongoose.model<Account>('User', accountSchema)

const session = new Schema({
  userId: id,
  refreshDigest: { type: String, required: true },
  expiresAt: { type: Date, required: true },
  credentialVersion: { type: Number, default: 0 },
})
session.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })
export const Session = mongoose.model('Session', session)

const product = new Schema<InsuranceProduct>({
  orgId: id, name: String, type: String, description: String, draft: mixed,
  current: Schema.Types.ObjectId, sequence: { type: Number, default: 0 },
}, { timestamps: true, minimize: false })
product.index({ orgId: 1, name: 1 }, { unique: true })
export const Product = mongoose.model<InsuranceProduct>('Product', product)

const release = new Schema<Release>({
  orgId: id, productId: id, number: Number, insuranceType: String, config: mixed, jsonSchema: mixed,
}, { timestamps: true, minimize: false })
release.index({ orgId: 1, productId: 1, number: 1 }, { unique: true })
export const Published = mongoose.model<Release>('PublishedRelease', release)

const audit = new Schema<Audit>({ at: Date, actor: String, kind: String, detail: String, customer: Boolean, role: String, recipientId: Schema.Types.ObjectId })
const evidence = new Schema<Evidence>({
  label: String, filename: String, contentType: String, data: { type: Buffer, select: false }, storageKey: String, state: String, comment: String,
})
const claim = new Schema<ClaimRecord>({
  orgId: id, ownerId: id, productId: id, releaseId: id, number: String, productName: String,
  insuranceType: String, answers: { type: mixed, default: {} }, amount: Number, approvedAmount: Number,
  status: String, stageId: String, stageLabel: String, assignedRole: String, assignedTo: Schema.Types.ObjectId,
  stageDueAt: Date, submittedAt: Date, dueAt: Date, decidedAt: Date,
  documents: { type: [evidence], default: [] }, audit: { type: [audit], default: [] }, revision: { type: Number, default: 0 },
}, { timestamps: true, minimize: false, optimisticConcurrency: true })
claim.index({ orgId: 1, number: 1 }, { unique: true })
claim.index({ orgId: 1, ownerId: 1, updatedAt: -1 })
claim.index({ orgId: 1, status: 1, updatedAt: -1 })
claim.index({ orgId: 1, assignedTo: 1, status: 1 })
export const Claim = mongoose.model<ClaimRecord>('Claim', claim)
