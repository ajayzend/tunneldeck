/**
 * Defense-in-depth scrubbing for anything copied out of the app (event
 * log entries, diagnostics reports). The backend is the authoritative
 * redaction boundary (domain.Event.Message must never carry secrets) —
 * this is a best-effort second pass, not a substitute for that guarantee.
 */
const SECRET_PATTERNS: RegExp[] = [
  /\bAKIA[0-9A-Z]{16}\b/g, // AWS access key id
  /\b[A-Za-z0-9/+=]{40}\b/g, // AWS-secret-key-shaped base64 blob
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, // JWT
  /\b(authorization|cookie|token|password|secret|signature)=([^&\s]+)/gi,
  /\bBearer\s+[A-Za-z0-9._-]+/gi,
]

export function redactSecrets(text: string): string {
  return SECRET_PATTERNS.reduce((acc, pattern) => acc.replace(pattern, '[redacted]'), text)
}
