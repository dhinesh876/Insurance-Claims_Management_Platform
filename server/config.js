import dns from 'node:dns'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) })

const dnsServers = process.env.DNS_SERVERS?.split(',').map(server => server.trim()).filter(Boolean)
if (dnsServers?.length) dns.setServers(dnsServers)
