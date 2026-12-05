import mongoose from 'mongoose'
import { createApp } from './app'
import { Claim, Organization, Product, Published, Session, User } from './common/database/models'

const uri = process.env.MONGODB_URI
const secret = process.env.JWT_SECRET
if (!uri || !secret || secret.length < 32) throw new Error('Set MONGODB_URI and a JWT_SECRET of at least 32 characters.')
// Initialize indexes before accepting requests that rely on uniqueness and expiry.
await mongoose.connect(uri)
await Promise.all([Claim.init(), Organization.init(), Product.init(), Published.init(), Session.init(), User.init()])
const port = Number(process.env.PORT ?? 3000)
const server = createApp(secret).listen(port, '0.0.0.0', () => console.log('ClaimFlow is listening on port ' + port))
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close(() => { void mongoose.disconnect() }))
}
