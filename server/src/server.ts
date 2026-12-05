import mongoose from 'mongoose'
import { connectDatabase } from './config/db'
import { authConfig, bcryptRounds, defaultSlaHours, serverPort, uploadConfig } from './config/env'
import { log } from './config/logger'
import { createApp } from './app'
import { Claim, Organization, Product, Published, Session, User } from './common/database/models'

const auth = authConfig()
const port = serverPort()
// Fail fast on invalid operational settings before opening the listener.
bcryptRounds()
defaultSlaHours()
uploadConfig()
// Initialize indexes before accepting requests that rely on uniqueness and expiry.
await connectDatabase()
await Promise.all([Claim.init(), Organization.init(), Product.init(), Published.init(), Session.init(), User.init()])
const server = createApp(auth).listen(port, '0.0.0.0', () => log('info', 'ClaimFlow is listening on port ' + port))
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close(() => { void mongoose.disconnect() }))
}
