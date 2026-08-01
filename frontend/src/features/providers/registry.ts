import type {AwsSsmConfig, K8sConfig, ProviderConfig, ProviderKind, SshConfig} from '@/lib/backend'

export interface ProviderFieldDescriptor {
  name: string
  label: string
  type: 'text' | 'number'
  required?: boolean
  placeholder?: string
  helpText?: string
}

export interface ProviderRegistryEntry {
  kind: ProviderKind
  label: string
  /** The mock adapter treats all three as fully working so the UI/tests
   * can exercise the whole provider-neutral flow; the real backend only
   * implements "awsssm" today (see docs/BACKEND_CONTRACTS.md). This flag
   * is a UI hint for "coming soon" styling — actual submission is still
   * gated by the adapter, not this value. */
  backedByRealServer: boolean
  fields: ProviderFieldDescriptor[]
  values: (config: ProviderConfig) => Record<string, string>
  buildConfig: (values: Record<string, string>) => ProviderConfig
  summarize: (config: ProviderConfig) => [string, string][]
}

function asAwsSsm(config: ProviderConfig): AwsSsmConfig {
  return config.kind === 'awsssm' ? config.awsssm : {profile: '', region: '', target: ''}
}
function asSsh(config: ProviderConfig): SshConfig {
  return config.kind === 'ssh' ? config.ssh : {host: ''}
}
function asK8s(config: ProviderConfig): K8sConfig {
  return config.kind === 'k8s' ? config.k8s : {context: '', namespace: '', resource: ''}
}

export const providerRegistry: Record<ProviderKind, ProviderRegistryEntry> = {
  awsssm: {
    kind: 'awsssm',
    label: 'AWS SSM',
    backedByRealServer: true,
    fields: [
      {name: 'profile', label: 'AWS profile', type: 'text', required: true, placeholder: 'my-dev-profile'},
      {name: 'region', label: 'Region', type: 'text', required: true, placeholder: 'us-east-1'},
      {
        name: 'target',
        label: 'Target (instance ID)',
        type: 'text',
        required: true,
        placeholder: 'mi-0123456789abcdef0',
      },
      {
        name: 'documentName',
        label: 'Document name',
        type: 'text',
        helpText: 'Defaults to AWS-StartPortForwardingSessionToRemoteHost',
      },
    ],
    values: (config) => {
      const c = asAwsSsm(config)
      return {profile: c.profile, region: c.region, target: c.target, documentName: c.documentName ?? ''}
    },
    buildConfig: (v) => ({
      kind: 'awsssm',
      awsssm: {
        profile: v.profile ?? '',
        region: v.region ?? '',
        target: v.target ?? '',
        documentName: v.documentName || undefined,
      },
    }),
    summarize: (config) => {
      const c = asAwsSsm(config)
      return [
        ['Profile', c.profile],
        ['Region', c.region],
        ['Target', c.target],
      ]
    },
  },
  ssh: {
    kind: 'ssh',
    label: 'SSH',
    backedByRealServer: false,
    fields: [
      {name: 'host', label: 'Host', type: 'text', required: true, placeholder: 'jump.example.com'},
      {name: 'user', label: 'User', type: 'text', placeholder: 'deploy'},
      {name: 'port', label: 'SSH port', type: 'number', placeholder: '22'},
      {name: 'identityFile', label: 'Identity file', type: 'text', placeholder: '~/.ssh/id_ed25519'},
    ],
    values: (config) => {
      const c = asSsh(config)
      return {host: c.host, user: c.user ?? '', port: c.port ? String(c.port) : '', identityFile: c.identityFile ?? ''}
    },
    buildConfig: (v) => ({
      kind: 'ssh',
      ssh: {
        host: v.host ?? '',
        user: v.user || undefined,
        port: v.port ? Number(v.port) : undefined,
        identityFile: v.identityFile || undefined,
      },
    }),
    summarize: (config) => {
      const c = asSsh(config)
      return [
        ['Host', c.host],
        ['User', c.user ?? '—'],
        ['Port', String(c.port ?? 22)],
      ]
    },
  },
  k8s: {
    kind: 'k8s',
    label: 'Kubernetes',
    backedByRealServer: false,
    fields: [
      {name: 'context', label: 'Context', type: 'text', required: true, placeholder: 'staging-cluster'},
      {name: 'namespace', label: 'Namespace', type: 'text', required: true, placeholder: 'apps'},
      {name: 'resource', label: 'Resource', type: 'text', required: true, placeholder: 'service/my-svc'},
    ],
    values: (config) => {
      const c = asK8s(config)
      return {context: c.context, namespace: c.namespace, resource: c.resource}
    },
    buildConfig: (v) => ({
      kind: 'k8s',
      k8s: {context: v.context ?? '', namespace: v.namespace ?? '', resource: v.resource ?? ''},
    }),
    summarize: (config) => {
      const c = asK8s(config)
      return [
        ['Context', c.context],
        ['Namespace', c.namespace],
        ['Resource', c.resource],
      ]
    },
  },
}

export const PROVIDER_KINDS: ProviderKind[] = ['awsssm', 'ssh', 'k8s']
