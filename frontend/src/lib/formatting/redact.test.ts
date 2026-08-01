import {describe, expect, it} from 'vitest'
import {redactSecrets} from './redact'

describe('redactSecrets', () => {
  it('redacts AWS access key ids', () => {
    expect(redactSecrets('profile uses AKIAABCDEFGHIJKLMNOP')).not.toContain('AKIAABCDEFGHIJKLMNOP')
  })

  it('redacts bearer tokens', () => {
    const out = redactSecrets('Authorization: Bearer abc123.def456-ghi789')
    expect(out).not.toContain('abc123.def456-ghi789')
    expect(out).toContain('[redacted]')
  })

  it('redacts token/secret/password/signature query params', () => {
    const out = redactSecrets('https://example.com/callback?token=supersecret&other=1')
    expect(out).not.toContain('supersecret')
  })

  it('redacts JWT-shaped strings', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U'
    expect(redactSecrets(`session=${jwt}`)).not.toContain(jwt)
  })

  it('leaves ordinary event text untouched', () => {
    const line = 'nebulous-db-dev: session exited (signal terminated)'
    expect(redactSecrets(line)).toBe(line)
  })
})
