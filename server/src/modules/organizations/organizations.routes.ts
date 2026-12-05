import type { Express } from 'express'
import mongoose from 'mongoose'
import { z } from 'zod'
import { requireRole, user } from '../../middleware/authorization'
import { Organization, User } from '../../common/database/models'
import { accountInput, name, organizationSlug } from '../users/user-input'
import { passwordHash } from '../auth/auth.service'

/** Provision a tenant and its first administrator in a single transaction. */
export function registerOrganizationsRoutes(app: Express) {
  app.get('/api/organizations', async (_req, res) => {
    requireRole(user(res), 'Super Admin')
    res.json(await Organization.find().sort('name').lean())
  })
  app.post('/api/organizations', async (req, res) => {
    requireRole(user(res), 'Super Admin')
    const input = z.object({ name, slug: organizationSlug, admin: accountInput }).parse(req.body)
    const hash = await passwordHash(input.admin.password)
    const result = await mongoose.connection.transaction(async session => {
      const [org] = await Organization.create([{ name: input.name, slug: input.slug }], { session })
      await User.create([{
        orgId: org._id, name: input.admin.name, email: input.admin.email, passwordHash: hash,
        role: 'Organization Admin', mustChangePassword: true,
      }], { session })
      return org
    })
    res.status(201).json(result)
  })
}
