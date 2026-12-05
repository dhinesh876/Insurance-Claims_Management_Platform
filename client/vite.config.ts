import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const root = loadEnv(mode, fileURLToPath(new URL('../', import.meta.url)), 'PORT')
  const server = loadEnv(mode, fileURLToPath(new URL('../server/', import.meta.url)), 'PORT')
  const port = process.env.PORT || root.PORT || server.PORT || '5000'
  return { plugins: [react()], server: { proxy: { '/api': 'http://localhost:' + port } } }
})
