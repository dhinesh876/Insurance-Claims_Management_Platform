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

export function matches(rule: Condition, data: Answers) {
  const actual = Object.hasOwn(data, rule.field) ? data[rule.field] : undefined
  if (actual === undefined || actual === null || actual === '') return false
  switch (rule.operator) {
    case 'eq': return actual === rule.value
    case 'neq': return actual !== rule.value
    case 'includes': return typeof actual === 'string' && typeof rule.value === 'string' && actual.toLowerCase().includes(rule.value.toLowerCase())
    case 'gt': return typeof actual === 'number' && typeof rule.value === 'number' && actual > rule.value
    case 'gte': return typeof actual === 'number' && typeof rule.value === 'number' && actual >= rule.value
    case 'lt': return typeof actual === 'number' && typeof rule.value === 'number' && actual < rule.value
    case 'lte': return typeof actual === 'number' && typeof rule.value === 'number' && actual <= rule.value
  }
}

function dependencies(field: Field) {
  return [field.visibleWhen?.field, field.requiredWhen?.field, field.calculation?.left, field.calculation?.right]
    .filter((id): id is string => Boolean(id))
}

function orderFields(fields: Field[]): Field[] {
  const byId = new Map(fields.map(field => [field.id, field]))
  if (byId.size !== fields.length) throw new Error('Field IDs must be unique.')
  if (byId.has('requestedAmount') || byId.has('insuranceType')) throw new Error('Requested amount and insurance type are reserved field IDs.')
  const active = new Set<string>()
  const complete = new Set<string>()
  const sorted: Field[] = []
  function visit(field: Field) {
    if (complete.has(field.id)) return
    if (active.has(field.id)) throw new Error('Circular dependency at ' + field.label + '.')
    active.add(field.id)
    for (const id of dependencies(field)) {
      const parent = byId.get(id)
      if (!parent) throw new Error(field.label + ' references missing field ' + id + '.')
      visit(parent)
    }
    active.delete(field.id)
    complete.add(field.id)
    sorted.push(field)
  }
  fields.forEach(visit)
  return sorted
}

export function checkConfiguration(config: Configuration) {
  const ordered = orderFields(config.form.fields)
  const rawSchema = toJsonSchema(config.form)
  for (const field of ordered) {
    if (['dropdown', 'radio'].includes(field.type) && (!field.options.length || new Set(field.options).size !== field.options.length)) {
      throw new Error(field.label + ' requires unique choices.')
    }
    if (field.min !== undefined && field.max !== undefined && field.min > field.max) throw new Error(field.label + ' has invalid limits.')
    if (field.calculation && (field.type !== 'number' || [field.calculation.left, field.calculation.right].some(id => ordered.find(item => item.id === id)?.type !== 'number'))) {
      throw new Error('Calculations require numeric fields.')
    }
    if (field.type !== 'group' && field.children.length) throw new Error('Only repeatable groups can contain fields.')
    if (field.type === 'group') {
      if (!field.children.length || field.children.some(child => child.type === 'group' || child.type === 'file')) throw new Error('Groups require at least one child and support basic fields.')
      checkFields(field.children.map(child => ({ ...child, children: [] })))
    }
  }
  const ids = new Set([...ordered.map(field => field.id), 'requestedAmount', 'insuranceType'])
  const stages = new Map(config.workflow.stages.map(stage => [stage.id, stage]))
  if (stages.size !== config.workflow.stages.length) throw new Error('Stage IDs must be unique.')
  if (config.workflow.stages[0].role !== 'Claims Officer') throw new Error('The first stage must be assigned to Claims Officer.')
  const checked = new Set<string>()
  const active = new Set<string>()
  function visit(id: string) {
    if (active.has(id)) throw new Error('Workflow routes must advance without cycles.')
    if (checked.has(id)) return
    const stage = stages.get(id)
    if (!stage) throw new Error('Unknown workflow stage ' + id + '.')
    if (Boolean(stage.escalationRole) !== Boolean(stage.escalationHours)) throw new Error(stage.label + ' needs both escalation hours and role.')
    active.add(id)
    stage.routes.forEach(route => visit(route.next))
    if (stage.next) visit(stage.next)
    active.delete(id)
    checked.add(id)
  }
  visit(config.workflow.stages[0].id)
  if (checked.size !== stages.size) throw new Error('All stages must be reachable from the first stage.')
  const rules = [...config.eligibility, ...config.documents.flatMap(doc => doc.when || []), ...config.workflow.stages.flatMap(stage => stage.routes.map(route => route.when))]
  if (rules.some(rule => !ids.has(rule.field))) throw new Error('A rule references an unknown field.')
  if (new Set(config.documents.map(doc => doc.label)).size !== config.documents.length) throw new Error('Required document labels must be unique.')
  return rawSchema
}

function checkFields(fields: Field[]) {
  const ordered = orderFields(fields)
  for (const field of ordered) {
    if (['dropdown', 'radio'].includes(field.type) && (!field.options.length || new Set(field.options).size !== field.options.length)) throw new Error(field.label + ' requires unique choices.')
    if (field.min !== undefined && field.max !== undefined && field.min > field.max) throw new Error(field.label + ' has invalid limits.')
    if (field.calculation && (field.type !== 'number' || [field.calculation.left, field.calculation.right].some(id => ordered.find(item => item.id === id)?.type !== 'number'))) throw new Error('Calculations require numeric fields.')
  }
}

interface PublishedField {
  title: string
  type: string
  enum?: string[]
  minimum?: number
  maximum?: number
  items?: PublishedForm
  'x-field': Field['type']
  'x-required': boolean
  'x-visible-when'?: Condition
  'x-required-when'?: Condition
  'x-calculation'?: Field['calculation']
}
export interface PublishedForm {
  type: 'object'
  properties: Record<string, PublishedField>
  required: string[]
  additionalProperties: false
}

export function formFromSchema(schema: PublishedForm): Form {
  return { fields: Object.entries(schema.properties).map(([id, field]) => ({
    id, label: field.title, type: field['x-field'], required: field['x-required'] ?? schema.required.includes(id),
    options: field.enum ?? [], min: field.minimum, max: field.maximum,
    visibleWhen: field['x-visible-when'], requiredWhen: field['x-required-when'], calculation: field['x-calculation'],
    children: field.items ? formFromSchema(field.items).fields : [],
  })) }
}

function toJsonSchema(form: Form) {
  function object(fields: Field[]): PublishedForm {
    const properties = Object.fromEntries(fields.map(field => {
      const type = ({ number: 'number', checkbox: 'boolean', group: 'array' } as Record<string,string>)[field.type] || 'string'
      const schema = {
        title: field.label, type, 'x-field': field.type,
        ...(field.type === 'date' && { format: 'date' }),
        ...(['dropdown', 'radio'].includes(field.type) && { enum: field.options }),
        ...(field.type === 'number' && { minimum: field.min, maximum: field.max }),
        ...(field.type === 'group' && { items: object(field.children.map(child => ({ ...child, children: [] }))) }),
        'x-required': field.required, 'x-visible-when': field.visibleWhen, 'x-required-when': field.requiredWhen, 'x-calculation': field.calculation,
      }
      return [field.id, schema]
    }))
    return { type: 'object', properties, required: fields.filter(field => field.required && !field.visibleWhen && !field.calculation).map(field => field.id), additionalProperties: false }
  }
  return { $schema: 'https://json-schema.org/draft/2020-12/schema', ...object(form.fields) }
}

export function validateForm(form: Form, raw: Answers) {
  const answers: Answers = Object.create(null)
  const errors: Record<string, string> = Object.create(null)
  const visible: string[] = []
  const required: string[] = []
  for (const field of orderFields(form.fields)) {
    if (field.visibleWhen && !matches(field.visibleWhen, answers)) continue
    visible.push(field.id)
    const isRequired = field.required || Boolean(field.requiredWhen && matches(field.requiredWhen, answers))
    if (isRequired) required.push(field.id)
    let input = Object.hasOwn(raw, field.id) ? raw[field.id] : undefined
    if (field.calculation) {
      const { left, right, operator } = field.calculation
      const a = answers[left]
      const b = answers[right]
      input = undefined
      if (typeof a === 'number' && typeof b === 'number') {
        input = operator === 'add' ? a + b : operator === 'subtract' ? a - b : operator === 'multiply' ? a * b : b === 0 ? undefined : a / b
        if (input === undefined) errors[field.id] = field.label + ' cannot divide by zero.'
      }
    }
    if (input === undefined || input === null || input === '' || (Array.isArray(input) && !input.length)) {
      if (isRequired && !errors[field.id]) errors[field.id] = field.label + ' is required.'
      continue
    }
    let valid = false
    switch (field.type) {
      case 'number':
        valid = typeof input === 'number' && Number.isFinite(input) && input >= (field.min ?? -Infinity) && input <= (field.max ?? Infinity)
        break
      case 'checkbox': valid = typeof input === 'boolean' && (!isRequired || input); break
      case 'dropdown':
      case 'radio': valid = typeof input === 'string' && field.options.includes(input); break
      case 'date': {
        const parsed = typeof input === 'string' ? Date.parse(input + 'T00:00:00.000Z') : NaN
        valid = typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input) && Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0,10) === input
        break
      }
      case 'file': valid = typeof input === 'string' && /^[a-f0-9]{24}$/.test(input); break
      case 'text': valid = typeof input === 'string' && input.trim().length > 0 && input.length <= 4000; break
      case 'group': {
        valid = Array.isArray(input) && input.length <= 15 && input.every(row => row && typeof row === 'object' && !Array.isArray(row))
        if (valid && Array.isArray(input)) {
          input = input.map((row, index) => {
            const result = validateForm({ fields: field.children.map(child => ({ ...child, children: [] })) }, row)
            for (const [key, message] of Object.entries(result.errors)) errors[field.id + '.' + index + '.' + key] = message
            return result.answers
          })
        }
        break
      }
    }
    if (valid) answers[field.id] = input
    else errors[field.id] = field.label + ' has an invalid value.'
  }
  return { answers, errors, visible, required }
}

export function ruleContext(answers: Answers, requestedAmount: number, insuranceType: string): Answers {
  return { ...answers, requestedAmount, insuranceType }
}
export function requiredDocuments(config: Configuration, context: Answers) {
  return config.documents.filter(doc => !doc.when || matches(doc.when, context))
}
export function nextStage(workflow: Workflow, stage: Stage, context: Answers) {
  const id = stage.routes.find(route => matches(route.when, context))?.next ?? stage.next
  return workflow.stages.find(candidate => candidate.id === id)
}

