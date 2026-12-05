import type { Condition, Configuration, Field, Form } from '../../../../shared/types/schema'
import { orderFields } from '../../../../shared/validation/validate'

/** Check form dependencies, workflow reachability, and administrator-defined rules before publication. */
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

/** Recover the client field configuration from the published JSON Schema. */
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
