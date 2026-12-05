import mongoose from 'mongoose'
import { mongoUri } from './env'

/** Open the configured Atlas or local MongoDB connection without logging credentials. */
export async function connectDatabase() {
  const uri = mongoUri()
  if (!uri || uri.includes('<db_user>')) throw new Error('Set MONGO_URI to a MongoDB connection string.')
  await mongoose.connect(uri)
}
