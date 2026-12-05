/** Shared schemas define the JSON configuration accepted by the API and builders. */
import { z } from 'zod'

export const roles = ['Super Admin', 'Organization Admin', 'Claims Officer', 'Reviewer', 'Customer'] as const
export type Role = typeof roles[number]
export const reviewRoles = ['Claims Officer', 'Reviewer', 'Organization Admin'] as const
export const statuses = ['Draft', 'Pending', 'Needs information', 'Approved', 'Rejected'] as const
export type Status = typeof statuses[number]

const key = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,47}$/).refine(value => !['constructor', 'prototype'].includes(value))
const label = z.string().trim().min(1).max(100)
const value = z.union([z.string().max(500), z.number().finite(), z.boolean()])
export const conditionSchema = z.object({
  field: key, operator: z.enum(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'includes']), value,
})
export type Condition = z.infer<typeof conditionSchema>

const basicField = z.object({
  id: key, label, type: z.enum(['text', 'number', 'date', 'dropdown', 'checkbox', 'radio', 'file', 'group']),
  required: z.boolean().default(false), options: z.array(label).max(30).default([]),
  min: z.number().finite().optional(), max: z.number().finite().optional(),
  visibleWhen: conditionSchema.optional(), requiredWhen: conditionSchema.optional(),
  calculation: z.object({ left: key, operator: z.enum(['add', 'subtract', 'multiply', 'divide']), right: key }).optional(),
})
export const fieldSchema = basicField.extend({ children: z.array(basicField).max(15).default([]) })
export type Field = z.infer<typeof fieldSchema>
export const formSchema = z.object({ fields: z.array(fieldSchema).min(1).max(40) })
export type Form = z.infer<typeof formSchema>

export const stageSchema = z.object({
  id: key, label, role: z.enum(reviewRoles), next: key.optional(),
  routes: z.array(z.object({ when: conditionSchema, next: key })).max(12).default([]),
  allowReject: z.boolean().default(true), escalationRole: z.enum(reviewRoles).optional(),
  escalationHours: z.number().int().positive().max(720).optional(),
})
export type Stage = z.infer<typeof stageSchema>
export const workflowSchema = z.object({ stages: z.array(stageSchema).min(1).max(16) })
export type Workflow = z.infer<typeof workflowSchema>

export const requiredDocumentSchema = z.object({ label, when: conditionSchema.optional() })
export const configurationSchema = z.object({
  coverageLimit: z.number().finite().positive().max(100_000_000),
  slaHours: z.number().int().positive().max(8760), eligibility: z.array(conditionSchema).max(20),
  documents: z.array(requiredDocumentSchema).max(20), form: formSchema, workflow: workflowSchema,
})
export type Configuration = z.infer<typeof configurationSchema>
export type Answers = Record<string, unknown>
