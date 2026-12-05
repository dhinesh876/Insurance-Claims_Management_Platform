import type { Express } from 'express'
import { organization, requireRole, user } from '../../middleware/authorization'
import { User } from '../../common/database/models'
import { userInput } from './user-input'
import { passwordHash, profile } from '../auth/auth.service'

/** Manage staff and customer accounts within the current administrator’s tenant. */
export function registerUsersRoutes(app: Express) {
  app.get('/api/users', async (_req, res) => {
    requireRole(user(res), 'Organization Admin')
    res.json((await User.find({ orgId: organization(user(res)), active: true }).sort('name').lean()).map(profile))
  })
  app.post('/api/users', async (req, res) => {
    requireRole(user(res), 'Organization Admin')
    const input = userInput.parse(req.body)
    const account = await User.create({
      orgId: organization(user(res)), name: input.name, email: input.email, role: input.role,
      passwordHash: await passwordHash(input.password), mustChangePassword: true,
    })
    res.status(201).json(profile(account))
  })
}
