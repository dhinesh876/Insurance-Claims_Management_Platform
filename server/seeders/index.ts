import '../src/config/environment.js'
import mongoose from 'mongoose'
import { seedDemo } from './demo'
import { Claim, Organization, Product, Published, User } from '../src/common/database/models'

if (!process.env.MONGODB_URI || !process.env.DEMO_PASSWORD || process.env.DEMO_PASSWORD.length < 10) {
  throw new Error('Set MONGODB_URI and a DEMO_PASSWORD of at least 10 characters in .env.')
}
await mongoose.connect(process.env.MONGODB_URI)
try {
  await Promise.all([Claim.init(),Organization.init(),Product.init(),Published.init(),User.init()])
  await seedDemo(process.env.DEMO_PASSWORD)
  console.log('Fictional demo organizations, accounts, products, and claims are ready.')
} finally {
  await mongoose.disconnect()
}
