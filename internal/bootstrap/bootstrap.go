// Package bootstrap wires the application core (supervisor, providers,
// application.Service) together the same way for every client. cmd/tdctl
// and cmd/tunneldeck both call Wire so the two clients can never end up
// wiring the core differently.
package bootstrap

import (
	"context"
	"fmt"

	"tunneldeck/internal/application"
	"tunneldeck/internal/config"
	"tunneldeck/internal/domain"
	"tunneldeck/internal/platform/clock"
	"tunneldeck/internal/platform/process"
	"tunneldeck/internal/supervisor"
	"tunneldeck/providers/awsssm"
)

// SkippedTunnel records a config entry that couldn't be registered because
// its provider isn't supported yet.
type SkippedTunnel struct {
	ID     string
	Reason string
}

// Result bundles everything a client needs after wiring the core.
type Result struct {
	Supervisor *supervisor.Supervisor
	Service    *application.Service
	// Registered lists tunnel IDs successfully validated and registered,
	// in config order.
	Registered []string
	Skipped    []SkippedTunnel
}

// Wire builds the supervisor, the AWS SSM provider (with its Idaptive auth
// strategy), and the application Service, then registers every tunnel in
// cfg. configPath is threaded through so the Service can persist
// AddTunnel/UpdateTunnel/RemoveTunnel changes back to the same file it was
// loaded from.
func Wire(appCtx context.Context, cfg *config.File, configPath string) (*Result, error) {
	sup := supervisor.New(appCtx).WithClock(clock.Real{})

	auth := awsssm.NewIdaptiveAuth(cfg.AWSAuth, process.ExecRunner{}, clock.Real{})
	provider := awsssm.NewProvider(process.ExecRunner{}, auth, sup.Emit)
	providers := map[string]domain.Provider{provider.Name(): provider}

	svc := application.New(sup, cfg, configPath, providers)

	res := &Result{Supervisor: sup, Service: svc}
	for _, spec := range cfg.Tunnels {
		p, ok := providers[spec.ProviderName]
		if !ok {
			res.Skipped = append(res.Skipped, SkippedTunnel{ID: spec.ID, Reason: fmt.Sprintf("unsupported provider %q", spec.ProviderName)})
			continue
		}
		if err := p.Validate(&spec); err != nil {
			return nil, fmt.Errorf("tunnel %q: %w", spec.ID, err)
		}
		sup.Add(spec, p)
		res.Registered = append(res.Registered, spec.ID)
	}

	return res, nil
}
