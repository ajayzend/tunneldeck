package supervisor

import (
	"context"
	"fmt"
	"sync"

	"tunneldeck/internal/domain"
	"tunneldeck/internal/platform/clock"
)

// ErrNotFound is returned by operations on an unknown tunnel ID.
type ErrNotFound struct{ ID string }

func (e *ErrNotFound) Error() string { return fmt.Sprintf("tunnel %q not found", e.ID) }

const defaultEventBuffer = 256

// Supervisor is the registry of all supervised tunnels for one running
// application instance. It owns the shared, bounded event buffer; each
// Tunnel only knows how to emit into it.
type Supervisor struct {
	appCtx context.Context
	clock  clock.Clock

	mu      sync.Mutex
	tunnels map[string]*Tunnel

	events chan domain.Event
}

func New(appCtx context.Context) *Supervisor {
	return &Supervisor{
		appCtx:  appCtx,
		clock:   clock.Real{},
		tunnels: make(map[string]*Tunnel),
		events:  make(chan domain.Event, defaultEventBuffer),
	}
}

// WithClock overrides the clock used for new tunnels (tests only).
func (s *Supervisor) WithClock(c clock.Clock) *Supervisor {
	s.clock = c
	return s
}

// Add registers a tunnel spec with its provider. The tunnel starts stopped.
func (s *Supervisor) Add(spec domain.TunnelSpec, provider domain.Provider, opts ...Option) *Tunnel {
	t := NewTunnel(s.appCtx, spec, provider, s.clock, s.emit, opts...)
	s.mu.Lock()
	s.tunnels[spec.ID] = t
	s.mu.Unlock()
	return t
}

func (s *Supervisor) emit(e domain.Event) {
	select {
	case s.events <- e:
	default:
		// Bounded buffer: drop rather than block a tunnel's goroutines on a
		// slow or absent consumer.
	}
}

// Emit publishes an event onto the shared bus. Exported so providers (e.g.
// an auth strategy reporting an SSO verification prompt) can report
// through the same bounded buffer as tunnel lifecycle events.
func (s *Supervisor) Emit(e domain.Event) { s.emit(e) }

// Events returns the shared event stream. There is exactly one consumer
// per running application (the CLI harness today, a Wails bridge later).
func (s *Supervisor) Events() <-chan domain.Event { return s.events }

func (s *Supervisor) get(id string) (*Tunnel, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	t, ok := s.tunnels[id]
	if !ok {
		return nil, &ErrNotFound{ID: id}
	}
	return t, nil
}

func (s *Supervisor) Start(id string) error {
	t, err := s.get(id)
	if err != nil {
		return err
	}
	t.Start()
	return nil
}

func (s *Supervisor) Stop(ctx context.Context, id string) error {
	t, err := s.get(id)
	if err != nil {
		return err
	}
	return t.Stop(ctx)
}

// Remove stops and unregisters a tunnel. Returns ErrNotFound if id isn't
// registered. Used when an edit replaces a tunnel's spec with a freshly
// built Tunnel actor rather than mutating a running one in place.
func (s *Supervisor) Remove(ctx context.Context, id string) error {
	t, err := s.get(id)
	if err != nil {
		return err
	}
	if err := t.Stop(ctx); err != nil {
		return err
	}
	s.mu.Lock()
	delete(s.tunnels, id)
	s.mu.Unlock()
	return nil
}

func (s *Supervisor) Snapshot(id string) (domain.Snapshot, error) {
	t, err := s.get(id)
	if err != nil {
		return domain.Snapshot{}, err
	}
	return t.Snapshot(), nil
}

func (s *Supervisor) Snapshots() []domain.Snapshot {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]domain.Snapshot, 0, len(s.tunnels))
	for _, t := range s.tunnels {
		out = append(out, t.Snapshot())
	}
	return out
}

// StopAll tears down every tunnel, ensuring no child process leaks on
// application exit. Errors are collected but do not stop the sweep.
func (s *Supervisor) StopAll(ctx context.Context) error {
	s.mu.Lock()
	all := make([]*Tunnel, 0, len(s.tunnels))
	for _, t := range s.tunnels {
		all = append(all, t)
	}
	s.mu.Unlock()

	var firstErr error
	for _, t := range all {
		if err := t.Stop(ctx); err != nil && firstErr == nil {
			firstErr = err
		}
	}
	return firstErr
}
