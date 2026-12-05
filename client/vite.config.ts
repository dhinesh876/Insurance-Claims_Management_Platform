import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ command, mode }) => {
  const plugins = [react()]
  if (command === 'build') return { plugins }

  const root = loadEnv(mode, fileURLToPath(new URL('../', import.meta.url)), 'PORT')
  const server = loadEnv(mode, fileURLToPath(new URL('../server/', import.meta.url)), 'PORT')
  const port = process.env.PORT || root.PORT || server.PORT || '5000'
  const target = 'http://localhost:' + port
  return { plugins, server: { proxy: {
    '/api': {
      target,
      changeOrigin: true,
      configure(proxy) {
        // Forward same-origin Vite requests as same-origin API requests, including LAN clients.
        proxy.on('proxyReq', (outgoing, incoming) => {
          const { host, origin } = incoming.headers
          if (host && origin === 'http://' + host) outgoing.setHeader('Origin', target)
        })
      },
    },
  } } }
})
