import { Types } from 'mongoose'
import { checkConfiguration, configurationSchema, validateForm, type Configuration, type Role, type Status } from '../src/engines'
import { defaultSlaHours } from '../src/config/env'
import { passwordHash } from '../src/modules/auth/auth.service'
import { Claim, Organization, Product, Published, User } from '../src/common/database/models'

const products = [
  { type:'Vehicle', name:'Vehicle Insurance', description:'Report damage, theft, or a vehicle accident.', coverage:500_000 },
  { type:'Property', name:'Property Insurance', description:'Report damage to an insured building or its contents.', coverage:2_000_000 },
  { type:'Travel', name:'Travel Insurance', description:'Claim eligible travel disruption and baggage expenses.', coverage:300_000 },
  { type:'Health', name:'Health Insurance', description:'Submit eligible treatment and hospital expenses.', coverage:900_000 },
  { type:'Personal Accident', name:'Personal Accident Insurance', description:'Submit an accidental injury claim with supporting records.', coverage:700_000 },
]
export const demoOrganizations = [{slug:'harbor',name:'Harbor Mutual'}, {slug:'cedar',name:'Cedar Assurance'}, {slug:'summit',name:'Summit Cover'}]
export const demoRoles: Array<{key:string;role:Role;name:string}> = [
  {key:'admin',role:'Organization Admin',name:'Asha Mehta'}, {key:'officer',role:'Claims Officer',name:'Dev Shah'},
  {key:'reviewer',role:'Reviewer',name:'Kiran Rao'}, {key:'reviewer2',role:'Reviewer',name:'Lina Das'},
  {key:'customer',role:'Customer',name:'Nila Sen'}, {key:'customer2',role:'Customer',name:'Ravi Nair'}, {key:'customer3',role:'Customer',name:'Priya Jain'},
]

export function demoConfiguration(type = 'Vehicle', coverageLimit = 500_000): Configuration {
  const vehicle = type === 'Vehicle'
  return configurationSchema.parse({
    coverageLimit, slaHours:defaultSlaHours(), eligibility:[{field:'policyActive',operator:'eq',value:true}],
    documents:[{label:vehicle?'Repair estimate':'Supporting invoice'}, ...(vehicle ? [{label:'Incident report',when:{field:'involved',operator:'eq',value:true}}] : [])],
    form:{fields:[
      {id:'policy',label:'Policy reference',type:'text',required:true},
      {id:'policyActive',label:'The policy was active on the incident date',type:'checkbox',required:true},
      {id:'incidentDate',label:'Incident date',type:'date',required:true},
      {id:'description',label:'Describe what happened',type:'text',required:true},
      {id:'category',label:'Claim category',type:'dropdown',required:true,options:vehicle?['Accident','Damage','Theft']:['Incident','Loss','Expense']},
      {id:'baseCost',label:'Estimated cost (INR)',type:'number',min:0},
      {id:'fees',label:'Additional fees (INR)',type:'number',min:0},
      {id:'estimate',label:'Total estimated cost (INR)',type:'number',calculation:{left:'baseCost',operator:'add',right:'fees'}},
      ...(vehicle ? [
        {id:'involved',label:'Another vehicle was involved',type:'checkbox'},
        {id:'vehicles',label:'Other vehicles',type:'group',required:true,visibleWhen:{field:'involved',operator:'eq',value:true},children:[
          {id:'registration',label:'Registration number',type:'text',required:true},
          {id:'damage',label:'Damage severity',type:'radio',options:['Minor','Major']},
        ]},
      ] : []),
    ]},
    workflow:{stages:[
      {id:'verify',label:'Initial verification',role:'Claims Officer',next:'review',escalationRole:'Organization Admin',escalationHours:24},
      {id:'review',label:'Standard review',role:'Reviewer',routes:[{when:{field:'requestedAmount',operator:'gt',value:100000},next:'senior'}]},
      {id:'senior',label:'High-value approval',role:'Organization Admin'},
    ]},
  })
}

/** Create repeatable fictional demo data while preserving existing records. */
export async function seedDemo(password: string) {
  const passwordDigest = await passwordHash(password)
  await User.updateOne({ email:'super@claimflow.example' }, { $setOnInsert:{
    name:'Maya Iyer',role:'Super Admin',passwordHash:passwordDigest,active:true,
  } },{upsert:true})
  for(const org of demoOrganizations) {
    const tenant = await Organization.findOneAndUpdate({slug:org.slug},{$setOnInsert:org},{upsert:true,new:true})
    const members = new Map<string,Types.ObjectId>()
    for(const account of demoRoles) {
      const email = account.key+'@'+org.slug+'.example'
      const user = await User.findOneAndUpdate({email},{$setOnInsert:{name:account.name,role:account.role,orgId:tenant._id,passwordHash:passwordDigest,active:true}},{upsert:true,new:true})
      if(String(user.orgId)!==String(tenant._id)) throw new Error('Demo account conflicts with an existing account: '+email)
      members.set(account.key,user._id)
    }
    for(const entry of products) {
      const draft=demoConfiguration(entry.type,entry.coverage)
      const product = await Product.findOneAndUpdate({orgId:tenant._id,name:entry.name},{$setOnInsert:{type:entry.type,description:entry.description,draft,sequence:0}},{upsert:true,new:true})
      const release = await Published.findOneAndUpdate({orgId:tenant._id,productId:product._id,number:1},{$setOnInsert:{config:draft,insuranceType:entry.type,jsonSchema:checkConfiguration(draft)}},{upsert:true,new:true})
      await Product.updateOne({_id:product._id,current:{$exists:false}},{$set:{ current:release._id,sequence:release.number }})
      for(let i=0;i<7;i++) {
        const status:Status = (['Pending','Approved','Rejected','Needs information','Draft','Pending','Approved'] as const)[i]
        const stage=draft.workflow.stages[i===5?1:0]
        const now=Date.now()
        const submittedAt=new Date(now-(i+1)*8*3_600_000)
        const amount=30500+i*21500
        const ownerId=members.get((['customer','customer2','customer3'] as const)[i%3])!
        const number='CF-'+org.slug.toUpperCase()+'-'+entry.type.slice(0,3).toUpperCase()+'-'+(i+1)
        const terminal=status==='Approved'||status==='Rejected'
        const active=status==='Pending'||status==='Needs information'
        const answers=validateForm(draft.form,{policy:'POL-'+(1000+i),policyActive:true,incidentDate:new Date(now-86400000).toISOString().slice(0,10),description:'Fictional incident for the '+entry.name+' demonstration.',category:entry.type==='Vehicle'?'Damage':'Incident',baseCost:amount-500,fees:500,involved:false}).answers
        const docLabel=draft.documents[0].label
        const demoEvidence=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5RcAAAAASUVORK5CYII=','base64')
        await Claim.updateOne({orgId:tenant._id,number},{$setOnInsert:{
          ownerId,productId:product._id,releaseId:release._id,productName:entry.name,insuranceType:entry.type,status,amount,answers,
          approvedAmount:status==='Approved'?amount-500:undefined,
          submittedAt:status==='Draft'?undefined:submittedAt, decidedAt:terminal?new Date(submittedAt.getTime()+Math.min((i+1)*8-1,18)*3_600_000):undefined,
          dueAt:status==='Draft'?undefined:new Date(now+(i===0?8:i===5?-3:48)*3_600_000),
          stageId:status==='Draft'?undefined:stage.id, stageLabel:status==='Draft'?undefined:stage.label,
          assignedRole:active?stage.role:undefined,assignedTo:active?members.get(i===5?'reviewer':'officer'):undefined,
          stageDueAt:status==='Pending'&&i===0?new Date(now+4*3_600_000):undefined,
          documents:status==='Draft'?[]:[{label:docLabel,filename:'demo-evidence.png',contentType:'image/png',state:i===0?'Pending':'Verified',data:demoEvidence}],
          audit:[{at:submittedAt,actor:'Demo seeder',kind:status==='Draft'?'Draft created':active&&status==='Pending'?'Assigned':status==='Needs information'?'Information requested':status,detail:'Fictional claim for demonstrating '+status.toLowerCase()+' activity.',customer:status==='Needs information'||terminal,role:status==='Pending'?stage.role:undefined,recipientId:status==='Pending'?members.get(i===5?'reviewer':'officer'):undefined}],
        }},{upsert:true,timestamps:false,setDefaultsOnInsert:true})
        await Claim.updateOne({orgId:tenant._id,number,createdAt:{$exists:false}},{$set:{createdAt:submittedAt,updatedAt:submittedAt}},{timestamps:false})
      }
    }
  }
}
