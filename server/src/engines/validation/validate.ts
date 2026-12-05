import type { Answers, Field, Form } from '../schema'
import { matches } from '../rules/evaluate'

/** Resolve dependencies first and detect cycles before evaluating or publishing fields. */
function dependencies(field: Field) {
  return [field.visibleWhen?.field, field.requiredWhen?.field, field.calculation?.left, field.calculation?.right]
    .filter((id): id is string => Boolean(id))
}

export function orderFields(fields: Field[]): Field[] {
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

/** Validate visible answers and recompute calculated fields from source values. */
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
