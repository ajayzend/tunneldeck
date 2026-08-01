package awsssm

import (
	"context"
	"fmt"

	"tunneldeck/internal/domain"
	"tunneldeck/internal/platform/process"
)

// Authenticator checks and establishes AWS SSO sessions for a profile. The
// production implementation is IdaptiveAuth (auth.go); tests inject a fake.
type Authenticator interface {
	CheckAuth(ctx context.Context, profile string) error
	// EnsureLogin runs an interactive login flow for profile, deduping
	// concurrent calls for the same profile, and reports progress (e.g.
	// the SSO verification URL/code) through emit tagged with tunnelID.
	EnsureLogin(ctx context.Context, profile, tunnelID string, emit func(domain.Event)) error
}

// Provider is TunnelDeck's AWS SSM tunnel provider. One Provider instance
// is shared across every awsssm-backed tunnel spec.
type Provider struct {
	runner process.Runner
	auth   Authenticator
	emit   func(domain.Event)
}

func NewProvider(runner process.Runner, auth Authenticator, emit func(domain.Event)) *Provider {
	return &Provider{runner: runner, auth: auth, emit: emit}
}

func (p *Provider) Name() string { return "awsssm" }

func (p *Provider) Validate(spec *domain.TunnelSpec) error {
	cfg, ok := spec.ProviderConfig.(Config)
	if !ok {
		return domain.NewError(domain.FailureConfiguration, "validate", fmt.Errorf("tunnel %q: provider config is not awsssm.Config", spec.ID))
	}
	missing := func(name string) error {
		return domain.NewError(domain.FailureConfiguration, "validate", fmt.Errorf("tunnel %q: missing %s", spec.ID, name))
	}
	switch {
	case cfg.Profile == "":
		return missing("profile")
	case cfg.Region == "":
		return missing("region")
	case cfg.Target == "":
		return missing("target")
	case spec.Remote.Host == "":
		return missing("remote host")
	case spec.Remote.Port <= 0 || spec.Remote.Port > 65535:
		return missing("valid remote port")
	case spec.Local.Port <= 0 || spec.Local.Port > 65535:
		return missing("valid local port")
	case spec.AuthProfileRef == "":
		return missing("auth profile ref")
	}
	return nil
}

func (p *Provider) CheckAuth(ctx context.Context, spec *domain.TunnelSpec) error {
	return p.auth.CheckAuth(ctx, spec.AuthProfileRef)
}

func (p *Provider) Authenticate(ctx context.Context, spec *domain.TunnelSpec) error {
	return p.auth.EnsureLogin(ctx, spec.AuthProfileRef, spec.ID, p.emit)
}

func (p *Provider) Start(ctx context.Context, spec *domain.TunnelSpec) (domain.Session, error) {
	cfg, ok := spec.ProviderConfig.(Config)
	if !ok {
		return nil, domain.NewError(domain.FailureConfiguration, "start", fmt.Errorf("tunnel %q: provider config is not awsssm.Config", spec.ID))
	}

	args := []string{
		"ssm", "start-session",
		"--profile", cfg.Profile,
		"--region", cfg.Region,
		"--target", cfg.Target,
		"--document-name", cfg.documentName(),
		"--parameters", fmt.Sprintf("host=%s,portNumber=%d,localPortNumber=%d", spec.Remote.Host, spec.Remote.Port, spec.Local.Port),
	}

	proc, err := p.runner.Start(process.Spec{Path: "aws", Args: args})
	if err != nil {
		return nil, domain.NewError(domain.FailureDependency, "start", err)
	}
	return newSession(proc), nil
}
