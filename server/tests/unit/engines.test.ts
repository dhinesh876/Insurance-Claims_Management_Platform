import { describe, expect, it } from 'vitest'
import { checkConfiguration, nextStage, requiredDocuments, ruleContext, validateForm } from '../../src/engines'
import { demoConfiguration } from '../../seeders/demo'

describe('configuration engines', () => {
  it('renders conditional repeatable fields and ignores hidden inputs', () => {
    const {form} = demoConfiguration()
    const hidden = validateForm(form,{involved:false, vehicles:[{registration:'UNUSED'}]})
    expect(hidden.visible).not.toContain('vehicles')
    expect(hidden.answers).not.toHaveProperty('vehicles')
    const shown = validateForm(form,{involved:true,vehicles:[{}]})
    expect(shown.required).toContain('vehicles')
    expect(shown.errors['vehicles.0.registration']).toContain('required')
  })
  it('calculates values instead of accepting client-provided calculations', () => {
    const config=demoConfiguration()
    const output=validateForm(config.form,{baseCost:1000,fees:300,estimate:999999,incidentDate:'2026-02-30'})
    expect(output.answers.estimate).toBe(1300)
    expect(output.errors.incidentDate).toContain('invalid')
    expect(requiredDocuments(config,ruleContext({involved:true},6000,'Vehicle')).map(doc=>doc.label)).toContain('Incident report')
  })
  it('rejects missing fields, circular dependencies and cyclic workflows at publication', () => {
    const config=demoConfiguration()
    config.form.fields[0].requiredWhen={field:'missing',operator:'eq',value:true}
    expect(()=>checkConfiguration(config)).toThrow('missing field')
    config.form.fields[0].requiredWhen={field:'policyActive',operator:'eq',value:true}
    config.form.fields[1].visibleWhen={field:'policy',operator:'eq',value:'A'}
    expect(()=>checkConfiguration(config)).toThrow('Circular')
    const cyclic=demoConfiguration()
    cyclic.workflow.stages[2].next='verify'
    expect(()=>checkConfiguration(cyclic)).toThrow('cycles')
  })
  it('routes above the threshold and stores a standard JSON Schema', () => {
    const config=demoConfiguration()
    expect(checkConfiguration(config)).toMatchObject({type:'object',properties:{policy:{type:'string'}}})
    const review=config.workflow.stages[1]
    expect(nextStage(config.workflow,review,ruleContext({},100_000,'Vehicle'))).toBeUndefined()
    expect(nextStage(config.workflow,review,ruleContext({},100_001,'Vehicle'))?.id).toBe('senior')
  })
})
