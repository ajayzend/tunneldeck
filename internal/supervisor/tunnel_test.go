package supervisor

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"tunneldeck/internal/domain"
	"tunneldeck/internal/platform/clock/clocktest"
)

// --- test doubles -----------------------------------------------------

type fakeSession struct {
	ready     chan struct{}
	readyOnce sync.Once
	done      chan domain.DoneResult
	stopCount int32
}

func newFakeSession() *fakeSession {
	return &fakeSession{ready: make(chan struct{}), done: make(chan domain.DoneResult, 1)}
}

func (s *fakeSession) Ready() <-chan struct{}         { return s.ready }
func (s *fakeSession) Done() <-chan domain.DoneResult { return s.done }

func (s *fakeSession) markReady() { s.readyOnce.Do(func() { close(s.ready) }) }

func (s *fakeSession) finish(res domain.DoneResult) {
	select {
	case s.done <- res:
	default:
	}
}

func (s *fakeSession) Stop(ctx context.Context) error {
	atomic.AddInt32(&s.stopCount, 1)
	s.finish(domain.DoneResult{Class: domain.FailureCancellation, Err: context.Canceled})
	return nil
}

func (s *fakeSession) stopped() bool { return atomic.LoadInt32(&s.stopCount) > 0 }

type fakeProvider struct {
	mu sync.Mutex

	checkAuthCalls   int
	checkAuthFunc    func(call int) error
	authenticateFunc func() error

	starts      int
	startFunc   func(call int) (domain.Session, error)
	startedSess []domain.Session
}

func (p *fakeProvider) Name() string                           { return "fake" }
func (p *fakeProvider) Validate(spec *domain.TunnelSpec) error { return nil }

func (p *fakeProvider) CheckAuth(ctx context.Context, spec *domain.TunnelSpec) error {
	p.mu.Lock()
	p.checkAuthCalls++
	n := p.checkAuthCalls
	f := p.checkAuthFunc
	p.mu.Unlock()
	if f != nil {
		return f(n)
	}
	return nil
}

func (p *fakeProvider) Authenticate(ctx context.Context, spec *domain.TunnelSpec) error {
	p.mu.Lock()
	f := p.authenticateFunc
	p.mu.Unlock()
	if f != nil {
		return f()
	}
	return nil
}

func (p *fakeProvider) Start(ctx context.Context, spec *domain.TunnelSpec) (domain.Session, error) {
	p.mu.Lock()
	p.starts++
	n := p.starts
	p.mu.Unlock()

	sess, err := p.startFunc(n)
	if err == nil {
		p.mu.Lock()
		p.startedSess = append(p.startedSess, sess)
		p.mu.Unlock()
	}
	return sess, err
}

func (p *fakeProvider) startCount() int {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.starts
}

// sessionBox lets a test's startFunc append fakeSessions from the Tunnel's
// goroutine while the test goroutine reads them concurrently.
type sessionBox struct {
	mu    sync.Mutex
	items []*fakeSession
}

func (b *sessionBox) add(s *fakeSession) {
	b.mu.Lock()
	b.items = append(b.items, s)
	b.mu.Unlock()
}

func (b *sessionBox) len() int {
	b.mu.Lock()
	defer b.mu.Unlock()
	return len(b.items)
}

func (b *sessionBox) at(i int) *fakeSession {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.items[i]
}

// --- helpers ------------------------------------------------------------

func waitFor(t *testing.T, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if cond() {
			return
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatalf("timed out waiting for condition")
}

func waitForState(t *testing.T, tun *Tunnel, want domain.TunnelState) {
	t.Helper()
	waitFor(t, func() bool { return tun.Snapshot().State == want })
}

// settle gives a just-spawned goroutine a chance to reach its
// t.clock.After(...) registration before the test advances the fake clock.
// Production code registers these synchronously where practical (see
// scheduleReconnect, connect, markReady), but the goroutine that *reaches*
// that registration is still scheduled by the Go runtime, not the test.
func settle() { time.Sleep(15 * time.Millisecond) }

func noJitter(d time.Duration) time.Duration { return d }

func testBackoff() Backoff {
	return Backoff{Base: 10 * time.Millisecond, Max: 80 * time.Millisecond, Reset: 50 * time.Millisecond, Jitter: noJitter}
}

func newTunnelForTest(fc *clocktest.Fake, p domain.Provider) *Tunnel {
	spec := domain.TunnelSpec{ID: "t1"}
	return NewTunnel(context.Background(), spec, p, fc, func(domain.Event) {}, WithBackoff(testBackoff()))
}

// --- tests ---------------------------------------------------------------

func TestTunnel_SuccessfulConnection(t *testing.T) {
	fc := clocktest.New(time.Unix(0, 0))
	sess := newFakeSession()
	p := &fakeProvider{startFunc: func(int) (domain.Session, error) { return sess, nil }}
	tun := newTunnelForTest(fc, p)

	tun.Start()
	waitFor(t, func() bool { return p.startCount() == 1 })
	sess.markReady()
	waitForState(t, tun, domain.StateConnected)

	snap := tun.Snapshot()
	if snap.UpSince == nil {
		t.Fatalf("expected UpSince to be set once connected")
	}
}

func TestTunnel_ReadyGraceFallback(t *testing.T) {
	fc := clocktest.New(time.Unix(0, 0))
	sess := newFakeSession()
	p := &fakeProvider{startFunc: func(int) (domain.Session, error) { return sess, nil }}
	spec := domain.TunnelSpec{ID: "t1", Reconnect: domain.ReconnectPolicy{ReadyGrace: 20 * time.Millisecond}}
	tun := NewTunnel(context.Background(), spec, p, fc, func(domain.Event) {}, WithBackoff(testBackoff()))

	tun.Start()
	waitFor(t, func() bool { return p.startCount() == 1 })
	// Never call sess.markReady(); only the grace timer should mark it up.
	settle()
	fc.Advance(20 * time.Millisecond)
	waitForState(t, tun, domain.StateConnected)
}

func TestTunnel_ImmediateExit_SchedulesReconnect(t *testing.T) {
	fc := clocktest.New(time.Unix(0, 0))
	sess1 := newFakeSession()
	sess2 := newFakeSession()
	p := &fakeProvider{startFunc: func(n int) (domain.Session, error) {
		if n == 1 {
			return sess1, nil
		}
		return sess2, nil
	}}
	tun := newTunnelForTest(fc, p)

	tun.Start()
	waitFor(t, func() bool { return p.startCount() == 1 })
	sess1.finish(domain.DoneResult{Class: domain.FailureTransient, Err: errors.New("exited 1")})
	waitForState(t, tun, domain.StateReconnecting)

	settle()
	fc.Advance(testBackoff().Base)
	waitFor(t, func() bool { return p.startCount() == 2 })
	sess2.markReady()
	waitForState(t, tun, domain.StateConnected)
}

func TestTunnel_TransientDisconnect_BacksOffExponentially(t *testing.T) {
	fc := clocktest.New(time.Unix(0, 0))
	var sessions sessionBox
	p := &fakeProvider{startFunc: func(n int) (domain.Session, error) {
		s := newFakeSession()
		sessions.add(s)
		return s, nil
	}}
	tun := newTunnelForTest(fc, p)
	bo := testBackoff()

	tun.Start()
	waitFor(t, func() bool { return sessions.len() == 1 })
	sessions.at(0).markReady()
	waitForState(t, tun, domain.StateConnected)

	// Drop before the stable-reset window: backoff should double each time.
	sessions.at(0).finish(domain.DoneResult{Class: domain.FailureTransient})
	waitForState(t, tun, domain.StateReconnecting)
	settle()
	fc.Advance(bo.Base) // 10ms
	waitFor(t, func() bool { return sessions.len() == 2 })

	sessions.at(1).finish(domain.DoneResult{Class: domain.FailureTransient})
	waitForState(t, tun, domain.StateReconnecting)
	settle()
	fc.Advance(2 * bo.Base) // second delay should be ~20ms
	waitFor(t, func() bool { return sessions.len() == 3 })

	sessions.at(2).finish(domain.DoneResult{Class: domain.FailureTransient})
	waitForState(t, tun, domain.StateReconnecting)
	settle()
	fc.Advance(4 * bo.Base) // third delay should be ~40ms
	waitFor(t, func() bool { return sessions.len() == 4 })
}

func TestTunnel_CancellationDuringBackoff_DoesNotReconnect(t *testing.T) {
	fc := clocktest.New(time.Unix(0, 0))
	sess := newFakeSession()
	p := &fakeProvider{startFunc: func(int) (domain.Session, error) { return sess, nil }}
	tun := newTunnelForTest(fc, p)

	tun.Start()
	waitFor(t, func() bool { return p.startCount() == 1 })
	sess.finish(domain.DoneResult{Class: domain.FailureTransient})
	waitForState(t, tun, domain.StateReconnecting)

	if err := tun.Stop(context.Background()); err != nil {
		t.Fatalf("Stop: %v", err)
	}
	waitForState(t, tun, domain.StateStopped)

	// Advance past the scheduled reconnect delay; no new attempt must start.
	settle()
	fc.Advance(time.Second)
	time.Sleep(20 * time.Millisecond)
	if got := p.startCount(); got != 1 {
		t.Fatalf("expected no reconnect after Stop, got %d starts", got)
	}
	if tun.Snapshot().State != domain.StateStopped {
		t.Fatalf("expected state to remain stopped, got %s", tun.Snapshot().State)
	}
}

func TestTunnel_StableReset_ResetsBackoffAfterHoldingConnected(t *testing.T) {
	fc := clocktest.New(time.Unix(0, 0))
	var sessions sessionBox
	var events []domain.Event
	var mu sync.Mutex
	emit := func(e domain.Event) {
		mu.Lock()
		events = append(events, e)
		mu.Unlock()
	}
	p := &fakeProvider{startFunc: func(n int) (domain.Session, error) {
		s := newFakeSession()
		sessions.add(s)
		return s, nil
	}}
	bo := testBackoff()
	spec := domain.TunnelSpec{ID: "t1"}
	tun := NewTunnel(context.Background(), spec, p, fc, emit, WithBackoff(bo))

	tun.Start()
	waitFor(t, func() bool { return sessions.len() == 1 })
	sessions.at(0).markReady()
	waitForState(t, tun, domain.StateConnected)

	// Hold connected past the stable-reset window so backoff resets to base.
	settle()
	fc.Advance(bo.Reset)
	time.Sleep(20 * time.Millisecond)

	sessions.at(0).finish(domain.DoneResult{Class: domain.FailureTransient})
	waitForState(t, tun, domain.StateReconnecting)

	mu.Lock()
	var lastDelay time.Duration
	for _, e := range events {
		if e.Kind == domain.EventLog && e.NextDelay > 0 {
			lastDelay = e.NextDelay
		}
	}
	mu.Unlock()
	if lastDelay != bo.Base {
		t.Fatalf("expected reset backoff to equal base %s, got %s", bo.Base, lastDelay)
	}
}

func TestTunnel_AuthenticationExpiry_ReauthenticatesThenConnects(t *testing.T) {
	fc := clocktest.New(time.Unix(0, 0))
	sess := newFakeSession()
	authCalled := false
	p := &fakeProvider{
		checkAuthFunc: func(call int) error {
			if call == 1 {
				return errors.New("expired")
			}
			return nil
		},
		authenticateFunc: func() error {
			authCalled = true
			return nil
		},
		startFunc: func(int) (domain.Session, error) { return sess, nil },
	}
	tun := newTunnelForTest(fc, p)

	tun.Start()
	waitFor(t, func() bool { return p.startCount() == 1 })
	sess.markReady()
	waitForState(t, tun, domain.StateConnected)

	if !authCalled {
		t.Fatalf("expected Authenticate to be called after CheckAuth failed")
	}
}

func TestTunnel_FailedReauthentication_KeepsRetrying(t *testing.T) {
	fc := clocktest.New(time.Unix(0, 0))
	p := &fakeProvider{
		checkAuthFunc: func(int) error { return errors.New("still expired") },
		authenticateFunc: func() error {
			return domain.NewError(domain.FailureAuthentication, "auth", errors.New("login failed"))
		},
	}
	tun := newTunnelForTest(fc, p)
	bo := testBackoff()

	tun.Start()
	waitForState(t, tun, domain.StateAuthenticating)
	if p.startCount() != 0 {
		t.Fatalf("Start must not be called while unauthenticated")
	}

	settle()
	fc.Advance(bo.Base)
	waitFor(t, func() bool {
		p.mu.Lock()
		defer p.mu.Unlock()
		return p.checkAuthCalls >= 2
	})
	if tun.Snapshot().State != domain.StateAuthenticating {
		t.Fatalf("expected repeated auth retries to stay in authenticating, got %s", tun.Snapshot().State)
	}
}

func TestTunnel_ConfigurationFailure_FailsFastWithoutRetry(t *testing.T) {
	fc := clocktest.New(time.Unix(0, 0))
	p := &fakeProvider{
		checkAuthFunc: func(int) error { return errors.New("not authenticated") },
		authenticateFunc: func() error {
			return domain.NewError(domain.FailureConfiguration, "auth", errors.New("idpUrl not configured"))
		},
	}
	tun := newTunnelForTest(fc, p)

	tun.Start()
	waitForState(t, tun, domain.StateFailed)

	settle()
	fc.Advance(time.Second)
	time.Sleep(20 * time.Millisecond)
	p.mu.Lock()
	calls := p.checkAuthCalls
	p.mu.Unlock()
	if calls != 1 {
		t.Fatalf("expected exactly one CheckAuth call for a non-retryable configuration failure, got %d", calls)
	}
}

func TestTunnel_DuplicateStart_IsNoOp(t *testing.T) {
	fc := clocktest.New(time.Unix(0, 0))
	sess := newFakeSession()
	p := &fakeProvider{startFunc: func(int) (domain.Session, error) { return sess, nil }}
	tun := newTunnelForTest(fc, p)

	tun.Start()
	tun.Start()
	tun.Start()
	waitFor(t, func() bool { return p.startCount() == 1 })
	sess.markReady()
	waitForState(t, tun, domain.StateConnected)

	time.Sleep(20 * time.Millisecond)
	if got := p.startCount(); got != 1 {
		t.Fatalf("expected exactly one Start call across duplicate Start()s, got %d", got)
	}
}

func TestTunnel_IdempotentStop(t *testing.T) {
	fc := clocktest.New(time.Unix(0, 0))
	sess := newFakeSession()
	p := &fakeProvider{startFunc: func(int) (domain.Session, error) { return sess, nil }}
	tun := newTunnelForTest(fc, p)

	tun.Start()
	waitFor(t, func() bool { return p.startCount() == 1 })
	sess.markReady()
	waitForState(t, tun, domain.StateConnected)

	ctx := context.Background()
	if err := tun.Stop(ctx); err != nil {
		t.Fatalf("first Stop: %v", err)
	}
	if err := tun.Stop(ctx); err != nil {
		t.Fatalf("second Stop must also succeed: %v", err)
	}
	if err := tun.Stop(ctx); err != nil {
		t.Fatalf("third Stop must also succeed: %v", err)
	}
	waitForState(t, tun, domain.StateStopped)
	if got := atomic.LoadInt32(&sess.stopCount); got != 1 {
		t.Fatalf("expected the underlying session to be stopped exactly once, got %d", got)
	}
}
