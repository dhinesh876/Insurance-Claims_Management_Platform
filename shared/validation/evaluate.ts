import type { Answers, Condition, Configuration } from '../types/schema'

/** Evaluate an allowlisted comparison against an answer or routing context value. */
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

export function ruleContext(answers: Answers, requestedAmount: number, insuranceType: string): Answers {
  return { ...answers, requestedAmount, insuranceType }
}
export function requiredDocuments(config: Configuration, context: Answers) {
  return config.documents.filter(doc => !doc.when || matches(doc.when, context))
}
