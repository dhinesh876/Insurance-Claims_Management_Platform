import dns from 'node:dns'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'

dotenv.config({
  path: ['../../../.env', '../../.env'].map(path => fileURLToPath(new URL(path, import.meta.url))),
})

// Apply optional DNS servers before the MongoDB driver resolves Atlas SRV records.
const dnsServers = process.env.DNS_SERVERS?.split(',').map(server => server.trim()).filter(Boolean)
if (dnsServers?.length) dns.setServers(dnsServers)
