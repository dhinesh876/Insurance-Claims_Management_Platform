// Load environment and DNS settings before importing the TypeScript server.
import './src/config/environment.js'
await import('./src/server.ts')
