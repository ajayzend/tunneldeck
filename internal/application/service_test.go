package application

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	"tunneldeck/internal/config"
	"tunneldeck/internal/domain"
	"tunneldeck/internal/supervisor"
	"tunneldeck/providers/awsssm"
)

type fakeProvider struct{}

func (fakeProvider) Name() string                                           { return "awsssm" }
func (fakeProvider) Validate(spec *domain.TunnelSpec) error                 { return nil }
func (fakeProvider) CheckAuth(context.Context, *domain.TunnelSpec) error    { return nil }
func (fakeProvider) Authenticate(context.Context, *domain.TunnelSpec) error { return nil }
func (fakeProvider) Start(context.Context, *domain.TunnelSpec) (domain.Session, error) {
	return &fakeSession{ready: make(chan struct{}), done: make(chan domain.DoneResult, 1)}, nil
}

type fakeSession struct {
	ready chan struct{}
	done  chan domain.DoneResult
}

func (s *fakeSession) Ready() <-chan struct{}         { return s.ready }
func (s *fakeSession) Done() <-chan domain.DoneResult { return s.done }
func (s *fakeSession) Stop(context.Context) error {
	select {
	case s.done <- domain.DoneResult{Class: domain.FailureCancellation}:
	default:
	}
	return nil
}

// testSpec uses a tiny ReadyGrace so tests reach "connected" almost
// instantly on the real clock, without needing a fake clock wired through
// the whole application/supervisor stack.
func testSpec(id string, localPort int) domain.TunnelSpec {
	return domain.TunnelSpec{
		ID:             id,
		DisplayName:    id,
		Environment:    "dev",
		Local:          domain.Endpoint{Host: "127.0.0.1", Port: localPort},
		Remote:         domain.Endpoint{Host: "db.internal", Port: 5432},
		ProviderName:   "awsssm",
		AuthProfileRef: "profile-a",
		ProviderConfig: awsssm.Config{Profile: "profile-a", Region: "us-east-1", Target: "mi-1"},
		Reconnect:      domain.ReconnectPolicy{ReadyGrace: 5 * time.Millisecond},
	}
}

func newTestService(t *testing.T) (*Service, string) {
	t.Helper()
	dir := t.TempDir()
	path := filepath.Join(dir, "config.yaml")
	cfg := &config.File{}
	if err := config.Save(path, cfg); err != nil {
		t.Fatalf("seed config: %v", err)
	}
	sup := supervisor.New(context.Background())
	providers := map[string]domain.Provider{"awsssm": fakeProvider{}}
	return New(sup, cfg, path, providers), path
}

func waitForRunning(t *testing.T, svc *Service, id string) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		snap, err := svc.Snapshot(id)
		if err == nil && snap.State == domain.StateConnected {
			return
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s to be connected", id)
}

func TestAddTunnel_PersistsAndRegisters(t *testing.T) {
	svc, path := newTestService(t)
	spec := testSpec("t1", 15001)

	if err := svc.AddTunnel(spec); err != nil {
		t.Fatalf("AddTunnel: %v", err)
	}
	if _, err := svc.Snapshot("t1"); err != nil {
		t.Fatalf("expected tunnel registered with supervisor: %v", err)
	}

	loaded, err := config.Load(path)
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if len(loaded.Tunnels) != 1 || loaded.Tunnels[0].ID != "t1" {
		t.Fatalf("expected persisted tunnel t1, got %+v", loaded.Tunnels)
	}
}

func TestAddTunnel_RejectsDuplicateID(t *testing.T) {
	svc, _ := newTestService(t)
	spec := testSpec("t1", 15001)
	if err := svc.AddTunnel(spec); err != nil {
		t.Fatalf("first AddTunnel: %v", err)
	}
	if err := svc.AddTunnel(spec); err == nil {
		t.Fatalf("expected an error adding a duplicate id")
	}
}

func TestUpdateTunnel_PersistsAndRestartsIfRunning(t *testing.T) {
	svc, path := newTestService(t)
	spec := testSpec("t1", 15001)
	if err := svc.AddTunnel(spec); err != nil {
		t.Fatalf("AddTunnel: %v", err)
	}
	if err := svc.Start("t1"); err != nil {
		t.Fatalf("Start: %v", err)
	}
	waitForRunning(t, svc, "t1")

	updated := spec
	updated.DisplayName = "Renamed"
	updated.Remote.Port = 5433
	if err := svc.UpdateTunnel(context.Background(), updated); err != nil {
		t.Fatalf("UpdateTunnel: %v", err)
	}

	waitForRunning(t, svc, "t1")

	loaded, err := config.Load(path)
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if loaded.Tunnels[0].DisplayName != "Renamed" || loaded.Tunnels[0].Remote.Port != 5433 {
		t.Fatalf("expected persisted update, got %+v", loaded.Tunnels[0])
	}
}

func TestUpdateTunnel_LeavesStoppedTunnelStopped(t *testing.T) {
	svc, _ := newTestService(t)
	spec := testSpec("t1", 15001)
	if err := svc.AddTunnel(spec); err != nil {
		t.Fatalf("AddTunnel: %v", err)
	}
	// Never started.

	updated := spec
	updated.DisplayName = "Renamed"
	if err := svc.UpdateTunnel(context.Background(), updated); err != nil {
		t.Fatalf("UpdateTunnel: %v", err)
	}

	snap, err := svc.Snapshot("t1")
	if err != nil {
		t.Fatalf("Snapshot: %v", err)
	}
	if snap.DesiredOn {
		t.Fatalf("expected updating a stopped tunnel to leave it stopped")
	}
}

func TestRemoveTunnel_StopsUnregistersAndPersists(t *testing.T) {
	svc, path := newTestService(t)
	spec := testSpec("t1", 15001)
	if err := svc.AddTunnel(spec); err != nil {
		t.Fatalf("AddTunnel: %v", err)
	}

	if err := svc.RemoveTunnel(context.Background(), "t1"); err != nil {
		t.Fatalf("RemoveTunnel: %v", err)
	}
	if _, err := svc.Snapshot("t1"); err == nil {
		t.Fatalf("expected tunnel to be unregistered")
	}

	loaded, err := config.Load(path)
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if len(loaded.Tunnels) != 0 {
		t.Fatalf("expected no tunnels persisted, got %d", len(loaded.Tunnels))
	}
}

func TestRemoveTunnel_UnknownID_Errors(t *testing.T) {
	svc, _ := newTestService(t)
	if err := svc.RemoveTunnel(context.Background(), "missing"); err == nil {
		t.Fatalf("expected an error removing an unknown tunnel")
	}
}
