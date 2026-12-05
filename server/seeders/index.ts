import '../src/config/environment.js'
import mongoose from 'mongoose'
import { connectDatabase } from '../src/config/db'
import { seedPassword } from '../src/config/env'
import { log } from '../src/config/logger'
import { seedDemo } from './demo'
import { Claim, Organization, Product, Published, User } from '../src/common/database/models'

const password = seedPassword()
if (!password || password.length < 10 || Buffer.byteLength(password) > 72) {
  throw new Error('Set a SEED_DEFAULT_PASSWORD of at least 10 characters and at most 72 bytes.')
}
await connectDatabase()
try {
  await Promise.all([Claim.init(),Organization.init(),Product.init(),Published.init(),User.init()])
  await seedDemo(password)
  log('info', 'Fictional demo organizations, accounts, products, and claims are ready.')
} finally {
  await mongoose.disconnect()
}
