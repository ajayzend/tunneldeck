import {z} from 'zod'

export const idSchema = z
  .string()
  .min(1, 'ID is required')
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'Use lowercase letters, numbers, and hyphens only')

export const endpointSchema = z.object({
  host: z.string().min(1, 'Host is required'),
  port: z.coerce
    .number()
    .int()
    .min(1, 'Port must be between 1 and 65535')
    .max(65535, 'Port must be between 1 and 65535'),
})

export const basicsSchema = z.object({
  id: idSchema,
  displayName: z.string().min(1, 'Display name is required'),
  environment: z.enum(['dev', 'stage', 'prod']),
  tags: z.array(z.string()),
  local: endpointSchema,
  remote: endpointSchema,
  authProfileRef: z.string().min(1, 'Auth profile is required'),
})

export type BasicsValues = z.infer<typeof basicsSchema>

export const reconnectPolicySchema = z.object({
  baseDelayMs: z.coerce.number().int().min(0).optional(),
  maxDelayMs: z.coerce.number().int().min(0).optional(),
  stableResetMs: z.coerce.number().int().min(0).optional(),
  readyGraceMs: z.coerce.number().int().min(0).optional(),
})

/** Returns a field -> message map for the first failing rule per field
 * (good enough for inline form errors; not every possible Zod issue). */
export function firstErrorPerField(result: {success: boolean; error?: z.ZodError}): Record<string, string> {
  if (result.success || !result.error) return {}
  const out: Record<string, string> = {}
  for (const issue of result.error.issues) {
    const key = issue.path.join('.')
    if (!(key in out)) out[key] = issue.message
  }
  return out
}
