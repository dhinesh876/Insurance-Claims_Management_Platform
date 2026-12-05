import type { AuthConfig } from './config/env'
import express from 'express'
import path from 'node:path'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { registerApi } from './routes/api'
import { apiCors } from './middleware/cors'
import { errorHandler } from './common/errors/error-handler'

/** Compose shared middleware, route modules, and the client build. */
export function createApp(auth: AuthConfig) {
  const app = express()
  app.disable('x-powered-by')
  app.use('/api', apiCors())
  app.use(express.json({ limit: '256kb' }))
  registerApi(app, auth)
  const dist = fileURLToPath(new URL('../../client/dist/', import.meta.url))
  if (existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist))
    app.get('/{*route}', (_req, res) => res.sendFile(path.join(dist, 'index.html')))
  }
  app.use(errorHandler)
  return app
}
