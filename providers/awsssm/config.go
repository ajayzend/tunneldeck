// Package awsssm is TunnelDeck's AWS SSM provider: it supervises
// `aws ssm start-session` port-forwards and authenticates via AWS SSO,
// including the Idaptive IdP warm-up needed on WSL. This is a direct
// behavioral port of ssm-manager-ui's src/connection.ts and src/aws.ts.
package awsssm

// Config is the normalized, AWS-SSM-specific portion of a TunnelSpec's
// ProviderConfig. It is validated once at load time (internal/config) so
// nothing downstream ever handles an untyped map.
type Config struct {
	Profile string
	Region  string
	Target  string // EC2 bastion / managed-instance ID

	// DocumentName defaults to AWS-StartPortForwardingSessionToRemoteHost
	// (remote-host forwarding) when empty.
	DocumentName string
}

func (Config) ProviderName() string { return "awsssm" }

const defaultDocumentName = "AWS-StartPortForwardingSessionToRemoteHost"

func (c Config) documentName() string {
	if c.DocumentName != "" {
		return c.DocumentName
	}
	return defaultDocumentName
}
