// Package application exposes a narrow, provider/UI-agnostic command
// surface over the supervisor and config. A future Wails bridge and this
// pass's CLI harness (cmd/tdctl) both call the same Service — neither
// depends on the other, and neither Wails nor terminal concerns leak
// into it.
package application

import (
	"context"
	"fmt"
	"sync"

	"tunneldeck/internal/config"
	"tunneldeck/internal/domain"
	"tunneldeck/internal/platform/diag"
	"tunneldeck/internal/supervisor"
)

// Service is the application core's single command surface. Tunnel
// mutations (Add/Update/Remove) always persist to config before applying
// in-memory, so the file on disk stays the durable source of truth.
type Service struct {
	sup       *supervisor.Supervisor
	providers map[string]domain.Provider

	mu         sync.Mutex
	cfg        *config.File
	configPath string
}

// New builds a Service. providers maps a TunnelSpec.ProviderName to the
// domain.Provider that handles it (currently just "awsssm").
func New(sup *supervisor.Supervisor, cfg *config.File, configPath string, providers map[string]domain.Provider) *Service {
	return &Service{sup: sup, providers: providers, cfg: cfg, configPath: configPath}
}

func (s *Service) List() []domain.Snapshot { return s.sup.Snapshots() }

func (s *Service) Snapshot(id string) (domain.Snapshot, error) { return s.sup.Snapshot(id) }

func (s *Service) Start(id string) error { return s.sup.Start(id) }

func (s *Service) Stop(ctx context.Context, id string) error { return s.sup.Stop(ctx, id) }

func (s *Service) StopAll(ctx context.Context) error { return s.sup.StopAll(ctx) }

func (s *Service) Events() <-chan domain.Event { return s.sup.Events() }

func (s *Service) Diagnostics() diag.Report { return diag.Run() }

func (s *Service) ConfigPath() string { return s.configPath }

func (s *Service) providerFor(name string) (domain.Provider, error) {
	p, ok := s.providers[name]
	if !ok {
		return nil, domain.NewError(domain.FailureConfiguration, "provider", fmt.Errorf("unsupported provider %q", name))
	}
	return p, nil
}

// AddTunnel validates spec, persists it to config, then registers it with
// the supervisor (stopped — the caller starts it explicitly if desired).
func (s *Service) AddTunnel(spec domain.TunnelSpec) error {
	provider, err := s.providerFor(spec.ProviderName)
	if err != nil {
		return err
	}
	if err := provider.Validate(&spec); err != nil {
		return err
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	for _, existing := range s.cfg.Tunnels {
		if existing.ID == spec.ID {
			return domain.NewError(domain.FailureConfiguration, "add-tunnel", fmt.Errorf("tunnel %q already exists", spec.ID))
		}
	}

	updated := *s.cfg
	updated.Tunnels = append(append([]domain.TunnelSpec{}, s.cfg.Tunnels...), spec)
	if err := config.Save(s.configPath, &updated); err != nil {
		return err
	}

	s.cfg = &updated
	s.sup.Add(spec, provider)
	return nil
}

// UpdateTunnel replaces an existing tunnel's spec. If the tunnel was
// running, the new one is started too — editing a live tunnel shouldn't
// silently leave it stopped.
func (s *Service) UpdateTunnel(ctx context.Context, spec domain.TunnelSpec) error {
	provider, err := s.providerFor(spec.ProviderName)
	if err != nil {
		return err
	}
	if err := provider.Validate(&spec); err != nil {
		return err
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	idx := indexOf(s.cfg.Tunnels, spec.ID)
	if idx == -1 {
		return domain.NewError(domain.FailureConfiguration, "update-tunnel", fmt.Errorf("tunnel %q not found", spec.ID))
	}

	tunnels := append([]domain.TunnelSpec{}, s.cfg.Tunnels...)
	tunnels[idx] = spec
	updated := *s.cfg
	updated.Tunnels = tunnels
	if err := config.Save(s.configPath, &updated); err != nil {
		return err
	}

	wasRunning := false
	if snap, err := s.sup.Snapshot(spec.ID); err == nil {
		wasRunning = snap.DesiredOn
	}
	if err := s.sup.Remove(ctx, spec.ID); err != nil {
		return err
	}

	s.cfg = &updated
	t := s.sup.Add(spec, provider)
	if wasRunning {
		t.Start()
	}
	return nil
}

// RemoveTunnel stops (if running), unregisters, and deletes a tunnel from
// config.
func (s *Service) RemoveTunnel(ctx context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	idx := indexOf(s.cfg.Tunnels, id)
	if idx == -1 {
		return domain.NewError(domain.FailureConfiguration, "remove-tunnel", fmt.Errorf("tunnel %q not found", id))
	}

	tunnels := append([]domain.TunnelSpec{}, s.cfg.Tunnels[:idx]...)
	tunnels = append(tunnels, s.cfg.Tunnels[idx+1:]...)
	updated := *s.cfg
	updated.Tunnels = tunnels
	if err := config.Save(s.configPath, &updated); err != nil {
		return err
	}

	if err := s.sup.Remove(ctx, id); err != nil {
		return err
	}
	s.cfg = &updated
	return nil
}

func indexOf(specs []domain.TunnelSpec, id string) int {
	for i, s := range specs {
		if s.ID == id {
			return i
		}
	}
	return -1
}
