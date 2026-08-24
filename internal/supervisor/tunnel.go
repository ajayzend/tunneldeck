// Package supervisor owns tunnel lifecycle, retry policy, and health for
// every provider. Providers must never implement their own reconnect loop;
// this is a direct port of ssm-manager-ui's connection.ts state machine,
// generalized behind domain.Provider/domain.Session.
package supervisor

import (
	"context"
	"errors"
	"sync"
	"time"

	"tunneldeck/internal/domain"
	"tunneldeck/internal/platform/clock"
)

// classifyErr extracts the FailureClass a provider explicitly attached to
// err (via *domain.Error), falling back to fallback when the error carries
// no classification of its own.
func classifyErr(err error, fallback domain.FailureClass) domain.FailureClass {
	var de *domain.Error
	if errors.As(err, &de) {
		return de.Class
	}
	return fallback
}

// Tunnel supervises one TunnelSpec: it owns the desired on/off intent,
// drives connection attempts through a provider, and retries on
// recoverable failure with backoff. Every mutable field is guarded by mu;
// background goroutines (attempt watchers, timers) only ever touch state
// through the methods below, each of which checks a generation number so
// callbacks from a superseded attempt can never corrupt current state —
// the Go equivalent of connection.ts's isCurrent() guard.
type Tunnel struct {
	spec     domain.TunnelSpec
	provider domain.Provider
	clock    clock.Clock
	backoff  Backoff
	emit     func(domain.Event)

	// appCtx is canceled only on whole-application shutdown; it bounds
	// provider calls and background waits so they don't outlive the app.
	// Per-tunnel Start/Stop is governed by desiredOn + generation, not by
	// canceling appCtx, so a Tunnel can be toggled on and off repeatedly.
	appCtx context.Context

	mu          sync.Mutex
	state       domain.TunnelState
	desiredOn   bool
	generation  int
	restarts    int
	upSince     *time.Time
	lastError   string
	backoffCur  time.Duration
	session     domain.Session
	stableEpoch int
}

// Option customizes a Tunnel at construction time. Tests use WithBackoff to
// disable jitter for deterministic delay assertions.
type Option func(*Tunnel)

// WithBackoff overrides the default (policy-derived) backoff.
func WithBackoff(b Backoff) Option {
	return func(t *Tunnel) {
		t.backoff = b
		t.backoffCur = b.Base
	}
}

func NewTunnel(appCtx context.Context, spec domain.TunnelSpec, provider domain.Provider, clk clock.Clock, emit func(domain.Event), opts ...Option) *Tunnel {
	backoff := BackoffFromPolicy(spec.Reconnect)
	t := &Tunnel{
		spec:       spec,
		provider:   provider,
		clock:      clk,
		backoff:    backoff,
		emit:       emit,
		appCtx:     appCtx,
		state:      domain.StateStopped,
		backoffCur: backoff.Base,
	}
	for _, opt := range opts {
		opt(t)
	}
	return t
}

func (t *Tunnel) readyGrace() time.Duration {
	if t.spec.Reconnect.ReadyGrace > 0 {
		return t.spec.Reconnect.ReadyGrace
	}
	return DefaultReadyGrace
}

// Start turns the tunnel on. It is a no-op if already desired on.
func (t *Tunnel) Start() {
	t.mu.Lock()
	if t.desiredOn {
		t.mu.Unlock()
		return
	}
	t.desiredOn = true
	t.restarts = 0
	t.backoffCur = t.backoff.Base
	t.generation++
	gen := t.generation
	t.mu.Unlock()

	t.log(gen, domain.SeverityInfo, "turned on")
	go t.connect(gen)
}

// Stop turns the tunnel off and tears down any active or in-flight
// attempt. It is idempotent and safe to call at any time, including
// concurrently with an in-progress connect attempt.
func (t *Tunnel) Stop(ctx context.Context) error {
	t.mu.Lock()
	if !t.desiredOn {
		t.mu.Unlock()
		return nil
	}
	t.desiredOn = false
	t.generation++ // invalidate any in-flight attempt, timer, or watcher
	gen := t.generation
	sess := t.session
	t.session = nil
	t.upSince = nil
	t.mu.Unlock()

	t.setState(gen, domain.StateStopping)

	if sess != nil {
		_ = sess.Stop(ctx)
	}

	// Only force the terminal "stopped" state if no newer Start() has
	// already begun a fresh attempt while we waited for teardown above.
	t.mu.Lock()
	if t.generation == gen {
		t.state = domain.StateStopped
	}
	t.mu.Unlock()
	t.log(gen, domain.SeverityInfo, "turned off — session torn down")
	return nil
}

// Toggle flips the tunnel's desired on/off state.
func (t *Tunnel) Toggle(ctx context.Context) {
	t.mu.Lock()
	on := t.desiredOn
	t.mu.Unlock()
	if on {
		_ = t.Stop(ctx)
	} else {
		t.Start()
	}
}

func (t *Tunnel) Snapshot() domain.Snapshot {
	t.mu.Lock()
	defer t.mu.Unlock()
	return domain.Snapshot{
		Spec:      t.spec,
		State:     t.state,
		DesiredOn: t.desiredOn,
		Restarts:  t.restarts,
		UpSince:   t.upSince,
		LastError: t.lastError,
	}
}

func (t *Tunnel) currentGeneration() int {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.generation
}

func (t *Tunnel) isCurrent(gen int) bool {
	return t.currentGeneration() == gen
}

// connect runs one connection attempt: authenticate, then start a
// provider session, then watch it for readiness and completion.
func (t *Tunnel) connect(gen int) {
	if !t.isCurrent(gen) {
		return
	}
	t.mu.Lock()
	if !t.desiredOn {
		t.mu.Unlock()
		return
	}
	restarts := t.restarts
	t.mu.Unlock()

	startState := domain.StateStarting
	if restarts > 0 {
		startState = domain.StateReconnecting
	}
	t.setState(gen, startState)

	if err := t.provider.CheckAuth(t.appCtx, &t.spec); err != nil {
		t.setState(gen, domain.StateAuthenticating)
		if authErr := t.provider.Authenticate(t.appCtx, &t.spec); authErr != nil {
			t.onAttemptFailed(gen, classifyErr(authErr, domain.FailureAuthentication), authErr, "")
			return
		}
		if err := t.provider.CheckAuth(t.appCtx, &t.spec); err != nil {
			t.onAttemptFailed(gen, classifyErr(err, domain.FailureAuthentication), err, "")
			return
		}
	}

	if !t.isCurrent(gen) {
		return
	}
	t.setState(gen, startState)

	sess, err := t.provider.Start(t.appCtx, &t.spec)
	if err != nil {
		t.onAttemptFailed(gen, classifyErr(err, domain.FailureDependency), err, "")
		return
	}

	t.mu.Lock()
	if t.generation != gen {
		t.mu.Unlock()
		_ = sess.Stop(t.appCtx)
		return
	}
	t.session = sess
	t.mu.Unlock()

	// Registered synchronously (not lazily inside the spawned goroutine) so
	// the grace deadline is anchored to "session just started", not to
	// whenever the goroutine happens to be scheduled.
	grace := t.clock.After(t.readyGrace())
	go t.watchReady(gen, sess, grace)
	go t.watchDone(gen, sess)
}

func (t *Tunnel) watchReady(gen int, sess domain.Session, grace <-chan time.Time) {
	select {
	case <-sess.Ready():
	case <-grace:
	case <-t.appCtx.Done():
		return
	}
	t.markReady(gen)
}

// markReady is idempotent: it is only ever meant to fire once per attempt,
// but tolerates being called twice (e.g. both the session's own ready
// signal and the grace timer firing in quick succession).
func (t *Tunnel) markReady(gen int) {
	t.mu.Lock()
	if t.generation != gen || t.state == domain.StateConnected {
		t.mu.Unlock()
		return
	}
	now := t.clock.Now()
	t.upSince = &now
	t.lastError = ""
	// stableEpoch invalidates any earlier stable-reset timer still pending
	// from a previous connected period within this same generation (a
	// dropped-then-reconnected tunnel never invalidates its generation, so
	// the generation check alone can't catch a stale timer here — this is
	// the Go equivalent of connection.ts's clearTimeout(stableTimer)).
	t.stableEpoch++
	epoch := t.stableEpoch
	t.mu.Unlock()

	t.setState(gen, domain.StateConnected)
	t.log(gen, domain.SeverityInfo, "up")

	reset := t.clock.After(t.backoff.Reset)
	go t.awaitStableReset(gen, epoch, reset)
}

// awaitStableReset resets the backoff to its base once a connection has
// held for the configured stable period, so the next drop retries fast.
func (t *Tunnel) awaitStableReset(gen, epoch int, reset <-chan time.Time) {
	select {
	case <-reset:
	case <-t.appCtx.Done():
		return
	}
	t.mu.Lock()
	if t.generation == gen && t.stableEpoch == epoch && t.state == domain.StateConnected {
		t.backoffCur = t.backoff.Base
	}
	t.mu.Unlock()
}

func (t *Tunnel) watchDone(gen int, sess domain.Session) {
	var res domain.DoneResult
	select {
	case res = <-sess.Done():
	case <-t.appCtx.Done():
		return
	}

	t.mu.Lock()
	if t.generation != gen {
		t.mu.Unlock()
		return
	}
	t.session = nil
	t.upSince = nil
	desiredOn := t.desiredOn
	t.mu.Unlock()

	if !desiredOn {
		// Stop() already drove the state to stopped/stopping.
		return
	}

	t.onAttemptFailed(gen, res.Class, res.Err, res.Message)
}

// onAttemptFailed records the failure and either schedules a reconnect
// (for retryable classes) or moves the tunnel to a terminal failed state.
// message, when non-empty, is a provider-supplied diagnostic (e.g. the last
// relevant line of subprocess output) that is more useful to show the user
// than err's generic "exit status N" text; it takes precedence over err.
func (t *Tunnel) onAttemptFailed(gen int, class domain.FailureClass, err error, message string) {
	t.mu.Lock()
	if t.generation != gen {
		t.mu.Unlock()
		return
	}
	t.restarts++
	switch {
	case message != "":
		t.lastError = message
	case err != nil:
		t.lastError = err.Error()
	default:
		t.lastError = ""
	}
	t.mu.Unlock()

	if !class.Retryable() {
		t.setState(gen, domain.StateFailed)
		t.log(gen, domain.SeverityError, "failed — not retrying ("+string(class)+")")
		return
	}

	nextState := domain.StateReconnecting
	if class == domain.FailureAuthentication {
		nextState = domain.StateAuthenticating
	}
	t.setState(gen, nextState)
	t.scheduleReconnect(gen)
}

func (t *Tunnel) scheduleReconnect(gen int) {
	t.mu.Lock()
	delay, next := t.backoff.next(t.backoffCur)
	t.backoffCur = next
	restarts := t.restarts
	t.mu.Unlock()

	// Registered synchronously, before emit, so that once a caller observes
	// this event the timer is guaranteed to already be pending.
	timer := t.clock.After(delay)

	t.emit(domain.Event{
		TunnelID:     t.spec.ID,
		Timestamp:    t.clock.Now(),
		Kind:         domain.EventLog,
		Severity:     domain.SeverityInfo,
		Message:      "reconnecting",
		RetryAttempt: restarts,
		NextDelay:    delay,
	})

	go func() {
		select {
		case <-timer:
		case <-t.appCtx.Done():
			return
		}
		if !t.isCurrent(gen) {
			return
		}
		t.connect(gen)
	}()
}

func (t *Tunnel) setState(gen int, s domain.TunnelState) {
	t.mu.Lock()
	if t.generation != gen || t.state == s {
		t.mu.Unlock()
		return
	}
	t.state = s
	t.mu.Unlock()

	sev := domain.SeverityInfo
	if s == domain.StateFailed {
		sev = domain.SeverityError
	} else if s == domain.StateReconnecting || s == domain.StateAuthenticating {
		sev = domain.SeverityWarn
	}
	t.emit(domain.Event{
		TunnelID:  t.spec.ID,
		Timestamp: t.clock.Now(),
		Kind:      domain.EventStateChanged,
		Severity:  sev,
		Message:   string(s),
	})
}

func (t *Tunnel) log(gen int, sev domain.Severity, msg string) {
	if !t.isCurrent(gen) {
		return
	}
	t.emit(domain.Event{
		TunnelID:  t.spec.ID,
		Timestamp: t.clock.Now(),
		Kind:      domain.EventLog,
		Severity:  sev,
		Message:   msg,
	})
}
