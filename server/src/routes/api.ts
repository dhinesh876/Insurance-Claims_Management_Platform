import type { AuthConfig } from '../config/env'
import type { Express } from 'express'
import { requirePermanentPassword, requireSession } from '../middleware/authentication'
import { verifyMutationRequest } from '../middleware/request-verification'
import { user } from '../middleware/authorization'
import { profile } from '../modules/auth/auth.service'
import { registerAuthRoutes } from '../modules/auth/auth.routes'
import { registerOrganizationsRoutes } from '../modules/organizations/organizations.routes'
import { registerUsersRoutes } from '../modules/users/users.routes'
import { registerProductsRoutes } from '../modules/products/products.routes'
import { registerVersionsRoutes } from '../modules/versions/versions.routes'
import { registerClaimsRoutes } from '../modules/claims/claims.routes'
import { registerDocumentsRoutes } from '../modules/documents/documents.routes'
import { registerNotificationsRoutes } from '../modules/notifications/notifications.routes'
import { registerDashboardRoutes } from '../modules/dashboard/dashboard.routes'

/** Register public endpoints first, then protect every feature route. */
export function registerApi(app: Express, auth: AuthConfig) {
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }))
  app.use('/api', verifyMutationRequest)
  registerAuthRoutes(app, auth)
  app.use('/api', requireSession(auth))
  app.get('/api/me', (_req, res) => res.json(profile(user(res))))
  app.use('/api', requirePermanentPassword)
  registerOrganizationsRoutes(app)
  registerUsersRoutes(app)
  registerProductsRoutes(app)
  registerVersionsRoutes(app)
  registerClaimsRoutes(app)
  registerDocumentsRoutes(app)
  registerNotificationsRoutes(app)
  registerDashboardRoutes(app)
  app.use('/api', (_req, res) => { res.status(404).json({ error: 'API route not found.' }) })
}
