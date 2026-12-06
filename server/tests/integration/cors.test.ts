import request from 'supertest'
import { expect, it, vi } from 'vitest'
import { createApp } from '../../src/app'

it('allows only configured cross-origin requests and responds to credentialed preflight', async () => {
  vi.stubEnv('CORS_ORIGINS', 'http://localhost:5173,https://frontend.example')
  try {
    vi.stubEnv('CLIENT_URL', 'http://client.example:5173')
    const app = request(createApp({ accessSecret: 'access', refreshSecret: 'refresh', accessSeconds: 900, refreshSeconds: 604800 }))
    const allowed = await app.options('/api/session').set('Origin', 'https://frontend.example')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type,x-claimflow').expect(204)
    expect(allowed.headers['access-control-allow-origin']).toBe('https://frontend.example')
    expect(allowed.headers['access-control-allow-credentials']).toBe('true')
    expect(allowed.headers['access-control-allow-headers'].toLowerCase()).toContain('x-claimflow')
    await app.get('/api/health').set('Origin', 'http://client.example:5173').expect(200)
    await app.get('/api/health').set('Origin', 'https://unlisted.example').expect(403)
    await app.get('/api/health').set('Host', 'localhost:3000').set('Origin', 'http://localhost:3000').expect(200)
    await app.get('/api/health').expect(200)
  } finally {
    vi.unstubAllEnvs()
  }
})
