import { Plus, Trash2 } from 'lucide-react'
import { reviewRoles, type Stage } from '../../../../shared'
import { FieldLabel } from '../../components/ui/feedback'
import { defaultRule, RuleInput, type Choice } from '../rules/RuleInput'
import { configurationId } from '../../utils/configuration-id'

/** Configure stage assignments, routes, rejection, and escalation. */
export function WorkflowEditor({ stages, fields, change }: {stages:Stage[];fields:Choice[];change:(stages:Stage[])=>void}) {
  function update(stage:Stage) { change(stages.map(item => item.id===stage.id?stage:item)) }
  function remove(id:string) { change(stages.filter(stage => stage.id!==id).map(stage => ({ ...stage,next:stage.next===id?undefined:stage.next,routes:stage.routes.filter(route => route.next!==id) }))) }
  return <div className="form-stack">
    {stages.map((stage,index) => {
      const options = stages.filter(item=>item.id!==stage.id)
      const stageSelect = (value:string | undefined,onChange:(id:string)=>void,empty:string) => <select value={value??''} onChange={e => onChange(e.target.value)}><option value="">{empty}</option>{options.map(item => <option value={item.id} key={item.id}>{item.label}</option>)}</select>
      return <article className="editor-card" key={stage.id}>
        <div className="toolbar"><strong>{index===0?'Entry stage':'Approval stage '+index}</strong>{index>0 && <button className="button subtle push" aria-label={'Remove stage '+stage.label} onClick={() => remove(stage.id)}><Trash2 size={16}/></button>}</div>
        <div className="editor-grid form-stack"><FieldLabel label="Stage name"><input value={stage.label} onChange={e => update({...stage,label:e.target.value})}/></FieldLabel><FieldLabel label="Assigned role"><select value={stage.role} onChange={e => update({...stage,role:e.target.value as Stage['role']})} disabled={index===0}>{reviewRoles.map(role => <option key={role}>{role}</option>)}</select></FieldLabel><FieldLabel label="Default route">{stageSelect(stage.next,id => update({...stage,next:id||undefined}),'Finish as approved')}</FieldLabel></div>
        <label className="inline"><input type="checkbox" checked={stage.allowReject} onChange={e => update({...stage,allowReject:e.target.checked})}/> Allow rejection at this stage</label>
        <div className="editor-grid"><FieldLabel label="Escalate after (hours)"><input type="number" min={1} value={stage.escalationHours??''} onChange={e => update({...stage,escalationHours:e.target.value?e.target.valueAsNumber:undefined})}/></FieldLabel><FieldLabel label="Escalation role"><select value={stage.escalationRole??''} onChange={e => update({...stage,escalationRole:(e.target.value||undefined) as Stage['role']|undefined})}><option value="">No escalation</option>{reviewRoles.map(role => <option key={role}>{role}</option>)}</select></FieldLabel></div>
        {!!stage.routes.length && <h3>Conditional routes</h3>}
        {stage.routes.map((route,i) => <fieldset key={i}><RuleInput rule={route.when} fields={fields} change={when => update({...stage,routes:stage.routes.map((item,j) => j===i?{...item,when}:item)})} remove={() => update({...stage,routes:stage.routes.filter((_,j) => j!==i)})}/>
          <FieldLabel label="Route to stage">{stageSelect(route.next,next => update({...stage,routes:stage.routes.map((item,j) => j===i?{...item,next}:item)}),'Choose a stage')}</FieldLabel></fieldset>)}
        <button className="button subtle" disabled={!options.length} onClick={() => update({...stage,routes:[...stage.routes,{when:defaultRule(fields),next:options[0].id}]})}><Plus size={15}/> Conditional route</button>
      </article>
    })}
    <button className="button secondary" onClick={() => change([...stages,{id:configurationId('s'),label:'New approval stage',role:'Reviewer',routes:[],allowReject:true}])}><Plus size={16}/> Add stage</button>
  </div>
}
