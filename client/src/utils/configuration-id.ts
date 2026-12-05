/** Generate an editor ID on both HTTPS and a local HTTP connection. */
export function configurationId(prefix: 'f' | 's') {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return prefix + Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}
