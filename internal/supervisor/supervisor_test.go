package supervisor

import (
	"context"
	"errors"
	"testing"
	"time"

	"tunneldeck/internal/domain"
	"tunneldeck/internal/platform/clock/clocktest"
)

func TestSupervisor_Remove_StopsAndUnregisters(t *testing.T) {
	fc := clocktest.New(time.Unix(0, 0))
	sess := newFakeSession()
	p := &fakeProvider{startFunc: func(int) (domain.Session, error) { return sess, nil }}

	sup := New(context.Background()).WithClock(fc)
	spec := domain.TunnelSpec{ID: "t1"}
	tun := sup.Add(spec, p, WithBackoff(testBackoff()))

	tun.Start()
	waitFor(t, func() bool { return p.startCount() == 1 })
	sess.markReady()
	waitForState(t, tun, domain.StateConnected)

	if err := sup.Remove(context.Background(), "t1"); err != nil {
		t.Fatalf("Remove: %v", err)
	}
	if !sess.stopped() {
		t.Fatalf("expected the underlying session to be stopped")
	}
	if _, err := sup.Snapshot("t1"); err == nil {
		t.Fatalf("expected tunnel to be unregistered after Remove")
	}
	if got := len(sup.Snapshots()); got != 0 {
		t.Fatalf("expected 0 snapshots after Remove, got %d", got)
	}
}

func TestSupervisor_Remove_UnknownID_ReturnsNotFound(t *testing.T) {
	sup := New(context.Background())
	err := sup.Remove(context.Background(), "missing")
	var nf *ErrNotFound
	if !errors.As(err, &nf) {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
}

func TestSupervisor_Remove_IsIdempotentAfterAlreadyStopped(t *testing.T) {
	fc := clocktest.New(time.Unix(0, 0))
	sess := newFakeSession()
	p := &fakeProvider{startFunc: func(int) (domain.Session, error) { return sess, nil }}

	sup := New(context.Background()).WithClock(fc)
	spec := domain.TunnelSpec{ID: "t1"}
	tun := sup.Add(spec, p, WithBackoff(testBackoff()))
	tun.Start()
	waitFor(t, func() bool { return p.startCount() == 1 })

	if err := sup.Remove(context.Background(), "t1"); err != nil {
		t.Fatalf("first Remove: %v", err)
	}
	// Removing again must be a clean not-found, not a panic or hang.
	var nf *ErrNotFound
	if err := sup.Remove(context.Background(), "t1"); !errors.As(err, &nf) {
		t.Fatalf("expected ErrNotFound on second Remove, got %v", err)
	}
}
