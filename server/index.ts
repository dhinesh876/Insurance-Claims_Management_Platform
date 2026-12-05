import 'dotenv/config'
import mongoose from 'mongoose'
import { createApp } from './app'

const uri = process.env.MONGODB_URI
const secret = process.env.JWT_SECRET
if (!uri || !secret || secret.length < 32) throw new Error('Set MONGODB_URI and a JWT_SECRET of at least 32 characters.')
await mongoose.connect(uri)
const port = Number(process.env.PORT ?? 3000)
const server = createApp(secret).listen(port, '0.0.0.0', () => console.log('ClaimFlow is listening on port ' + port))
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close(() => { void mongoose.disconnect() }))
}

