import '../../src/config/environment.js'
import { randomBytes } from 'node:crypto'
import mongoose from 'mongoose'
import jwt from 'jsonwebtoken'
import type { MongoMemoryReplSet } from 'mongodb-memory-server'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mongoUri } from '../../src/config/env'
import { createApp } from '../../src/app'
import { passwordHash } from '../../src/modules/auth/auth.service'
import { demoConfiguration } from '../../seeders/demo'
import { Claim, Organization, Product, Published, Session, User } from '../../src/common/database/models'
import { checkConfiguration, type Role } from '../../src/engines'
import { formAnswers, png } from '../fixtures/claim'

let replica: MongoMemoryReplSet | undefined
const databaseName='claimflow_test_'+randomBytes(10).toString('hex')
const testModels=[Organization,User,Session,Product,Published,Claim]
const secret='claimflow-integration-test-secret-value'
const refreshSecret='separate-claimflow-refresh-test-secret'
const app=createApp({ accessSecret:secret, refreshSecret, accessSeconds:900, refreshSeconds:604800 })
const password='fictional-integration-password'
const makeAgent=()=>request.agent(app)
type Agent=ReturnType<typeof makeAgent>
let admin:Agent, customer:Agent, customer2:Agent, officer:Agent, reviewer:Agent, other:Agent
let productId:string
const mutate=(agent:Agent,method:'post'|'put'|'patch',route:string)=>agent[method](route).set('X-ClaimFlow','1')
async function signIn(email:string, loginPassword=password) {
  const agent=makeAgent()
  await mutate(agent,'post','/api/session').send({email,password:loginPassword}).expect(200)
  return agent
}
beforeAll(async()=>{
  const appUri=mongoUri()
  let uri=process.env.TEST_MONGODB_URI || (appUri?.startsWith('mongodb+srv://') ? appUri : undefined)
  if (!uri) {
    const { MongoMemoryReplSet }=await import('mongodb-memory-server')
    replica=await MongoMemoryReplSet.create({ replSet:{count:1,storageEngine:'wiredTiger'},binary:{version:'8.0.12'} })
    uri=replica.getUri()
  }
  await mongoose.connect(uri,{dbName:databaseName,serverSelectionTimeoutMS:15000})
  await Promise.all(testModels.map(model=>model.init()))
  const [one,two]=await Organization.create([{name:'One',slug:'one'},{name:'Two',slug:'two'}])
  const hash=await passwordHash(password)
  const roles:Record<string,Role>={admin:'Organization Admin',customer:'Customer',customer2:'Customer',officer:'Claims Officer',reviewer:'Reviewer',other:'Reviewer'}
  await User.create(Object.entries(roles).map(([key,role])=>({orgId:key==='other'?two._id:one._id,name:key,email:key+'@example.test',role,passwordHash:hash,active:true})))
  ;[admin,customer,customer2,officer,reviewer,other]=await Promise.all(Object.keys(roles).map(name=>signIn(name+'@example.test')))
  const draft=demoConfiguration()
  const product=await Product.create({orgId:one._id,name:'Vehicle Insurance',type:'Vehicle',description:'Test product',draft,sequence:1})
  const release=await Published.create({orgId:one._id,productId:product._id,number:1,insuranceType:'Vehicle',config:draft,jsonSchema:checkConfiguration(draft)})
  await Product.updateOne({_id:product._id},{$set:{current:release._id}})
  productId=String(product._id)
},600_000)
afterAll(async()=>{
  try {
    const database=mongoose.connection.db
    if(database?.databaseName===databaseName) {
      for(const model of testModels) {
        try {
          await database.dropCollection(model.collection.name)
        } catch(error) {
          if((error as { code?: number }).code!==26) throw error
        }
      }
    }
  } finally {
    await mongoose.disconnect()
    await replica?.stop()
  }
})
async function newClaim() {
  const created=await mutate(customer,'post','/api/claims').send({productId}).expect(201)
  const route='/api/claims/'+created.body._id
  const {body}=await customer.get(route).expect(200)
  return {route,...body}
}
const decision=(agent:Agent,route:string,action:string,revision:number,other:object={})=>mutate(agent,'post',route+'/action').send({action,revision,...other})
describe('ClaimFlow tenant and approval API',()=>{
  it('restores available sessions without treating a signed-out browser as an error',async()=>{
    const guest=makeAgent()
    const signedOut=await mutate(guest,'post','/api/session/restore').expect(200)
    expect(signedOut.body).toBeNull()
    await guest.get('/api/me').expect(401)
    const login=await mutate(guest,'post','/api/session').send({email:'customer@example.test',password}).expect(200)
    const active=await mutate(guest,'post','/api/session/restore').expect(200)
    expect(active.body.email).toBe('customer@example.test')
    expect(active.headers['set-cookie']).toBeUndefined()
    const headers=login.headers['set-cookie'] as unknown as string[]
    const refresh=headers.find(value=>value.startsWith('claimflow_refresh='))!.split(';')[0]
    const restored=await request(app).post('/api/session/restore').set('Cookie',refresh).set('X-ClaimFlow','1').expect(200)
    expect(restored.body).toMatchObject({ email:'customer@example.test', role:'Customer' })
    expect(restored.headers['set-cookie']).toEqual(expect.arrayContaining([expect.stringContaining('claimflow_access=')]))
    const expired=await request(app).post('/api/session/restore').set('Cookie',refresh).set('X-ClaimFlow','1').expect(200)
    expect(expired.body).toBeNull()
  },15000)
  it('rotates refresh tokens after access expiry and revokes both tokens on logout',async()=>{
    const client=request(app)
    const signedIn=await client.post('/api/session').set('X-ClaimFlow','1').send({email:'customer@example.test',password}).expect(200)
    const cookie=(response:{get(name:string):string|string[]|undefined},name:string) => {
      const header=response.get('set-cookie')
      const cookies=typeof header==='string'?[header]:header ?? []
      const found=cookies.find(value=>value.startsWith('claimflow_'+name+'='))
      expect(found).toContain('HttpOnly')
      return found!.split(';')[0]
    }
    const firstAccess=cookie(signedIn,'access')
    const firstRefresh=cookie(signedIn,'refresh')
    const payload=jwt.verify(firstAccess.split('=')[1],secret) as jwt.JwtPayload
    const refreshPayload=jwt.verify(firstRefresh.split('=')[1],refreshSecret) as jwt.JwtPayload
    expect(payload.exp!-payload.iat!).toBe(900)
    expect(refreshPayload.exp!-refreshPayload.iat!).toBe(604800)
    expect(()=>jwt.verify(firstRefresh.split('=')[1],secret)).toThrow()
    const expired=jwt.sign({sid:payload.sid},secret,{algorithm:'HS256',subject:payload.sub,issuer:'claimflow',audience:'access',expiresIn:-1})
    await client.get('/api/me').set('Cookie','claimflow_access='+expired).expect(401)
    await client.get('/api/me').set('Cookie',firstRefresh.replace('claimflow_refresh','claimflow_access')).expect(401)
    const rotate=()=>client.post('/api/session/refresh').set('X-ClaimFlow','1').set('Cookie',firstRefresh)
    const results=(await Promise.all([rotate(),rotate()])).sort((a,b)=>a.status-b.status)
    expect(results.map(result=>result.status)).toEqual([204,401])
    const access=cookie(results[0],'access')
    const refresh=cookie(results[0],'refresh')
    expect(refresh).not.toBe(firstRefresh)
    await rotate().expect(401)
    await client.get('/api/me').set('Cookie',access).expect(200)
    await client.delete('/api/session').set('X-ClaimFlow','1').set('Cookie',refresh).expect(204)
    await client.get('/api/me').set('Cookie',access).expect(401)
    await client.post('/api/session/refresh').set('X-ClaimFlow','1').set('Cookie',refresh).expect(401)
  })
  it('authenticates users and enforces permissions',async()=>{
    await request(app).get('/api/claims').expect(401)
    await customer.get('/api/users').expect(403)
    await mutate(customer,'post','/api/products/'+productId+'/publish').expect(403)
    await other.get('/api/products/'+productId+'/release').expect(404)
    await customer.post('/api/claims').send({productId}).expect(403)
  })
  it('provisions tenant accounts, requires a password change, and revokes old sessions',async()=>{
    await User.create({ name:'Super Test', email:'super@example.test', role:'Super Admin', active:true, passwordHash:await passwordHash(password) })
    const superAdmin=await signIn('super@example.test')
    const org=await mutate(superAdmin,'post','/api/organizations').send({
      name:'Provisioned Insurance', slug:'provisioned', admin:{name:'Provisioned Admin',email:'new-admin@example.test',password},
    }).expect(201)
    const newlyProvisionedAdmin=await signIn('new-admin@example.test')
    const adminProfile=await newlyProvisionedAdmin.get('/api/me').expect(200)
    expect(adminProfile.body).toMatchObject({orgId:org.body._id,role:'Organization Admin',mustChangePassword:true})
    await newlyProvisionedAdmin.get('/api/users').expect(403)
    const permanentPassword='new-fictional-password'
    await mutate(newlyProvisionedAdmin,'patch','/api/session/password').send({currentPassword:password,newPassword:permanentPassword}).expect(200)
    await newlyProvisionedAdmin.get('/api/users').expect(200)
    const input={name:'Provisioned Account',email:'provisioned-user@example.test',password}
    await mutate(newlyProvisionedAdmin,'post','/api/users').send({...input,role:'Organization Admin'}).expect(422)
    await mutate(newlyProvisionedAdmin,'post','/api/signup').send(input).expect(404)
    const roles=['Customer','Claims Officer','Reviewer']
    for (const role of roles) {
      const email='provisioned-'+role.toLowerCase().replace(' ','-')+'@example.test'
      const created=await mutate(newlyProvisionedAdmin,'post','/api/users').send({...input,role,email}).expect(201)
      expect(created.body).toMatchObject({orgId:org.body._id,role,mustChangePassword:true})
      expect(created.body).not.toHaveProperty('passwordHash')
      const fresh=await signIn(email)
      await fresh.get('/api/claims').expect(403)
    }
    const customerEmail='provisioned-customer@example.test'
    const provisioned=await signIn(customerEmail)
    const oldSession=await signIn(customerEmail)
    const change=(currentPassword:string,newPassword:string)=>mutate(provisioned,'patch','/api/session/password').send({currentPassword,newPassword})
    await change('incorrect-password',permanentPassword).expect(422)
    await provisioned.get('/api/claims').expect(403)
    await change(password,password).expect(422)
    const changed=await change(password,permanentPassword).expect(200)
    expect(changed.body.mustChangePassword).toBe(false)
    await provisioned.get('/api/claims').expect(200)
    await oldSession.get('/api/me').expect(401)
    await mutate(oldSession,'post','/api/session/refresh').expect(401)
    await mutate(makeAgent(),'post','/api/session').send({email:customerEmail,password}).expect(401)
    await signIn(customerEmail,permanentPassword)
    await change(permanentPassword,'another-demo-password').expect(200)
    await signIn(customerEmail,'another-demo-password')
  },30000)

  it('validates forms, protects documents, and keeps existing claims on their original release',async()=>{
    const {route,claim,release}=await newClaim()
    await customer2.get(route).expect(404)
    await other.get(route).expect(404)
    await officer.get(route).expect(404)
    const draft=await mutate(customer,'put',route).send({releaseId:release._id,amount:120000,answers:{involved:true},revision:claim.revision}).expect(200)
    const bad=await decision(customer,route,'submit',draft.body.revision).expect(422)
    expect(bad.body.details).toHaveProperty('policy')
    expect(bad.body.details).toHaveProperty('vehicles')
    const saved=await mutate(customer,'put',route).send({releaseId:release._id,amount:120000,answers:formAnswers,revision:draft.body.revision}).expect(200)
    await decision(customer,route,'submit',saved.body.revision).expect(422)
    const upload=await mutate(customer,'post',route+'/documents')
      .field('revision',String(saved.body.revision)).field('label','Repair estimate').attach('file',png,'estimate.png').expect(201)
    const docRoute=route+'/documents/'+upload.body.documentId
    await customer.get(docRoute).expect('Content-Type',/image\/png/).expect(200)
    await customer2.get(docRoute).expect(404)
    const submitted=await decision(customer,route,'submit',upload.body.claim.revision).expect(200)
    expect(submitted.body.stageId).toBe('verify')
    await other.get(docRoute).expect(404)
    await decision(other,route,'advance',submitted.body.revision).expect(404)
    await decision(customer,route,'advance',submitted.body.revision).expect(403)
    await decision(reviewer,route,'advance',submitted.body.revision).expect(403)
    await decision(officer,route,'advance',submitted.body.revision).expect(422)
    const verified=await mutate(officer,'patch',docRoute).send({state:'Verified',comment:'Legible',revision:submitted.body.revision}).expect(200)
    const requestInfo=await decision(officer,route,'request',verified.body.revision,{comment:'Please confirm the incident date.'}).expect(200)
    expect(requestInfo.body.status).toBe('Needs information')
    const response=await mutate(customer,'put',route).send({releaseId:release._id,amount:120000,answers:formAnswers,revision:requestInfo.body.revision}).expect(200)
    const resumed=await decision(customer,route,'submit',response.body.revision).expect(200)

    const newer=demoConfiguration()
    newer.form.fields[0].label='Updated policy field'
    newer.workflow.stages[1].routes[0].when.value=200000
    await mutate(admin,'put','/api/products/'+productId).send({name:'Vehicle Insurance',type:'Vehicle',description:'V2',draft:newer}).expect(200)
    const published=await mutate(admin,'post','/api/products/'+productId+'/publish').expect(201)
    expect(published.body.number).toBe(2)
    const newerClaim=await newClaim()
    expect(newerClaim.release.number).toBe(2)
    expect(newerClaim.release.config.form.fields[0].label).toBe('Updated policy field')
    const before=await officer.get(route).expect(200)
    expect(before.body.release.number).toBe(1)
    expect(before.body.release.config.form.fields[0].label).toBe('Policy reference')

    const [forward,duplicate]=await Promise.all([
      decision(officer,route,'advance',resumed.body.revision),decision(officer,route,'advance',resumed.body.revision),
    ])
    const responses=[forward,duplicate].sort((a,b)=>a.status-b.status)
    expect(responses.map(item=>item.status)).toEqual([200,409])
    expect(responses[0].body.stageId).toBe('review')
    const senior=await decision(reviewer,route,'advance',responses[0].body.revision).expect(200)
    expect(senior.body.stageId).toBe('senior')
    const approved=await decision(admin,route,'advance',senior.body.revision,{approvedAmount:110000}).expect(200)
    expect([approved.body.status,approved.body.approvedAmount]).toEqual(['Approved',110000])
    const newerSaved=await mutate(customer,'put',newerClaim.route).send({releaseId:newerClaim.release._id,amount:120000,answers:formAnswers,revision:newerClaim.claim.revision}).expect(200)
    const newerFile=await mutate(customer,'post',newerClaim.route+'/documents').field('revision',String(newerSaved.body.revision)).field('label','Repair estimate').attach('file',png,'estimate.png').expect(201)
    const newerSubmitted=await decision(customer,newerClaim.route,'submit',newerFile.body.claim.revision).expect(200)
    const newerVerified=await mutate(officer,'patch',newerClaim.route+'/documents/'+newerFile.body.documentId).send({state:'Verified',comment:'Legible',revision:newerSubmitted.body.revision}).expect(200)
    const newerReview=await decision(officer,newerClaim.route,'advance',newerVerified.body.revision).expect(200)
    const newerApproved=await decision(reviewer,newerClaim.route,'advance',newerReview.body.revision).expect(200)
    expect(newerApproved.body.status).toBe('Approved')
    const notifications=await customer.get('/api/notifications').expect(200)
    expect(notifications.body.some((item:{event:{kind:string}})=>item.event.kind==='Approved')).toBe(true)
    expect((await other.get('/api/claims').expect(200)).body.total).toBe(0)
    expect((await customer.get('/api/dashboard').expect(200)).body.metrics.approved).toBe(2)
  },30000)
})
